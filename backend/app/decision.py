"""Decision core: deterministic rules -> benefit lane -> transparent score -> learning. ZERO LLM tokens.

The LLM never decides anything here. It only supplies *signals* (which customers confirm/correct).
"""
from __future__ import annotations

import random
from datetime import date, datetime, timedelta

from .config import cfg
from .store import STORE, iso, now
from .text import overlap

SALES_TYPES = {"savings", "loan", "insurance", "investment"}
SERVICE_KEYWORDS = {"deposit": ["account", "frozen", "อายัด", "บัญชี", "fee", "ค่าธรรมเนียม", "refund", "atm", "card"],
                    "loan": ["loan", "เงินกู้", "สินเชื่อ", "instalment payment", "ผ่อนชำระ"]}


def _today() -> date:
    return now().date()


def _parse(d: str) -> datetime:
    return datetime.fromisoformat(d)


# ---------------------------------------------------------------- signals
def customer_signals(cid: str, confirmed_only: bool = False) -> list[dict]:
    """Signals from delivered summaries. Corrected signals use the customer's value."""
    out = []
    delivered = {s["id"] for s in STORE.summaries.values() if s["customer_id"] == cid and s["status"] == "delivered"}
    for sg in STORE.signals.values():
        if sg["customer_id"] != cid or sg["summary_id"] not in delivered:
            continue
        if confirmed_only and sg["status"] not in ("confirmed", "corrected"):
            continue
        out.append({**sg, "value": sg.get("corrected_value") or sg["value"],
                    "confirmed": sg["status"] in ("confirmed", "corrected")})
    return sorted(out, key=lambda s: s["created_at"], reverse=True)


def derived_signals(cid: str) -> list[dict]:
    """Deterministic signals from holdings (no AI): large idle balance and no investments."""
    hold = STORE.holdings_of(cid)
    savings = sum(h["balance"] for h in hold if h["product_id"] == "SAVINGS")
    has_inv = any(h.get("type") == "investment" for h in hold)
    if savings >= 300_000 and not has_inv:
        return [{"type": "idle_cash", "value": f"Savings balance above ฿300,000 with no investments", "confirmed": False,
                 "derived": True}]
    return []


# ---------------------------------------------------------------- rules
def _dti(cid: str) -> float:
    c = STORE.customers[cid]
    debt = sum(h["balance"] for h in STORE.holdings_of(cid) if h.get("type") == "loan")
    monthly = debt / 60 if debt else 0
    return monthly / max(c.get("income_monthly", 1), 1)


def check(cid: str, pid: str, context: dict | None = None) -> dict:
    """Run the 10 rules in order. Returns {allowed, reasons:[{rule, ok, detail}], blocked_reason, guard}."""
    context = context or {}
    th = cfg()["thresholds"]
    c = STORE.customers[cid]
    p = STORE.products[pid]
    rules = p.get("rules", {})
    consent = STORE.consent(cid)
    reasons: list[dict] = []
    is_sales = p["type"] in SALES_TYPES

    def add(rule, ok, detail, guard=None):
        reasons.append({"rule": rule, "ok": ok, "detail": detail, "guard": guard})
        return ok

    ok = add("offered", p["offered"], "Product available" if p["offered"] else "Not offered yet -> recorded as unmet need")
    if ok:
        elig = True
        if "min_age" in rules and c["age"] < rules["min_age"]:
            elig = False
        if "max_age" in rules and c["age"] > rules["max_age"]:
            elig = False
        if "segments" in rules and c["segment"] not in rules["segments"]:
            elig = False
        if "max_dti" in rules and _dti(cid) > rules["max_dti"]:
            elig = False
        ok = add("eligibility", elig, "Eligible" if elig else "Not eligible (age/segment/affordability)")
    if ok:
        hard = bool(context.get("hardship"))
        ok = add("applicability", not (hard and is_sales),
                 "Fits the situation" if not (hard and is_sales) else "Customer in financial difficulty: support actions only")
    if ok and p["type"] == "investment":
        valid = c.get("risk_valid_until") and date.fromisoformat(c["risk_valid_until"]) > _today()
        match = c.get("risk_profile") in rules.get("risk_levels", [])
        ok = add("suitability", bool(valid and match),
                 "Risk profile current and matching" if valid and match else
                 ("Risk profile expired" if not valid else f"Risk profile mismatch ({c.get('risk_profile')})"))
    if ok and is_sales:
        ok = add("marketing_consent", consent.get("marketing", False),
                 "Marketing consent given" if consent.get("marketing") else "No marketing consent: sales blocked (service/support still allowed)",
                 None if consent.get("marketing") else "CONSENT_GATE_BLOCKED")
    if ok and p["type"] == "insurance":
        servicing = set(context.get("servicing", set()))
        bundled = bool(servicing & {"loan", "deposit"})
        ok = add("no_bundling", not bundled,
                 "Not tied to any loan/deposit" if not bundled else
                 f"Blocked: insurance cannot be offered while servicing a {'/'.join(sorted(servicing & {'loan', 'deposit'}))} (no bundling)",
                 "BUNDLING_BLOCKED" if bundled else None)
    if ok:
        until = STORE.suppressions.get((cid, pid))
        sup = bool(until and _parse(until) > now())
        ok = add("suppression", not sup, "No recent 'not interested'" if not sup else f"Customer said not now / not interested (until {until[:10]})")
    if ok and is_sales:
        window = now() - timedelta(days=th["contact_cap_days"])
        recent = [x for x in STORE.contact_log if x["customer_id"] == cid and _parse(x["ts"]) > window]
        asked = any(f["customer_id"] == cid and f.get("product_id") == pid and f["event"] == "interested"
                    and _parse(f["ts"]) > window for f in STORE.feedback)
        same = any(x["product_id"] == pid for x in recent)
        too_many = len(recent) >= th["max_offers_per_month"]
        if asked:  # the customer asked us to follow up: not a cold pitch
            ok = add("contact_cap", True, "Customer said 'interested': follow-up allowed")
        else:
            ok = add("contact_cap", not (same or too_many),
                     "Within contact limits" if not (same or too_many) else
                     ("Already offered in the last 30 days" if same else "Monthly offer limit reached"))
    if ok:
        ok = add("auto_pause", not p.get("paused"), "Product active" if not p.get("paused") else (p.get("paused_reason") or "Product paused by monitors"))
    if ok and is_sales:
        hold = STORE.in_holdout(cid)
        ok = add("holdout", not hold, "Treatment group" if not hold else "Control group (no suggestions, measures real uplift)")

    blocked = next((r for r in reasons if not r["ok"]), None)
    return {"allowed": blocked is None, "reasons": reasons, "blocked_reason": blocked["detail"] if blocked else None,
            "guard": blocked["guard"] if blocked else None, "rule": blocked["rule"] if blocked else None}


# ---------------------------------------------------------------- score
def propensity(pid: str, signal_type: str | None, segment: str) -> float:
    a, b = STORE.propensity.get((pid, signal_type, segment), [2, 8])
    if cfg()["thresholds"]["deterministic_scoring"]:
        return a / (a + b)
    return random.betavariate(a, b)  # Thompson sampling (exploration)


def score(cid: str, pid: str, signal: dict | None) -> dict:
    p = STORE.products[pid]
    c = STORE.customers[cid]
    stype = signal["type"] if signal else None
    P = propensity(pid, stype, c["segment"])
    C = 1.0 if signal and signal.get("confirmed") else (0.5 if signal and not signal.get("derived") else 0.2)
    V, L, B = p["value_score"], p.get("lever", 1.0), p["benefit_weight"]
    pr = P * C * V * L * (1 + B)
    if p["type"] == "benefit":
        pr += 10  # benefit lane always ranks first
    return {"P": round(P, 3), "C": C, "V": V, "L": L, "B": B, "priority": round(pr, 4)}


def next_best(cid: str, context: dict | None = None, session_signals: list[dict] | None = None,
              confirmed_only: bool = False) -> dict:
    context = dict(context or {})
    sig_map = cfg()["signal_products"]
    signals = customer_signals(cid, confirmed_only=confirmed_only)
    if not confirmed_only:
        signals += derived_signals(cid) + [dict(s, confirmed=False) for s in (session_signals or [])]
    if any(s["type"] == "money_stress" for s in signals[:5]):
        context["hardship"] = True
    actions, blocked, seen = [], [], set()
    for sg in signals:
        for pid in sig_map.get(sg["type"], []):
            if pid in seen or pid not in STORE.products:
                continue
            seen.add(pid)
            res = check(cid, pid, context)
            prod = STORE.products[pid]
            item = {"productId": pid, "name": prod["name_en"], "name_th": prod["name_th"], "type": prod["type"],
                    "signal": {"type": sg["type"], "value": sg["value"], "confirmed": sg.get("confirmed", False),
                               "quote": sg.get("quote")},
                    "checks": [{"rule": r["rule"], "ok": r["ok"], "detail": r["detail"]} for r in res["reasons"]]}
            if res["allowed"]:
                item["score"] = score(cid, pid, sg)
                item["why"] = _why(sg, prod, item["score"])
                actions.append(item)
            else:
                item["blockedReason"] = res["blocked_reason"]
                item["rule"] = res["rule"]
                blocked.append(item)
    actions.sort(key=lambda a: a["score"]["priority"], reverse=True)
    return {"actions": actions, "blocked": blocked, "control": STORE.in_holdout(cid)}


def _why(sig: dict, prod: dict, sc: dict) -> str:
    src = "confirmed by customer" if sig.get("confirmed") else ("from account data" if sig.get("derived") else "heard on this call, not yet confirmed")
    lane = "Support first (benefit lane). " if prod["type"] == "benefit" else ""
    return (f"{lane}{sig['value']} ({src}). {prod['name_en']} passed all rules. "
            f"Likelihood {int(sc['P'] * 100)}% from similar customers.")


# ---------------------------------------------------------------- recurring issues, brief, lists
def recurring(cid: str, reason: str | None = None) -> dict:
    past = STORE.summaries_of(cid)
    if not past:
        return {"recurring": False, "count": 0, "topic": None}
    anchor = reason or past[0]["call_driver"]
    matched = [s for s in past if overlap(anchor, s["call_driver"]) >= 0.3 or overlap(s["call_driver"], anchor) >= 0.3]
    if reason:  # today's stated reason matches earlier calls
        is_rec, n = len(matched) >= 1, len(matched) + 1
    else:       # no reason yet: flag only if the same issue already came up at least twice
        is_rec = len(matched) >= 2
        n = len(matched) + 1 if is_rec else len(matched)
    topic = None
    for s in matched:
        for sid in s["signal_ids"]:
            sg = STORE.signals.get(sid)
            if sg and sg["type"] == "pain_point":
                topic = sg.get("corrected_value") or sg["value"]
                break
        if topic:
            break
    topic = topic or anchor
    ordinal = {1: "1st", 2: "2nd", 3: "3rd"}.get(n, f"{n}th")
    return {"recurring": is_rec, "count": n, "topic": topic,
            "label": f"Recurring: {ordinal} contact about {topic.lower()}" if is_rec else "New topic"}


def servicing_from_text(text: str) -> set[str]:
    out = set()
    low = text.lower()
    for kind, words in SERVICE_KEYWORDS.items():
        if any(w.lower() in low for w in words):
            out.add(kind)
    return out


def promises(cid: str) -> dict:
    today = _today().isoformat()
    open_items = [a for a in STORE.action_items.values() if a["customer_id"] == cid and a["status"] == "open"]
    return {"overdue": [a for a in open_items if a.get("due") and a["due"] < today],
            "open": [a for a in open_items if not a.get("due") or a["due"] >= today]}


def brief(cid: str, reason: str | None = None) -> dict:
    c = STORE.customers[cid]
    rec = recurring(cid, reason)
    servicing = servicing_from_text(reason or (rec["topic"] or ""))
    nba = next_best(cid, {"servicing": servicing})
    life = [s for s in customer_signals(cid, confirmed_only=True) if s["type"] in cfg()["life_event_types"]]
    pr = promises(cid)
    service_first = []
    if rec["recurring"]:
        service_first.append(f"Resolve first: {rec['topic']} ({rec['label'].split(':')[0].lower()})")
    for a in pr["overdue"]:
        service_first.append(f"Overdue promise: {a['text']} (due {a['due']})")
    top = nba["actions"][0] if nba["actions"] and not nba["control"] else None
    return {
        "customer": {k: c.get(k) for k in ("id", "name", "name_th", "age", "province", "segment", "language", "dialect", "risk_profile")},
        "consents": STORE.consent(cid),
        "holdings": STORE.holdings_of(cid),
        "recurring": rec,
        "timeline": [{"id": s["id"], "date": s["created_at"][:10], "driver": s["call_driver"],
                      "signals": [STORE.signals[x]["value"] for x in s["signal_ids"] if x in STORE.signals]}
                     for s in STORE.summaries_of(cid)[:5]],
        "promises": pr,
        "lifeEvents": [{"type": s["type"], "value": s["value"], "date": s["created_at"][:10]} for s in life],
        "serviceFirst": service_first,
        "nextBestConversation": top,
        "otherAllowed": nba["actions"][1:4] if not nba["control"] else [],
        "blockedAlternatives": nba["blocked"],
        "controlGroup": nba["control"],
    }


def who_to_call(rm_id: str) -> dict:
    th = cfg()["thresholds"]
    rows = []
    recent_interest = {}
    for f in STORE.feedback:
        if f.get("event") == "interested" and f["customer_id"] in STORE.customers:
            recent_interest[f["customer_id"]] = f
    for cid, c in STORE.customers.items():
        if c["rm_id"] != rm_id or c.get("is_staff"):
            continue
        reasons, weight = [], 0.0
        pr = promises(cid)
        if pr["overdue"]:
            reasons.append(f"Overdue promise: {pr['overdue'][0]['text']}")
            weight += 3
        rec = recurring(cid)
        if rec["recurring"] and rec["count"] >= 3:
            reasons.append(rec["label"])
            weight += 2.5
        sigs = customer_signals(cid, confirmed_only=True)
        if any(s["type"] == "money_stress" for s in sigs[:3]):
            reasons.append("Offer support: payment difficulty confirmed")
            weight += 2.8
        if cid in recent_interest:
            pid = recent_interest[cid]["product_id"]
            reasons.append(f"Confirmed interest in {STORE.products[pid]['name_en']}: follow up to open")
            weight += 2.7
        nba = next_best(cid, confirmed_only=True)
        if nba["actions"] and not nba["control"]:
            a = nba["actions"][0]
            if a["type"] != "benefit":
                reasons.append(f"{a['signal']['value']} -> {a['name']}")
                weight += 1 + a["score"]["priority"]
        if reasons or nba["control"]:
            rows.append({"customerId": cid, "name": c["name"], "segment": c["segment"], "reasons": reasons,
                         "priority": round(weight, 3), "controlGroup": nba["control"]})
    rows.sort(key=lambda r: r["priority"], reverse=True)
    top = [r for r in rows if r["reasons"]][: th["who_to_call_size"]]
    ctrl = next((r for r in rows if r["controlGroup"] and r not in top), None)
    if ctrl and top:
        ctrl["reasons"] = ctrl["reasons"] or ["Routine check-in"]
        top[-1] = ctrl
    return {"rmId": rm_id, "bookSize": STORE.rms[rm_id]["book_size"], "count": len(top), "customers": top}


def home_cards(cid: str) -> list[dict]:
    """Personalised home: confirmed signals only; consent rules already inside check()."""
    nba = next_best(cid, confirmed_only=True)
    cards = []
    for a in nba["actions"][:2]:
        card = {"productId": a["productId"], "title": a["name"], "title_th": a["name_th"], "why": a["why"], "type": a["type"]}
        goal = cfg().get("goals", {}).get(a["productId"])
        if goal:
            y, m = map(int, goal["month"].split("-"))
            months = max((y - now().year) * 12 + (m - now().month), 1)
            card["plan"] = {"target": goal["target"], "months": months, "monthly": int(round(goal["target"] / months, -2)),
                            "label": goal["label"]}
            card["text"] = f"{months} months until {goal['label']}: save ฿{card['plan']['monthly']:,}/month to reach ฿{goal['target']:,}"
        cards.append(card)
    return cards


# ---------------------------------------------------------------- feedback & learning
def record_feedback(cid: str, pid: str | None, event: str, signal_type: str | None = None,
                    remind_at: str | None = None, reason: str | None = None, actor: str = "customer") -> dict:
    th = cfg()["thresholds"]
    c = STORE.customers.get(cid, {})
    ev = {"id": STORE.new_id("f"), "customer_id": cid, "product_id": pid, "signal_type": signal_type, "event": event,
          "reason": reason, "ts": iso(), "group": "control" if STORE.in_holdout(cid) else "treatment"}
    STORE.feedback.append(ev)
    key = (pid, signal_type, c.get("segment", "retail"))
    if pid and event in ("interested", "accepted"):
        STORE.propensity.setdefault(key, [2, 8])[0] += 1
    elif pid and event == "not_interested":
        STORE.propensity.setdefault(key, [2, 8])[1] += 1
        STORE.suppressions[(cid, pid)] = iso(now() + timedelta(days=th["suppression_days"]))
    elif pid and event == "remind":
        until = remind_at or (now() + timedelta(days=30)).date().isoformat()
        STORE.suppressions[(cid, pid)] = until if "T" in until else until + "T00:00:00+00:00"
    # rm_dismiss is NOT a customer "no": logged for review only
    STORE.audit(actor, f"feedback.{event}", "product", pid, inp={"customer": cid, "reason": reason})
    return ev


def log_contact(cid: str, pid: str) -> None:
    STORE.contact_log.append({"customer_id": cid, "product_id": pid, "ts": iso()})
