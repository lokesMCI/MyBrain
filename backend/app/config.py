"""Configuration: config.yaml + environment variables (secrets stay server-side)."""
from __future__ import annotations

import hashlib
import os
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent

# minimal .env loader (no extra dependency); real environment variables win
_env = ROOT / ".env"
if _env.exists():
    for _line in _env.read_text(encoding="utf-8").splitlines():
        if "=" in _line and not _line.lstrip().startswith("#"):
            _k, _v = _line.split("=", 1)
            if _v.strip() and not os.getenv(_k.strip()):
                os.environ[_k.strip()] = _v.strip()

CONFIG_PATH = Path(os.getenv("TRUSTLOOP_CONFIG", ROOT / "config.yaml"))


@lru_cache(maxsize=1)
def cfg() -> dict:
    with open(CONFIG_PATH, encoding="utf-8") as f:
        data = yaml.safe_load(f)
    models = data.setdefault("models", {})
    for key, env in (("asr", "ASR_MODEL"), ("llm", "LLM_MODEL"), ("llm_small", "LLM_SMALL_MODEL"), ("embed", "EMBED_MODEL")):
        if os.getenv(env):
            models[key] = os.getenv(env)
    return data


def rules_version() -> str:
    """Hash of the config file = version of every rule / threshold / keyword list."""
    return hashlib.sha256(CONFIG_PATH.read_bytes()).hexdigest()[:12]


# --- Secrets / endpoints (env only) ---
LLM_API_KEY = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
ASR_API_KEY = os.getenv("ASR_API_KEY") or LLM_API_KEY
ASR_BASE_URL = os.getenv("ASR_BASE_URL", LLM_BASE_URL)
EMBED_API_KEY = os.getenv("EMBED_API_KEY") or LLM_API_KEY
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN")  # optional: protects /api/admin/* when set
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",")]


def provider(kind: str) -> str:
    """Resolve 'auto' providers based on which keys exist."""
    p = cfg()["providers"].get(kind, "auto")
    if p != "auto":
        return p
    if kind == "llm":
        return "openai" if LLM_API_KEY else "mock"
    if kind == "asr":
        return "openai" if ASR_API_KEY else "none"
    if kind == "translate":
        return "llm" if LLM_API_KEY else "dictionary"
    return "local"
