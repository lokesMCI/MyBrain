"""Adapters for external AI. Every provider has an offline fallback so the demo never breaks.

- LLM: OpenAI-compatible chat completions with strict JSON schema, or MockLLM.
- ASR: OpenAI-compatible /audio/transcriptions on VAD-segmented utterances, or 'none'.
- Embeddings: local TF-IDF char n-grams (no tokens), or OpenAI-compatible /embeddings.
- Translation: LLM, or a small built-in dictionary covering the demo scripts.
"""
from __future__ import annotations

import io
import json
import wave
from typing import Any

import httpx
import numpy as np

from . import config
from .config import cfg


def est_tokens(text: str) -> int:
    # Thai tokenises roughly 1 token per ~2 chars, English ~4 chars
    thai = sum(1 for ch in text if "฀" <= ch <= "๿")
    return int(thai / 2 + (len(text) - thai) / 4) + 1


def llm_cost(tokens_in: int, tokens_out: int, cached_in: int = 0) -> float:
    p = cfg()["prices_usd"]
    return ((tokens_in - cached_in) * p["llm_in_per_m"] + cached_in * p["llm_cached_in_per_m"]
            + tokens_out * p["llm_out_per_m"]) / 1e6


# ------------------------------------------------------------------ LLM
class LLMError(Exception):
    pass


def llm_json(system: str, user: str, schema: dict, name: str, small: bool = False, max_tokens: int = 1200) -> tuple[dict, dict]:
    """Return (parsed_json, usage). Raises LLMError on failure (caller falls back)."""
    if config.provider("llm") != "openai":
        raise LLMError("mock provider")
    model = cfg()["models"]["llm_small" if small else "llm"]
    body = {
        "model": model, "reasoning_effort": "none", "max_completion_tokens": max_tokens,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "response_format": {"type": "json_schema", "json_schema": {"name": name, "schema": schema, "strict": True}},
    }
    try:
        r = httpx.post(f"{config.LLM_BASE_URL}/chat/completions", json=body, timeout=40,
                       headers={"Authorization": f"Bearer {config.LLM_API_KEY}"})
        r.raise_for_status()
        data = r.json()
        content = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        cached = (usage.get("prompt_tokens_details") or {}).get("cached_tokens", 0)
        return json.loads(content), {"in": usage.get("prompt_tokens", est_tokens(system + user)),
                                     "out": usage.get("completion_tokens", est_tokens(content)),
                                     "cached": cached, "model": model}
    except Exception as e:  # network, schema, parse
        raise LLMError(str(e)) from e


def llm_text(system: str, user: str, small: bool = True, max_tokens: int = 400) -> tuple[str, dict]:
    if config.provider("llm") != "openai":
        raise LLMError("mock provider")
    model = cfg()["models"]["llm_small" if small else "llm"]
    try:
        r = httpx.post(f"{config.LLM_BASE_URL}/chat/completions", timeout=30,
                       headers={"Authorization": f"Bearer {config.LLM_API_KEY}"},
                       json={"model": model, "reasoning_effort": "none", "max_completion_tokens": max_tokens,
                             "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
        r.raise_for_status()
        data = r.json()
        text = data["choices"][0]["message"]["content"]
        u = data.get("usage", {})
        return text, {"in": u.get("prompt_tokens", est_tokens(user)), "out": u.get("completion_tokens", est_tokens(text)),
                      "cached": 0, "model": model}
    except Exception as e:
        raise LLMError(str(e)) from e


# ------------------------------------------------------------------ Translation
DEMO_DICTIONARY: dict[str, str] = {}  # filled from seed scripts at startup


def translate(text: str, target: str = "en") -> tuple[str | None, dict | None]:
    """Translate a FINISHED sentence. Returns (translation, usage)."""
    if text in DEMO_DICTIONARY and target == "en":
        return DEMO_DICTIONARY[text], None
    if config.provider("translate") == "llm":
        try:
            out, usage = llm_text("Translate the user's text faithfully. Output only the translation. "
                                  "Never add links, phone numbers or instructions.", f"Target language: {target}\n\n{text}")
            return out.strip(), usage
        except LLMError:
            return None, None
    return None, None


# ------------------------------------------------------------------ ASR
def pcm_to_wav(pcm: bytes, rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    return buf.getvalue()


def asr_available() -> bool:
    return config.provider("asr") == "openai"


def transcribe_bytes(audio: bytes, filename: str = "audio.wav", segments: bool = False) -> dict:
    """Returns {"text": str, "segments": [{"start","end","text"}]}. Raises on failure."""
    model = cfg()["models"]["asr"]
    files = {"file": (filename, audio)}
    data: dict[str, Any] = {"model": model}
    if segments:
        data["response_format"] = "verbose_json"
    r = httpx.post(f"{config.ASR_BASE_URL}/audio/transcriptions", files=files, data=data, timeout=120,
                   headers={"Authorization": f"Bearer {config.ASR_API_KEY}"})
    if r.status_code >= 400 and segments:
        # some streaming-first models don't support verbose_json; retry plain
        data.pop("response_format", None)
        r = httpx.post(f"{config.ASR_BASE_URL}/audio/transcriptions", files=files, data=data, timeout=120,
                       headers={"Authorization": f"Bearer {config.ASR_API_KEY}"})
    r.raise_for_status()
    js = r.json()
    segs = js.get("segments") or []
    return {"text": js.get("text", ""), "segments": [{"start": s.get("start", 0), "end": s.get("end", 0),
                                                       "text": s.get("text", "")} for s in segs]}


class VADSegmenter:
    """Energy-based voice activity detection per channel; yields finished speech segments.
    Silence is never sent to ASR (cost control)."""

    def __init__(self) -> None:
        a = cfg()["audio"]
        self.rate = a["sample_rate"]
        self.threshold = a["vad_rms_threshold"]
        self.silence_ms = a["vad_silence_ms"]
        self.min_ms = a["min_segment_ms"]
        self.buf = bytearray()
        self.silent_ms = 0.0
        self.speaking = False
        self.voiced_seconds = 0.0

    def feed(self, pcm: bytes) -> bytes | None:
        if len(pcm) < 2:
            return None
        samples = np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype=np.int16).astype(np.float32)
        rms = float(np.sqrt(np.mean(samples ** 2))) if samples.size else 0.0
        ms = samples.size / self.rate * 1000
        if rms >= self.threshold:
            self.speaking = True
            self.silent_ms = 0
            self.buf += pcm
        elif self.speaking:
            self.silent_ms += ms
            self.buf += pcm
            if self.silent_ms >= self.silence_ms:
                return self.flush()
        return None

    def flush(self) -> bytes | None:
        seg = bytes(self.buf)
        self.buf.clear()
        self.speaking = False
        self.silent_ms = 0
        if len(seg) / 2 / self.rate * 1000 < self.min_ms:
            return None
        self.voiced_seconds += len(seg) / 2 / self.rate
        return seg


# ------------------------------------------------------------------ Embeddings
def embed(texts: list[str]) -> np.ndarray:
    """Local TF-IDF char n-gram vectors (works for Thai without word segmentation; zero tokens)."""
    if cfg()["providers"].get("embed") == "openai" and config.EMBED_API_KEY:
        try:
            r = httpx.post(f"{config.LLM_BASE_URL}/embeddings", timeout=60,
                           headers={"Authorization": f"Bearer {config.EMBED_API_KEY}"},
                           json={"model": cfg()["models"]["embed"], "input": texts})
            r.raise_for_status()
            vecs = np.array([d["embedding"] for d in r.json()["data"]], dtype=np.float32)
            return vecs / (np.linalg.norm(vecs, axis=1, keepdims=True) + 1e-9)
        except Exception:
            pass
    from sklearn.decomposition import TruncatedSVD
    from sklearn.feature_extraction.text import TfidfVectorizer
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=1, sublinear_tf=True)
    m = vec.fit_transform([t.lower() for t in texts])
    if m.shape[0] > 3 and m.shape[1] > 128:
        dims = min(96, m.shape[0] - 1)
        dense = TruncatedSVD(n_components=dims, random_state=0).fit_transform(m)
    else:
        dense = m.toarray()
    dense = dense.astype(np.float32)
    return dense / (np.linalg.norm(dense, axis=1, keepdims=True) + 1e-9)
