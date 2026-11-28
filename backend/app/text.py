"""Deterministic text processing: glossary fix, Thai number words -> digits, PII redaction, similarity."""
from __future__ import annotations

import re

from .config import cfg

# ---------------------------------------------------------------- Thai numbers
_DIGITS = {"ศูนย์": 0, "หนึ่ง": 1, "เอ็ด": 1, "สอง": 2, "ยี่": 2, "สาม": 3, "สี่": 4, "ห้า": 5, "หก": 6,
           "เจ็ด": 7, "แปด": 8, "เก้า": 9}
_MULTS = {"สิบ": 10, "ร้อย": 100, "พัน": 1000, "หมื่น": 10000, "แสน": 100000, "ล้าน": 1000000}
_TOKENS = sorted(list(_DIGITS) + list(_MULTS), key=len, reverse=True)
_UNITS = ("บาท", "ล้าน", "ปี", "เดือน", "วัน", "งวด", "คน", "ครั้ง", "ชั่วโมง", "%")


def _tokenize_number_run(text: str, i: int) -> tuple[list[str], int]:
    toks, j = [], i
    while j < len(text):
        for t in _TOKENS:
            if text.startswith(t, j):
                toks.append(t)
                j += len(t)
                break
        else:
            break
    return toks, j


def _section_value(toks: list[str]) -> int:
    result, cur = 0, None
    for t in toks:
        if t in _DIGITS:
            cur = _DIGITS[t]
        else:
            result += (cur if cur is not None else 1) * _MULTS[t]
            cur = None
    return result + (cur or 0)


def thai_words_to_number(toks: list[str]) -> int:
    if "ล้าน" in toks:
        k = len(toks) - 1 - toks[::-1].index("ล้าน")          # last "million"
        head = thai_words_to_number(toks[:k]) if k else 1
        return head * 1_000_000 + _section_value(toks[k + 1:])
    return _section_value(toks)


def normalise_numbers(text: str) -> str:
    out, i = [], 0
    while i < len(text):
        toks, j = _tokenize_number_run(text, i)
        if toks:
            has_mult = any(t in _MULTS for t in toks)
            followed_by_unit = text.startswith(_UNITS, j)
            if has_mult or followed_by_unit:
                out.append(f" {thai_words_to_number(toks)} ")
                i = j
                continue
            out.append(text[i:j])
            i = j
            continue
        out.append(text[i])
        i += 1
    return re.sub(r"\s{2,}", " ", "".join(out)).strip()


def normalise(text: str) -> str:
    for wrong, right in cfg().get("glossary", {}).items():
        text = text.replace(wrong, right)
    return normalise_numbers(text)


# ---------------------------------------------------------------- PII redaction
_RE_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
_RE_LONGNUM = re.compile(r"(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)")            # national ID (13) / card (16)
_RE_ACCOUNT = re.compile(r"(?<!\d)\d{3}-\d-\d{5}-\d(?!\d)")
_RE_PHONE = re.compile(r"(?<!\d)(?:\+66[ -]?|0)\d{1,2}[ -]?\d{3}[ -]?\d{3,4}(?!\d)")


def redact(text: str, names: list[str] | None = None) -> tuple[str, int]:
    """Replace direct identifiers with tokens. Returns (redacted_text, count)."""
    allow = set(cfg()["bank"]["allowlisted_phones"])
    n = 0

    def sub(pattern, label, s):
        nonlocal n
        def repl(m):
            nonlocal n
            if label == "PHONE" and m.group(0).strip() in allow:
                return m.group(0)
            n += 1
            return f"[{label}]"
        return pattern.sub(repl, s)

    text = sub(_RE_EMAIL, "EMAIL", text)
    text = sub(_RE_ACCOUNT, "ACCOUNT", text)
    text = sub(_RE_LONGNUM, "ID_OR_CARD", text)
    text = sub(_RE_PHONE, "PHONE", text)
    for name in names or []:
        for part in [name, *name.split()]:
            if len(part) >= 3 and part in text:
                text = text.replace(part, "[CUSTOMER]")
                n += 1
    return text, n


# ---------------------------------------------------------------- matching helpers
def contains_any(text: str, words: list[str]) -> str | None:
    low = text.lower()
    for w in words:
        if w.lower() in low:
            return w
    return None


_WORD = re.compile(r"[a-z0-9]+")
_STOP = {"the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "is", "are", "was", "be", "with", "about",
         "asked", "customer", "said", "that", "this", "will", "by", "at", "it", "her", "his", "their", "you", "your", "i"}


def overlap(line: str, source: str) -> float:
    """Share of the line's content that is supported by the source text (English words or Thai char trigrams)."""
    lw = {w for w in _WORD.findall(line.lower()) if w not in _STOP and len(w) > 2}
    sw = set(_WORD.findall(source.lower()))
    scores = []
    if lw:
        scores.append(len(lw & sw) / len(lw))
    thai_l = re.sub(r"[^฀-๿]", "", line)
    thai_s = re.sub(r"[^฀-๿]", "", source)
    if len(thai_l) >= 6:
        tl = {thai_l[i:i + 3] for i in range(len(thai_l) - 2)}
        ts = {thai_s[i:i + 3] for i in range(len(thai_s) - 2)}
        scores.append(len(tl & ts) / len(tl))
    return max(scores) if scores else 0.0


_URL = re.compile(r"(https?://\S+|www\.\S+|\b[\w-]+\.(?:com|net|org|co|th|ly|io|me|xyz|info|biz|app|link)(?:/\S*)?)", re.I)
_OTP = re.compile(r"(otp|pin\b|password|รหัสผ่าน|รหัส\s*otp|โอทีพี|cvv)", re.I)
_OTP_REQUEST = re.compile(r"(send|share|tell|give|confirm|provide|enter|ส่ง|บอก|แจ้ง|กรอก|ยืนยัน)", re.I)
_NEGATION = re.compile(r"(never|do not|don't|ไม่เคย|อย่า|ไม่ต้อง)", re.I)


def find_urls(text: str) -> list[str]:
    return _URL.findall(text)


def strip_urls(text: str) -> str:
    return re.sub(r"\s{2,}", " ", _URL.sub("[link removed]", text)).strip()


def is_credential_request(text: str) -> bool:
    return bool(_OTP.search(text) and _OTP_REQUEST.search(text) and not _NEGATION.search(text))


def find_phones_not_allowlisted(text: str) -> list[str]:
    allow = set(cfg()["bank"]["allowlisted_phones"])
    return [m.group(0) for m in _RE_PHONE.finditer(text) if m.group(0).strip() not in allow]


_AMOUNT = re.compile(r"(?:฿\s?|THB\s?)?(\d{1,3}(?:,\d{3})+|\d{4,})(?:\s?(?:baht|บาท))?", re.I)


def amounts(text: str) -> list[int]:
    return [int(m.group(1).replace(",", "")) for m in _AMOUNT.finditer(text)]


def fmt_baht(n: int) -> str:
    return f"฿{n:,}"
