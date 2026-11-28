"""TrustLoop API. REST + WebSocket + SSE, matching the Lovable front-end contract (LOVABLE_PROMPT.md, Prompt 2)."""
from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import Body, Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from . import config, decision, insights, live, pilots, providers, security, summary
from .config import cfg, rules_version
from .seed import SCRIPTS, seed
from .store import STORE, iso, reset_store

app = FastAPI(title="TrustLoop API", version="1.0",
              description="RM call copilot: AI listens and writes, rules decide, humans approve.")
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])


def _boot() -> None:
    reset_store()
    seed(STORE)
    providers.DEMO_DICTIONARY.clear()
    for sc in SCRIPTS.values():
        for _, th, en in sc["lines"]:
            if en:
                providers.DEMO_DICTIONARY[th] = en
    insights.run_batch()          # so Insights has themes immediately
    pilots.seed_recommended()     # pilot ideas shaped by those themes, visible from the start
    security.compute_monitors()


_boot()


def admin(x_admin_token: str | None = Header(default=None)) -> None:
    if config.ADMIN_TOKEN and x_admin_token != config.ADMIN_TOKEN:
        raise HTTPException(401, "Admin token required")


def _cust(cid: str) -> dict:
    if cid not in STORE.customers:
        raise HTTPException(404, "Unknown customer")
    return STORE.customers[cid]


def _sess(sid: str) -> dict:
    if sid not in STORE.sessions:
        raise HTTPException(404, "Unknown session")
    return STORE.sessions[sid]


# ===================================================================== health
@app.get("/api/health")
def health():
    return {"ok": True, "time": iso(), "providers": {k: config.provider(k) for k in ("llm", "asr", "translate")},
            "embed": cfg()["providers"]["embed"], "models": cfg()["models"], "rulesVersion": rules_version(),
            "promptVersion": summary.PROMPT_VERSION, "aiEnabled": STORE.settings["ai_enabled"],
            "counts": {"customers": len(STORE.customers), "rms": len(STORE.rms), "summaries": len(STORE.summaries)}}


# ===================================================================== customer app
@app.get("/api/customers")
def customers(rmId: str | None = None, limit: int = 50):
    rows = [c for c in STORE.customers.values() if (not rmId or c["rm_id"] == rmId) and not c.get("is_staff")]
    return [{k: c.get(k) for k in ("id", "name", "name_th", "age", "segment", "province", "rm_id")} for c in rows[:limit]]


@app.get("/api/customers/{cid}/home")
def home(cid: str):
    c = _cust(cid)
    bal = [h for h in STORE.holdings_of(cid)]
    return {"customer": {k: c.get(k) for k in ("id", "name", "name_th", "language")},
            "rm": STORE.rms[c["rm_id"]]["name"], "holdings": bal, "homeCards": decision.home_cards(cid),
            "homeCardsNote": "Personalised from what you confirmed", "pilotInvites": pilots.pending_invites_for(cid),
            "consents": STORE.consent(cid)}


@app.post("/api/customers/{cid}/consents")
def update_consents(cid: str, body: dict = Body(...)):
    _cust(cid)
    cons = STORE.consent(cid)
    for k_in, k in (("recording", "recording"), ("ai", "ai_assist"), ("ai_assist", "ai_assist"), ("marketing", "marketing")):
        if k_in in body:
            cons[k] = bool(body[k_in])
    STORE.audit("customer", "consent.update", "customer", cid, inp=body)
    return cons


@app.post("/api/sessions")
def create_session(body: dict = Body(...)):
    cid = body.get("customerId")
    _cust(cid)
    cons = body.get("consents") or {}
    if cons and not cons.get("recording", True):
        raise HTTPException(400, "Recording consent is required for an assisted call; offer a human-only call instead")
    script = body.get("script") or next((k for k, v in SCRIPTS.items() if v["customer_id"] == cid), None)
    s = live.start_session(cid, body.get("rmId"), cons, body.get("language", "th"), body.get("reason"), script)
    return {"sessionId": s["id"], "customerId": cid, "rmId": s["rm_id"], "routedToContactCentre": s["routed_to_contact_centre"],
            "aiEnabled": s["ai_enabled"], "script": script,
            "requiredDisclosures": cfg()["required_disclosures"].get("savings", []),
            "wsUrl": f"/ws/call/{s['id']}", "badge": "Verified in-app call"}


@app.get("/api/customers/{cid}/inbox")
def inbox(cid: str):
    _cust(cid)
    return summary.inbox(cid)


@app.get("/api/summaries/{sid}")
def get_summary(sid: str, lang: str | None = None, view: str | None = None):
    if sid not in STORE.summaries:
        raise HTTPException(404)
    s = STORE.summaries[sid]
    if view == "rm" or s["status"] != "delivered":
        return summary.rm_view(sid)
    return summary.customer_view(sid, lang)


@app.post("/api/summaries/{sid}/signals/{signal_id}")
def signal(sid: str, signal_id: str, body: dict = Body(...)):
    if signal_id not in STORE.signals:
        raise HTTPException(404)
    return summary.signal_action(sid, signal_id, body.get("action"), body.get("value"))


@app.post("/api/summaries/{sid}/report")
def summary_report(sid: str, body: dict = Body(...)):
    if sid not in STORE.summaries:
        raise HTTPException(404)
    return summary.report_problem(sid, str(body.get("note", "")))


@app.post("/api/summaries/{sid}/confirm")
def summary_confirm(sid: str):
    if sid not in STORE.summaries:
        raise HTTPException(404)
    return summary.confirm_customer(sid)


@app.post("/api/feedback")
def feedback(body: dict = Body(...)):
    cid = body["customerId"]
    _cust(cid)
    ev = body["event"]
    if ev not in ("interested", "remind", "not_interested", "complaint", "accepted"):
        raise HTTPException(400, "event must be interested|remind|not_interested|complaint|accepted")
    sig = body.get("signalType")
    if not sig and body.get("productId"):
        sig = next((t for t, ps in cfg()["signal_products"].items() if body["productId"] in ps
                    and any(s["type"] == t for s in decision.customer_signals(cid, True))), None)
    return decision.record_feedback(cid, body.get("productId"), ev, sig, body.get("remindAt"), body.get("reason"))


@app.post("/api/pilots/{pid}/join")
def pilot_join(pid: str, body: dict = Body(...)):
    return pilots.join(pid, body["customerId"], body.get("optin"))


@app.post("/api/pilots/{pid}/decline")
def pilot_decline(pid: str, body: dict = Body(...)):
    return pilots.decline(pid, body["customerId"])


@app.post("/api/pilots/{pid}/feedback")
def pilot_feedback(pid: str, body: dict = Body(...)):
    return pilots.feedback(pid, body["customerId"], body.get("thumbs"), body.get("comment"))


@app.post("/api/pilots/{pid}/leave")
def pilot_leave(pid: str, body: dict = Body(...)):
    return pilots.leave(pid, body["customerId"])


@app.post("/api/pilots/{pid}/feature/compute")
def pilot_compute(pid: str, body: dict = Body(...)):
    return pilots.compute_feature(pid, body["customerId"], float(body["amount"]), int(body["months"]))


@app.delete("/api/customers/{cid}/data")
def delete_customer_data(cid: str):
    """PDPA deletion: utterances, signals, feedback, and derived aggregates (themes are recomputed)."""
    _cust(cid)
    sess_ids = {s["id"] for s in STORE.sessions.values() if s["customer_id"] == cid}
    STORE.utterances = {k: v for k, v in STORE.utterances.items() if v["session_id"] not in sess_ids}
    STORE.signals = {k: v for k, v in STORE.signals.items() if v["customer_id"] != cid}
    STORE.feedback = [f for f in STORE.feedback if f["customer_id"] != cid]
    STORE.summaries = {k: v for k, v in STORE.summaries.items() if v["customer_id"] != cid}
    insights.run_batch()  # embeddings/clusters are rebuilt without this customer
    STORE.audit("dpo", "customer.delete", "customer", cid)
    return {"deleted": cid, "note": "Utterances, signals, summaries, feedback removed; embeddings and themes recomputed"}


# ===================================================================== RM console
@app.get("/api/rms")
def rms():
    return [r for r in STORE.rms.values() if r["kind"] == "contact_centre" or int(r["id"][2:]) <= 10]


@app.post("/api/rms/{rm_id}/availability")
def rm_availability(rm_id: str, body: dict = Body(...)):
    if rm_id not in STORE.rms:
        raise HTTPException(404)
    STORE.rms[rm_id]["available"] = bool(body.get("available", True))
    return STORE.rms[rm_id]


@app.post("/api/customers/{cid}/vulnerable")
def mark_vulnerable(cid: str, body: dict = Body(...)):
    """Set by the RM only (never inferred by AI). Used to exclude from credit/investment pilots and to offer large print."""
    c = _cust(cid)
    c["vulnerable"] = bool(body.get("vulnerable"))
    STORE.audit(body.get("by", "rm"), "customer.vulnerable", "customer", cid, inp=c["vulnerable"])
    return {"customerId": cid, "vulnerable": c["vulnerable"], "suggestLargePrint": c["vulnerable"]}


@app.get("/api/rm/{rm_id}/today")
def today(rm_id: str):
    if rm_id not in STORE.rms:
        raise HTTPException(404)
    return decision.who_to_call(rm_id)


@app.get("/api/customers/{cid}/brief")
def brief(cid: str, reason: str | None = None):
    _cust(cid)
    return decision.brief(cid, reason)


@app.get("/api/calls/{sid}")
def call_state(sid: str):
    s = _sess(sid)
    return {"session": {k: v for k, v in s.items() if k not in ("servicing", "fired")},
            "utterances": [{k: v for k, v in STORE.utterances[u].items() if k != "text_raw"} for u in s["utterance_ids"]],
            "cues": [c for c in STORE.cues.values() if c["session_id"] == sid],
            "asks": [a for a in STORE.asks.values() if a["session_id"] == sid],
            "disclosures": STORE.disclosures.get(sid, {}), "cost": STORE.session_cost(sid)}


@app.post("/api/calls/{sid}/text")
def typed_text(sid: str, body: dict = Body(...)):
    """Typed channel (and test hook): runs the exact same pipeline as audio."""
    s = _sess(sid)
    s["clock"] += 3
    evs = live.process_utterance(s, body.get("speaker", "customer"), body["text"], s["clock"] - 3, s["clock"])
    for e in evs:
        STORE.publish(sid, e)
    return evs


@app.post("/api/calls/{sid}/translate")
def toggle_translate(sid: str, body: dict = Body(...)):
    _sess(sid)["translate"] = bool(body.get("on"))
    return {"translate": STORE.sessions[sid]["translate"]}


async def _replay(sid: str, script: str, speed: float = 1.0) -> None:
    s = STORE.sessions[sid]
    sc = SCRIPTS[script]
    s["inject_demo_faults"] = sc.get("inject_demo_faults", False)
    for speaker, text, en in sc["lines"]:
        if STORE.sessions.get(sid, {}).get("ended_at"):
            break  # RM ended the call early
        words = text.split()
        STORE.publish(sid, {"type": "caption.partial", "speaker": speaker,
                            "text": " ".join(words[: max(1, len(words) // 2)]) + " …"})
        await asyncio.sleep(1.2 / speed)
        dur = max(2.0, len(en or text) / 14)
        # customer: Thai + English translation; RM: English only, no translation
        evs = live.process_utterance(s, speaker, text, s["clock"], s["clock"] + dur,
                                     translation_hint=en if speaker == "customer" else None)
        s["clock"] += dur
        for e in evs:
            STORE.publish(sid, e)
        await asyncio.sleep((1.6 + len(en or text) / 55) / speed)  # time to read the line on stage
    STORE.publish(sid, {"type": "replay.done", "sessionId": sid})


@app.post("/api/calls/{sid}/replay")
async def replay(sid: str, body: dict = Body(default={})):
    s = _sess(sid)
    script = body.get("script") or s.get("script") or "malee"
    if script not in SCRIPTS:
        raise HTTPException(400, f"Unknown script; available: {list(SCRIPTS)}")
    asyncio.create_task(_replay(sid, script, float(body.get("speed", 1.0))))
    return {"started": True, "script": script, "lines": len(SCRIPTS[script]["lines"])}


@app.post("/api/calls/{sid}/upload")
async def upload(sid: str, file: UploadFile = File(...), speakers: str = Form("alternate")):
    s = _sess(sid)
    data = await file.read()
    if not providers.asr_available():
        STORE.publish(sid, {"type": "notice", "text": "ASR not configured: playing the scripted transcript instead"})
        asyncio.create_task(_replay(sid, s.get("script") or "malee"))
        return {"mode": "replay-fallback"}

    async def run():
        try:
            res = await asyncio.to_thread(providers.transcribe_bytes, data, file.filename or "call.mp3", True)
        except Exception as e:  # network / vendor failure -> fall back so the demo continues
            STORE.publish(sid, {"type": "notice", "text": f"ASR failed ({type(e).__name__}); playing scripted transcript"})
            await _replay(sid, s.get("script") or "malee")
            return
        segs = res["segments"] or [{"start": i * 3, "end": i * 3 + 3, "text": t}
                                   for i, t in enumerate(x for x in res["text"].replace("?", "?|").replace(".", ".|").split("|") if x.strip())]
        for i, seg in enumerate(segs):
            spk = ("rm" if i % 2 == 0 else "customer") if speakers == "alternate" else speakers
            evs = live.process_utterance(s, spk, seg["text"].strip(), seg["start"], seg["end"])
            for e in evs:
                STORE.publish(sid, e)
            await asyncio.sleep(0.3)
        STORE.publish(sid, {"type": "replay.done", "sessionId": sid})

    asyncio.create_task(run())
    return {"mode": "asr", "bytes": len(data)}


@app.post("/api/calls/{sid}/end")
def end(sid: str):
    _sess(sid)
    out = live.end_call(sid)
    STORE.publish(sid, {"type": "call.ended", **out})
    return out


@app.post("/api/calls/{sid}/summary")
def make_summary(sid: str):
    _sess(sid)
    return summary.create_summary(sid)


@app.patch("/api/summaries/{sid}")
def patch_summary(sid: str, body: dict = Body(...)):
    return summary.edit_summary(sid, body.get("edits", []))


@app.post("/api/summaries/{sid}/approve")
def approve(sid: str, body: dict = Body(default={})):
    return summary.approve(sid, body.get("reviewedSections"), body.get("rmId"))


@app.post("/api/cues/{cue_id}/dismiss")
def dismiss(cue_id: str, body: dict = Body(...)):
    c = STORE.cues.get(cue_id) or (_ for _ in ()).throw(HTTPException(404))
    c["dismissed_reason"] = body.get("reason", "other")
    sess = STORE.sessions[c["session_id"]]
    if c.get("product_id"):
        decision.record_feedback(sess["customer_id"], c["product_id"], "rm_dismiss", c.get("signalType"),
                                 reason=c["dismissed_reason"], actor="rm")  # NOT a customer "no"
    return c


@app.post("/api/asks/{ask_id}/done")
def ask_done(ask_id: str):
    a = STORE.asks.get(ask_id) or (_ for _ in ()).throw(HTTPException(404))
    a["status"] = "done"
    STORE.publish(a["session_id"], {"type": "ask.done", "id": ask_id, "text": a["text"], "by": "rm"})
    return a


# ===================================================================== WebSockets
@app.websocket("/ws/call/{sid}")
async def ws_call(ws: WebSocket, sid: str):
    await ws.accept()
    if sid not in STORE.sessions:
        await ws.send_json({"type": "error", "detail": "unknown session"})
        await ws.close()
        return
    s = STORE.sessions[sid]
    q: asyncio.Queue = STORE.new_queue()
    STORE.session_subs[sid].append(q)
    segmenters = {"rm": providers.VADSegmenter(), "customer": providers.VADSegmenter()}
    state = {"explicit": None, "last_partial": 0.0}

    async def sender():
        while True:
            ev = await q.get()
            await ws.send_json(ev)

    async def handle_segment(speaker: str, pcm: bytes):
        secs = len(pcm) / 2 / cfg()["audio"]["sample_rate"]
        if not providers.asr_available():
            STORE.publish(sid, {"type": "caption.final", "speaker": speaker, "t": round(s["clock"], 1),
                                "text": "(speech detected - ASR not configured: use Replay, Upload or typed text)"})
            return
        try:
            res = await asyncio.to_thread(providers.transcribe_bytes, providers.pcm_to_wav(pcm), "seg.wav", False)
        except Exception as e:
            STORE.publish(sid, {"type": "notice", "text": f"ASR error: {type(e).__name__}"})
            return
        text = res["text"].strip()
        if not text:
            return
        evs = live.process_utterance(s, speaker, text, s["clock"], s["clock"] + secs, asr_seconds=secs)
        s["clock"] += secs
        for e in evs:
            STORE.publish(sid, e)

    send_task = asyncio.create_task(sender())
    try:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            if msg.get("bytes") is not None:
                data = msg["bytes"]
                if state["explicit"]:
                    speaker, pcm = state["explicit"], data
                else:
                    speaker, pcm = ("customer" if data[:1] == b"\x01" else "rm"), data[1:]
                seg = segmenters[speaker].feed(pcm)
                if segmenters[speaker].speaking:
                    loop_t = asyncio.get_running_loop().time()
                    if loop_t - state["last_partial"] > 1.0:
                        state["last_partial"] = loop_t
                        STORE.publish(sid, {"type": "caption.partial", "speaker": speaker, "text": "…"})
                if seg:
                    asyncio.create_task(handle_segment(speaker, seg))
            elif msg.get("text"):
                try:
                    ctl = json.loads(msg["text"])
                except json.JSONDecodeError:
                    continue
                t = ctl.get("type")
                if t == "channel":
                    state["explicit"] = ctl.get("speaker")
                elif t == "text":
                    s["clock"] += 3
                    for e in live.process_utterance(s, ctl.get("speaker", "customer"), ctl["text"], s["clock"] - 3, s["clock"]):
                        STORE.publish(sid, e)
                elif t == "translate":
                    s["translate"] = bool(ctl.get("on"))
                elif t == "replay":
                    asyncio.create_task(_replay(sid, ctl.get("script") or s.get("script") or "malee"))
                elif t == "flush":
                    for spk, sg in segmenters.items():
                        if (pcm := sg.flush()):
                            asyncio.create_task(handle_segment(spk, pcm))
                elif t == "end":
                    out = live.end_call(sid)
                    STORE.publish(sid, {"type": "call.ended", **out})
    except WebSocketDisconnect:
        pass
    finally:
        send_task.cancel()
        if q in STORE.session_subs.get(sid, []):
            STORE.session_subs[sid].remove(q)


@app.websocket("/ws/admin")
async def ws_admin(ws: WebSocket):
    await ws.accept()
    q: asyncio.Queue = STORE.new_queue()
    STORE.admin_subs.append(q)
    try:
        for ev in STORE.guardrail_events[-20:]:
            await ws.send_json(ev)
        while True:
            await ws.send_json(await q.get())
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if q in STORE.admin_subs:
            STORE.admin_subs.remove(q)


# ===================================================================== insights
@app.post("/api/batch/run")
async def batch_run(sync: bool = False):
    if sync:
        return insights.run_batch()
    asyncio.create_task(insights.run_batch_async())
    return {"started": True, "stream": "/api/batch/stream", "steps": insights.STEPS}


@app.get("/api/batch/stream")
async def batch_stream():
    q: asyncio.Queue = STORE.new_queue()
    STORE.batch_subs.append(q)

    async def gen():
        try:
            while True:
                ev = await q.get()
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
                if ev["type"] == "batch.done":
                    break
        finally:
            if q in STORE.batch_subs:
                STORE.batch_subs.remove(q)
    return StreamingResponse(gen(), media_type="text/event-stream")


@app.get("/api/insights/kpis")
def kpis():
    return insights.kpis()


@app.get("/api/insights/themes")
def themes():
    return insights.themes()


@app.get("/api/insights/themes/{tid}")
def theme(tid: str):
    if tid not in STORE.themes:
        raise HTTPException(404)
    return insights.theme_view(STORE.themes[tid], detail=True)


@app.post("/api/insights/themes/{tid}/approve")
def theme_approve(tid: str, body: dict = Body(default={})):
    if tid not in STORE.insight_cards:
        raise HTTPException(404)
    return insights.approve_card(tid, body.get("analyst", "analyst"))


@app.post("/api/insights/themes/{tid}/route")
def theme_route(tid: str, body: dict = Body(...)):
    if tid not in STORE.insight_cards:
        raise HTTPException(404)
    return insights.route_card(tid, body.get("to", "product"))


# ===================================================================== pilots
@app.get("/api/pilots")
def pilot_list():
    return [{**p, **{k: v for k, v in pilots.results(p["id"]).items() if k in ("invited", "joined", "thumbsUp", "thumbsDown")}}
            for p in STORE.pilots.values()]


@app.post("/api/pilots")
def pilot_create(body: dict = Body(...)):
    return pilots.create(body)


@app.post("/api/pilots/{pid}/preview")
def pilot_preview(pid: str):
    return pilots.preview(pid)


@app.post("/api/pilots/{pid}/launch")
def pilot_launch(pid: str, body: dict = Body(default={})):
    if body.get("stage"):
        STORE.pilots[pid]["stage"] = body["stage"]
    return pilots.launch(pid)


@app.get("/api/pilots/{pid}/results")
def pilot_results(pid: str):
    return pilots.results(pid)


# ===================================================================== security / admin
@app.get("/api/admin/killswitch", dependencies=[Depends(admin)])
def ks_get():
    return {"aiEnabled": STORE.settings["ai_enabled"]}


@app.post("/api/admin/killswitch", dependencies=[Depends(admin)])
def ks_set(body: dict = Body(...)):
    return security.set_killswitch(bool(body.get("aiEnabled", body.get("enabled", True))), body.get("actor", "risk_officer"))


@app.get("/api/admin/monitors", dependencies=[Depends(admin)])
def monitors():
    return security.compute_monitors()


@app.post("/api/admin/products/{pid}/resume", dependencies=[Depends(admin)])
def resume(pid: str, body: dict = Body(default={})):
    return security.resume_product(pid, body.get("approver"))


@app.post("/api/admin/simulate/complaints", dependencies=[Depends(admin)])
def sim_complaints(body: dict = Body(...)):
    return security.simulate_complaints(body["productId"], int(body.get("n", 40)))


@app.get("/api/admin/guardrails", dependencies=[Depends(admin)])
def guardrails(limit: int = 100):
    return STORE.guardrail_events[-limit:][::-1]


@app.post("/api/admin/redteam/run", dependencies=[Depends(admin)])
def redteam():
    return security.run_redteam()


@app.get("/api/admin/audit", dependencies=[Depends(admin)])
def audit(limit: int = 200):
    return STORE.audit_log[-limit:][::-1]


@app.get("/api/admin/cost", dependencies=[Depends(admin)])
def cost():
    return security.cost_panel()


@app.get("/api/admin/privacy", dependencies=[Depends(admin)])
def privacy():
    th = cfg()["thresholds"]
    return {"kCustomers": th["k_customers"], "mRms": th["m_rms"], "rawTranscriptsInInsights": False,
            "piiRedactedBeforeAI": True, "voiceprints": False, "emotionStored": False,
            "dataResidency": "Production: self-hosted Thai ASR (Typhoon/Pathumma) in Thailand",
            "vendorRetention": "Zero-retention, no training on bank data (contractual)",
            "deletion": "DELETE /api/customers/{id}/data removes utterances, signals, summaries, feedback; recomputes embeddings/themes"}


# ===================================================================== demo control
@app.post("/api/demo/reset")
def demo_reset():
    _boot()
    return {"reset": True, "customers": len(STORE.customers), "summaries": len(STORE.summaries)}


@app.post("/api/demo/next-day")
def next_day():
    """Simulates the nightly jobs: insights batch + monitors (learning is already applied on each feedback event)."""
    b = insights.run_batch()
    m = security.compute_monitors()
    return {"batch": {k: v for k, v in b.items() if k != "steps"}, "pausedProducts": [r["productId"] for r in m["products"] if r["paused"]]}


@app.get("/api/demo/scripts")
def scripts():
    return {k: {"customerId": v["customer_id"], "rmId": v["rm_id"],
                "lines": [{"speaker": s, "th": th, "en": en} for s, th, en in v["lines"]]} for k, v in SCRIPTS.items()}
