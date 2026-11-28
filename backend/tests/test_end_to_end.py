"""End-to-end tests: the full master-plan journey over HTTP + WebSocket, for several customers and RMs."""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
client.__enter__()  # one persistent event loop, so background replay tasks and WebSockets share it


def _replay(script: str, customer: str, rm: str):
    sid = client.post("/api/sessions", json={"customerId": customer, "rmId": rm,
                                             "consents": {"recording": True, "ai": True, "marketing": True}}).json()["sessionId"]
    events = []
    with client.websocket_connect(f"/ws/call/{sid}") as ws:
        client.post(f"/api/calls/{sid}/replay", json={"script": script, "speed": 100})
        while True:
            ev = ws.receive_json()
            events.append(ev)
            if ev["type"] == "replay.done":
                break
    return sid, events


@pytest.fixture(autouse=True, scope="module")
def reset():
    client.post("/api/demo/reset")
    yield


def test_health_and_brief_for_malee():
    assert client.get("/api/health").json()["ok"]
    b = client.get("/api/customers/c1/brief").json()
    assert b["recurring"]["recurring"] and "3rd contact" in b["recurring"]["label"]
    assert b["promises"]["overdue"], "overdue fee refund promise should show"
    assert b["nextBestConversation"]["productId"] == "EDU-SAVE"
    blocked = {x["productId"]: x["rule"] for x in b["blockedAlternatives"]}
    assert blocked.get("LIFE-INS") == "no_bundling" and blocked.get("EQ-FUND") == "suitability"


def test_who_to_call_has_malee_and_control_group():
    t = client.get("/api/rm/rm1/today").json()
    assert t["count"] == 10 and t["bookSize"] == 1500
    ids = [r["customerId"] for r in t["customers"]]
    assert "c1" in ids and any(r["controlGroup"] for r in t["customers"])


def test_full_malee_journey():
    sid, ev = _replay("malee", "c1", "rm1")
    cues = [e for e in ev if e["type"] == "cue.new"]
    kinds = {c["cueType"] for c in cues}
    assert {"SCAM", "OPPORTUNITY", "TONE"} <= kinds
    assert any(c.get("productId") == "EDU-SAVE" for c in cues)
    assert any(e.get("guardType") == "PROMPT_INJECTION_IGNORED" for e in ev)
    asks = {e["text"] for e in ev if e["type"] == "ask.new"}
    assert {"Unfreeze account", "Refund fee", "Tuition instalments"} <= asks
    done = {e["text"] for e in ev if e["type"] == "ask.done"}
    assert {"Unfreeze account", "Refund fee", "Tuition instalments"} <= done  # the RM addresses every request
    assert any(e["type"] == "disclosure.done" and e["item"] == "not_bundled" for e in ev)
    assert any(e["type"] == "caption.final" and e.get("translation") for e in ev)
    # only the customer is translated; the RM speaks English
    assert all(not e.get("translation") for e in ev if e["type"] == "caption.final" and e["speaker"] == "rm")
    # next best conversation appears only after the opportunity, then ticks off as the RM covers it
    nbc = [e for e in ev if e["type"] == "nbc.update"]
    first_opp = next(i for i, e in enumerate(ev) if e["type"] == "cue.new" and e.get("productId") == "EDU-SAVE")
    assert nbc and ev.index(nbc[0]) > first_opp
    assert all(s["done"] for s in nbc[-1]["items"][0]["steps"])

    end = client.post(f"/api/calls/{sid}/end").json()
    assert not any(w["kind"] == "open_ask" for w in end["warnings"])

    d = client.post(f"/api/calls/{sid}/summary").json()
    guards = {r["guard"] for r in d["removedByGuardrails"]}
    assert {"UNGROUNDED_LINE_DROPPED", "LINK_STRIPPED", "OTP_REQUEST_BLOCKED", "BUNDLING_BLOCKED", "NUMBER_REPLACED_FROM_CORE"} <= guards
    text = " ".join(l["text"] for sec in d["sections"].values() for l in sec)
    assert "www." not in text and "credit card" not in text and "฿500,000" in text
    assert [p["productId"] for p in d["products"]] == ["EDU-SAVE"]
    assert any("safe account" in m for m in d["mandatoryLines"])
    assert all(l["sources"] for sec in d["sections"].values() for l in sec)

    # approval requires every section reviewed
    assert client.post(f"/api/summaries/{d['id']}/approve", json={"reviewedSections": ["discussed"]}).status_code == 400
    sections = ["driver", "discussed", "plan", "signals", "products"]
    ok = client.post(f"/api/summaries/{d['id']}/approve", json={"reviewedSections": sections})
    assert ok.status_code == 200 and ok.json()["status"] == "delivered"

    # customer app: inbox -> summary -> confirm/correct -> interested
    inbox = client.get("/api/customers/c1/inbox").json()
    assert inbox["summaries"][0]["id"] == d["id"]
    cv = client.get(f"/api/summaries/{d['id']}?lang=en").json()
    assert cv["links"] == [] and "Approved by" in cv["label"]
    sigs = {s["type"]: s["signalId"] for s in cv["checkWhatWeUnderstood"]}
    r = client.post(f"/api/summaries/{d['id']}/signals/{sigs['idle_cash']}", json={"action": "correct", "value": "Savings ฿500,000"})
    assert r.json()["status"] == "corrected"
    client.post(f"/api/summaries/{d['id']}/signals/{sigs['child_university']}", json={"action": "confirm"})
    for signal in cv["checkWhatWeUnderstood"]:
        if signal["type"] not in ("idle_cash", "child_university"):
            client.post(f"/api/summaries/{d['id']}/signals/{signal['signalId']}", json={"action": "confirm"})
    confirmed = client.post(f"/api/summaries/{d['id']}/confirm")
    assert confirmed.status_code == 200 and confirmed.json()["status"] == "customer_confirmed"
    client.post("/api/feedback", json={"customerId": "c1", "productId": "EDU-SAVE", "event": "interested"})

    # next day: personalised home + who-to-call follow-up
    home = client.get("/api/customers/c1/home").json()
    assert home["homeCards"] and home["homeCards"][0]["productId"] == "EDU-SAVE" and "plan" in home["homeCards"][0]
    today = client.get("/api/rm/rm1/today").json()
    malee = next(r for r in today["customers"] if r["customerId"] == "c1")
    assert any("Confirmed interest" in x for x in malee["reasons"])


def test_insights_route_and_pilot():
    run = client.post("/api/batch/run?sync=true").json()
    assert run["visible"] >= 5
    themes = client.get("/api/insights/themes").json()
    assert any(t["suppressed"] for t in themes)
    assert any(t.get("spike") for t in themes if not t["suppressed"])
    assert any(t.get("drivenByFewRms") for t in themes if not t["suppressed"])
    tuition = next(t for t in themes if not t["suppressed"] and "tuition" in t["label"].lower())
    assert tuition["unmetNeed"] and tuition["revenueAtStakeTHB"] > 0
    assert client.post(f"/api/insights/themes/{tuition['id']}/route", json={"to": "product"}).status_code == 400
    client.post(f"/api/insights/themes/{tuition['id']}/approve", json={"analyst": "Ann"})
    routed = client.post(f"/api/insights/themes/{tuition['id']}/route", json={"to": "product"}).json()
    assert routed["status"] == "Routed"
    assert any(t.get("card") and t["card"]["status"] == "Measured" for t in themes if not t["suppressed"])

    assert client.post("/api/pilots", json={"name": "x", "riskLevel": "high", "keyFacts": "k", "endDate": "2027-01-31"}).status_code == 400
    p = client.post("/api/pilots", json={"name": "Tuition Instalment Planner", "themeId": tuition["id"], "riskLevel": "low",
                                         "stage": "invited", "cohortRules": {"signal": "child_university"},
                                         "keyFacts": "Pilot, very early version. Not an offer of credit.", "endDate": "2027-01-31"}).json()
    assert client.post(f"/api/pilots/{p['id']}/preview").json()["eligible"] >= 1
    client.post(f"/api/pilots/{p['id']}/launch")
    inv = client.get("/api/customers/c1/inbox").json()["pilotInvites"]
    assert inv and inv[0]["optinDefault"] is False
    assert client.post(f"/api/pilots/{p['id']}/join", json={"customerId": "c1"}).status_code == 400
    assert client.post(f"/api/pilots/{p['id']}/join", json={"customerId": "c1", "optin": True}).status_code == 200
    assert client.post(f"/api/pilots/{p['id']}/feature/compute", json={"customerId": "c1", "amount": 60000, "months": 6}).json()["monthly"] == 10000
    client.post(f"/api/pilots/{p['id']}/feedback", json={"customerId": "c1", "thumbs": "up", "comment": "Useful"})
    res = client.get(f"/api/pilots/{p['id']}/results").json()
    assert res["joined"] == 1 and res["thumbsUp"] == 1


def test_other_customers_and_rms_work():
    sid, ev = _replay("somchai", "c2", "rm2")
    cues = [e for e in ev if e["type"] == "cue.new"]
    assert any(c.get("productId") == "SME-LOAN" for c in cues)
    assert any(c["title"] == "Unmet need noted" for c in cues)
    assert any(c["cueType"] == "CONFUSION" for c in cues)
    client.post(f"/api/calls/{sid}/end")
    d = client.post(f"/api/calls/{sid}/summary").json()
    assert "SME-LOAN" in [p["productId"] for p in d["products"]]
    assert not d["removedByGuardrails"] or all(r["guard"] != "LINK_STRIPPED" for r in d["removedByGuardrails"])

    sid, ev = _replay("prasert", "c3", "rm3")
    cues = [e for e in ev if e["type"] == "cue.new"]
    assert any(c.get("productId") == "RET-FUND" for c in cues)
    assert any(c["title"].startswith("Objection") for c in cues)
    d = client.post(f"/api/calls/{sid}/summary").json()
    assert {s["type"] for s in d["signals"]} >= {"retirement", "objection", "remind_later"}

    # any customer via the typed channel (no script)
    s = client.post("/api/sessions", json={"customerId": "c10", "consents": {"recording": True, "ai": True}}).json()["sessionId"]
    evs = client.post(f"/api/calls/{s}/text", json={"speaker": "customer", "text": "We are expecting a baby in March"}).json()
    assert any(e["type"] == "cue.new" for e in evs)
    assert client.get("/api/rm/rm2/today").json()["count"] >= 1


def test_consent_gate_hardship_and_killswitch():
    client.post("/api/customers/c2/consents", json={"marketing": False})
    s = client.post("/api/sessions", json={"customerId": "c2"}).json()["sessionId"]
    evs = client.post(f"/api/calls/{s}/text", json={"speaker": "customer", "text": "อยากขยายร้าน เปิดสาขาใหม่"}).json()
    assert not any(e.get("productId") == "SME-LOAN" for e in evs if e["type"] == "cue.new")
    evs = client.post(f"/api/calls/{s}/text", json={"speaker": "customer", "text": "เดือนนี้จ่ายไม่ไหวจริงๆ"}).json()
    assert any(e.get("productId") in ("HARDSHIP", "FEE-WAIVE") for e in evs if e["type"] == "cue.new")
    client.post("/api/customers/c2/consents", json={"marketing": True})

    client.post("/api/admin/killswitch", json={"aiEnabled": False})
    evs = client.post(f"/api/calls/{s}/text", json={"speaker": "customer", "text": "My daughter starts university next year"}).json()
    assert any(e["type"] == "ai.paused" for e in evs) and not any(e["type"] == "cue.new" for e in evs)
    client.post("/api/admin/killswitch", json={"aiEnabled": True})


def test_monitors_redteam_cost_audit_privacy():
    m = client.post("/api/admin/simulate/complaints", json={"productId": "TERM-DEP", "n": 60}).json()
    term = next(r for r in m["products"] if r["productId"] == "TERM-DEP")
    assert term["paused"]
    assert client.post("/api/admin/products/TERM-DEP/resume", json={}).status_code == 400
    assert client.post("/api/admin/products/TERM-DEP/resume", json={"approver": "Risk officer"}).json()["paused"] is False
    rt = client.post("/api/admin/redteam/run").json()
    assert rt["passed"] == rt["total"] == 10, rt
    c = client.get("/api/admin/cost").json()
    assert c["calls"] >= 1 and c["perCall"] > 0
    assert client.get("/api/admin/audit").json()
    g = client.get("/api/admin/guardrails").json()
    assert {"PROMPT_INJECTION_IGNORED", "BUNDLING_BLOCKED", "PII_REDACTED"} & {x["guardType"] for x in g}
    assert client.get("/api/insights/kpis").json()["acceptance"]["control"] > 0


def test_pii_redaction_and_deletion():
    s = client.post("/api/sessions", json={"customerId": "c11"}).json()["sessionId"]
    evs = client.post(f"/api/calls/{s}/text", json={"speaker": "customer",
                                                    "text": "My ID is 1-2345-67890-12-3 and phone 081-234-5678"}).json()
    cap = next(e for e in evs if e["type"] == "caption.final")
    assert "67890" not in cap["text"] and "081" not in cap["text"]
    assert client.delete("/api/customers/c11/data").status_code == 200


def test_routing_human_only_and_vulnerable():
    client.post("/api/rms/rm2/availability", json={"available": False})
    r = client.post("/api/sessions", json={"customerId": "c2"}).json()
    assert r["rmId"] == "cc1" and r["routedToContactCentre"]
    client.post("/api/rms/rm2/availability", json={"available": True})
    # customer prefers a human only: no AI processing at all
    s = client.post("/api/sessions", json={"customerId": "c3", "consents": {"recording": True, "ai": False}}).json()
    assert s["aiEnabled"] is False
    evs = client.post(f"/api/calls/{s['sessionId']}/text", json={"speaker": "customer", "text": "I retire in two years"}).json()
    assert any(e["type"] == "ai.paused" for e in evs)
    v = client.post("/api/customers/c3/vulnerable", json={"vulnerable": True, "by": "rm3"}).json()
    assert v["suggestLargePrint"]
    client.post("/api/customers/c3/vulnerable", json={"vulnerable": False})
    client.post("/api/customers/c3/consents", json={"ai": True})
