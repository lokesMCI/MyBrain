"""Next best conversation: built live from the call, never before it.

Nothing is shown until the rule engine finds an opportunity the decision core allows. Each item is a short,
approved talking-point checklist; steps tick off as the RM (or customer) actually covers them. Zero tokens.
"""
from __future__ import annotations

from .config import cfg
from .store import STORE
from .text import contains_any

# Approved talking points per product (numbers come from config rules, never from the AI).
def _steps_for(pid: str) -> list[dict]:
    goal = cfg().get("goals", {}).get(pid)
    if pid == "EDU-SAVE":
        target = f"฿{goal['target']:,}" if goal else "the goal"
        return [
            {"id": "ask", "text": "Congratulate, then ask how much is already saved for tuition",
             "who": "rm", "keys": ["how much", "put aside", "saved so far"]},
            {"id": "plan", "text": f"Show the plan: {target} goal before university starts (May 2027)",
             "who": "rm", "keys": ["200,000", "200000", "savings goal"]},
            {"id": "fee", "text": "Disclose: no fee to open or keep it", "who": "rm", "keys": ["no fee"]},
            {"id": "bundle", "text": "Disclose: insurance is optional, no bundling", "who": "rm",
             "keys": ["optional", "no obligation"]},
            {"id": "send", "text": "Offer to send the plan to her app (in-app only, no links)", "who": "rm",
             "keys": ["plan in the app", "send you a plan", "to your app"]},
        ]
    name = STORE.products.get(pid, {}).get("name_en", pid)
    return [
        {"id": "ask", "text": "Ask an open question about the customer's goal", "who": "rm", "keys": ["how much", "what are you"]},
        {"id": "plan", "text": f"Explain {name} with numbers from the rules", "who": "rm", "keys": [name.lower()]},
        {"id": "disclose", "text": "Cover the required disclosures", "who": "rm", "keys": ["fee", "risk", "optional"]},
        {"id": "send", "text": "Offer to send details to the app", "who": "rm", "keys": ["app"]},
    ]


def _public(items: list[dict]) -> list[dict]:
    return [{"id": i["id"], "kind": i["kind"], "title": i["title"], "why": i["why"], "productId": i.get("productId"),
             "notes": i.get("notes", []),
             "steps": [{"id": s["id"], "text": s["text"], "done": s["done"]} for s in i["steps"]]} for i in items]


def update(sess: dict, speaker: str, probe: str, events: list[dict]) -> list[dict]:
    """Call after the cue engine. Returns [nbc.update] when anything changed."""
    items: list[dict] = sess.setdefault("nbc", [])
    changed = False
    for e in list(events):
        if e.get("type") != "cue.new" or e.get("cueType") != "OPPORTUNITY":
            continue
        pid = e.get("productId")
        if pid and not any(i.get("productId") == pid for i in items):
            p = STORE.products.get(pid, {})
            items.append({"id": f"nbc-{pid}", "kind": "product", "productId": pid,
                          "title": p.get("name_en", pid),
                          "why": e.get("title", "") + " · rules passed (eligibility, consent, no bundling)",
                          "steps": [{**s, "done": False} for s in _steps_for(pid)], "notes": []})
            changed = True
        elif e.get("signalType") == "unmet_need" and not any(i["id"] == "nbc-unmet" for i in items):
            items.append({"id": "nbc-unmet", "kind": "unmet", "title": "Asked for something we don't offer yet",
                          "why": e.get("quote") or "Customer request",
                          "steps": [
                              {"id": "say", "text": "Say clearly it isn't offered yet; make no promises", "who": "rm",
                               "keys": ["don't offer", "do not offer", "not offer"], "done": False},
                              {"id": "log", "text": "Request logged for Insights automatically", "who": "rm",
                               "keys": [], "done": True},
                              {"id": "alt", "text": "Offer the closest approved alternative", "who": "rm",
                               "keys": ["can offer", "alternative", "savings goal"], "done": False},
                          ], "notes": []})
            changed = True
    low = probe.lower()
    for item in items:
        for s in item["steps"]:
            if not s["done"] and s["who"] == speaker and s["keys"] and contains_any(low, s["keys"]):
                s["done"] = True
                changed = True
        if (item.get("productId") == "EDU-SAVE" and speaker == "customer" and "savings" not in item["notes"]
                and contains_any(low, ["baht in savings", "บาท"]) and contains_any(low, ["เงินเก็บ", "savings"])):
            bal = next((h["balance"] for h in STORE.holdings if h["customer_id"] == sess["customer_id"]
                        and h["product_id"] == "SAVINGS"), None)
            item["notes"].append("savings")
            item["noteText"] = (f"Savings confirmed: ฿{bal:,} (core banking). Goal can be planned without touching it all."
                                if bal else "Customer mentioned her savings.")
            changed = True
    if not changed:
        return []
    pub = _public(items)
    for p, i in zip(pub, items):
        p["notes"] = [i["noteText"]] if i.get("noteText") else []
    return [{"type": "nbc.update", "items": pub}]
