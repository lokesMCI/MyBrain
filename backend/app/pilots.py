"""Early-access loop: themes -> consented, time-boxed, in-app pilots -> feedback back into insights."""
from __future__ import annotations

from collections import Counter

from fastapi import HTTPException

from . import decision
from .store import STORE, iso, now

CREDIT_TYPES = {"loan", "investment"}


def create(data: dict) -> dict:
    risk = data.get("riskLevel", "low").lower()
    if risk == "high":
        raise HTTPException(400, "High-risk pilots (new payment/lending/insurance mechanisms) require the BOT/OIC regulatory sandbox")
    if not data.get("keyFacts") or not data.get("endDate"):
        raise HTTPException(400, "Key facts and an end date are mandatory")
    ptype = data.get("productType", "feature")
    rules = dict(data.get("cohortRules") or {})
    if ptype in CREDIT_TYPES or risk == "medium":
        rules["excludeVulnerable"] = True  # locked on for credit/investment
    rules.setdefault("excludeVulnerable", True)
    rules.setdefault("marketingConsent", True)
    pid = STORE.new_id("p")
    STORE.pilots[pid] = {"id": pid, "name": data["name"], "themeId": data.get("themeId"), "riskLevel": risk,
                         "productType": ptype, "stage": data.get("stage", "staff"), "cohortRules": rules,
                         "maxParticipants": int(data.get("maxParticipants", 200)), "endDate": data["endDate"],
                         "keyFacts": data["keyFacts"], "status": "Draft", "created": iso(),
                         "baselineThemeVolume": _theme_volume(data.get("themeId"))}
    STORE.audit("product_owner", "pilot.create", "pilot", pid, inp=data)
    return STORE.pilots[pid]


def _theme_volume(theme_id: str | None) -> int | None:
    t = STORE.themes.get(theme_id) if theme_id else None
    return t["customers"] if t else None


def cohort(pid: str) -> list[str]:
    p = STORE.pilots[pid]
    r = p["cohortRules"]
    out = []
    for cid, c in STORE.customers.items():
        if p["stage"] == "staff":
            if c.get("is_staff"):
                out.append(cid)
            continue
        if c.get("is_staff"):
            continue
        if r.get("excludeVulnerable") and c.get("vulnerable"):
            continue
        if r.get("marketingConsent") and not STORE.consent(cid).get("marketing"):
            continue
        if STORE.in_holdout(cid):
            continue
        if r.get("signal"):
            sigs = decision.customer_signals(cid, confirmed_only=True)  # confirmed by the customer, never guessed
            if not any(s["type"] == r["signal"] for s in sigs):
                continue
        if r.get("segment") and c["segment"] != r["segment"]:
            continue
        out.append(cid)
    return out[: p["maxParticipants"]]


def preview(pid: str) -> dict:
    ids = cohort(pid)
    return {"pilotId": pid, "eligible": len(ids), "stage": STORE.pilots[pid]["stage"], "sample": ids[:5]}


def launch(pid: str) -> dict:
    p = STORE.pilots[pid]
    ids = cohort(pid)
    existing = {(x["pilot_id"], x["customer_id"]) for x in STORE.pilot_participants}
    for cid in ids:
        if (pid, cid) not in existing:
            STORE.pilot_participants.append({"pilot_id": pid, "customer_id": cid, "invited_at": iso(), "joined_at": None,
                                             "declined_at": None, "left_at": None, "uses": 0, "feedback": []})
    p["status"] = "Staff only" if p["stage"] == "staff" else "Live"
    STORE.audit("product_owner", "pilot.launch", "pilot", pid, out={"invited": len(ids), "stage": p["stage"]})
    return {"pilotId": pid, "invited": len(ids), "status": p["status"]}


def pending_invites_for(cid: str) -> list[dict]:
    out = []
    for x in STORE.pilot_participants:
        p = STORE.pilots.get(x["pilot_id"])
        if x["customer_id"] == cid and not x["joined_at"] and not x["declined_at"] and p and p["status"] in ("Live", "Staff only"):
            out.append({"pilotId": p["id"], "name": p["name"], "keyFacts": p["keyFacts"], "endDate": p["endDate"],
                        "label": "Pilot · very early version", "optinRequired": True, "optinDefault": False})
    return out


def _participant(pid: str, cid: str) -> dict:
    x = next((x for x in STORE.pilot_participants if x["pilot_id"] == pid and x["customer_id"] == cid), None)
    if not x:
        raise HTTPException(404, "Customer was not invited to this pilot")
    return x


def join(pid: str, cid: str, optin) -> dict:
    if optin is not True:  # explicit, unticked-by-default opt-in only
        raise HTTPException(400, "Explicit opt-in required (optin: true)")
    x = _participant(pid, cid)
    x["joined_at"] = iso()
    STORE.consent(cid)["pilot_optin"] = True
    STORE.audit("customer", "pilot.join", "pilot", pid, inp=cid)
    return x


def decline(pid: str, cid: str) -> dict:
    x = _participant(pid, cid)
    x["declined_at"] = iso()
    return x


def leave(pid: str, cid: str) -> dict:
    x = _participant(pid, cid)
    x["left_at"] = iso()
    STORE.audit("customer", "pilot.leave", "pilot", pid, inp=cid)
    return x


def feedback(pid: str, cid: str, thumbs: str | None, comment: str | None) -> dict:
    x = _participant(pid, cid)
    x["feedback"].append({"thumbs": thumbs, "comment": comment, "ts": iso()})
    STORE.feedback.append({"id": STORE.new_id("f"), "customer_id": cid, "product_id": None, "pilot_id": pid,
                           "event": f"pilot_{thumbs or 'comment'}", "reason": comment, "ts": iso()})
    return x


def compute_feature(pid: str, cid: str, amount: float, months: int) -> dict:
    """Pilot feature: tuition instalment planner (deterministic maths; no AI)."""
    x = _participant(pid, cid)
    if not x["joined_at"]:
        raise HTTPException(403, "Join the pilot first")
    x["uses"] += 1
    months = max(int(months), 1)
    return {"monthly": round(amount / months, 2), "months": months, "total": amount,
            "note": "Pilot calculation only. Not an offer of credit."}


def results(pid: str) -> dict:
    p = STORE.pilots[pid]
    xs = [x for x in STORE.pilot_participants if x["pilot_id"] == pid]
    joined = [x for x in xs if x["joined_at"]]
    thumbs = Counter(f["thumbs"] for x in xs for f in x["feedback"] if f["thumbs"])
    comments = [f["comment"] for x in xs for f in x["feedback"] if f.get("comment")][-5:]
    now_vol = _theme_volume(p.get("themeId"))
    return {"pilotId": pid, "name": p["name"], "status": p["status"], "invited": len(xs), "joined": len(joined),
            "optInRate": round(len(joined) / max(len(xs), 1), 3), "uses": sum(x["uses"] for x in xs),
            "thumbsUp": thumbs.get("up", 0), "thumbsDown": thumbs.get("down", 0), "comments": comments,
            "themeVolume": {"atLaunch": p.get("baselineThemeVolume"), "now": now_vol}}


# ------------------------------------------------------------------ recommended pilots (seeded from Insights themes)
RECOMMENDED = [
    {"match": "tuition", "name": "Tuition Instalment Planner", "name_th": "แผนผ่อนค่าเทอม", "productType": "feature",
     "riskLevel": "low", "endDate": "2027-01-31",
     "description": "In-app calculator that splits next year's tuition into monthly saving targets, for parents who asked to pay tuition in instalments.",
     "features": ["Pick the university start date and the amount", "See a monthly saving target from the bank's rules",
                  "Link it to an Education Savings Goal (optional)", "Thumbs up/down feedback goes back to Insights"],
     "keyFacts": "Calculator only, not credit. No fee. Does not guarantee a payment arrangement. Leave any time."},
    {"match": "safe account", "name": "Scam Call Shield", "name_th": "เกราะกันสายมิจฉาชีพ", "productType": "feature",
     "riskLevel": "low", "endDate": "2027-02-28",
     "description": "Verified in-app call badge plus a one-tap 'Is this call real?' check, for customers targeted by fake police / safe-account calls.",
     "features": ["Verified badge when the bank really calls", "One tap to check a caller with the bank",
                  "Scam alert on the profile after a reported attempt", "No links, no OTP requests, ever"],
     "keyFacts": "Safety guidance only. The bank never asks you to transfer to a 'safe account' or share an OTP."},
    {"match": "frozen", "name": "Freeze Status Tracker", "name_th": "ติดตามสถานะการอายัด", "productType": "feature",
     "riskLevel": "low", "endDate": "2027-01-15",
     "description": "Shows why an account was frozen, what the customer needs to do, and when it will be released, so they don't have to call again.",
     "features": ["Plain-language reason for the freeze", "Step-by-step in-app verification",
                  "Release time promised by the RM, with a reminder", "Escalates to the RM if the promise is missed"],
     "keyFacts": "Information service. No fee. The freeze decision itself stays with the bank's fraud team."},
]


def seed_recommended() -> None:
    """Pilot recommendations shaped by what customers told their RMs (visible without any setup)."""
    for r in RECOMMENDED:
        theme = next((t for t in STORE.themes.values() if r["match"] in str(t.get("label_en", "")).lower() and not t.get("suppressed")), None)
        pid = STORE.new_id("p")
        evidence = (f"{theme['customers']} customers across {theme['rms']} RMs raised this (Insights: “{theme['label_en']}”)"
                    if theme and theme.get("customers") else "Raised by customers in confirmed call summaries")
        STORE.pilots[pid] = {"id": pid, "name": r["name"], "name_th": r["name_th"], "themeId": theme["id"] if theme else None,
                             "riskLevel": r["riskLevel"], "productType": r["productType"], "stage": "draft",
                             "cohortRules": {"excludeVulnerable": True, "marketingConsent": True},
                             "maxParticipants": 200, "endDate": r["endDate"], "keyFacts": r["keyFacts"],
                             "description": r["description"], "features": r["features"], "evidence": evidence,
                             "status": "Recommended", "created": iso(),
                             "baselineThemeVolume": _theme_volume(theme["id"]) if theme else None}
