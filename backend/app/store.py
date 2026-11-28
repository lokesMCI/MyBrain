"""In-memory data store (hackathon). Tables are dicts/lists; `reset()` reseeds.

Every write that matters goes through `audit()`. Raw utterance text is kept
encrypted-at-rest in spirit: only `text_redacted` is ever passed to AI providers
or returned by APIs; reading `text_raw` is audited.
"""
from __future__ import annotations

import asyncio
import hashlib
import itertools
import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from .config import cfg, rules_version


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime | None = None) -> str:
    return (dt or now()).isoformat(timespec="seconds")


def h(obj: Any) -> str:
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, default=str, sort_keys=True).encode()).hexdigest()[:16]


class Store:
    def __init__(self) -> None:
        self._ids = defaultdict(lambda: itertools.count(1))
        self.customers: dict[str, dict] = {}
        self.holdings: list[dict] = []
        self.products: dict[str, dict] = {}
        self.consents: dict[str, dict] = {}
        self.rms: dict[str, dict] = {}
        self.sessions: dict[str, dict] = {}
        self.utterances: dict[str, dict] = {}
        self.cues: dict[str, dict] = {}
        self.asks: dict[str, dict] = {}
        self.disclosures: dict[str, dict] = {}          # session_id -> {item: {done_at, utterance_id}}
        self.summaries: dict[str, dict] = {}
        self.signals: dict[str, dict] = {}
        self.action_items: dict[str, dict] = {}
        self.feedback: list[dict] = []
        self.suppressions: dict[tuple, str] = {}         # (customer, product) -> until iso
        self.contact_log: list[dict] = []
        self.propensity: dict[tuple, list] = {}          # (product, signal, segment) -> [alpha, beta]
        self.themes: dict[str, dict] = {}
        self.insight_cards: dict[str, dict] = {}
        self.pilots: dict[str, dict] = {}
        self.pilot_participants: list[dict] = []
        self.guardrail_events: list[dict] = []
        self.monitors: dict[str, dict] = {}
        self.settings: dict[str, Any] = {"ai_enabled": True}
        self.audit_log: list[dict] = []
        self.cost_ledger: list[dict] = []
        self.batch_runs: dict[str, dict] = {}
        self.product_tickets: list[dict] = []
        # realtime fan-out
        self.session_subs: dict[str, list[asyncio.Queue]] = defaultdict(list)
        self.admin_subs: list[asyncio.Queue] = []
        self.batch_subs: list[asyncio.Queue] = []

    # ---------- ids ----------
    def new_id(self, prefix: str) -> str:
        return f"{prefix}{next(self._ids[prefix])}"

    # ---------- realtime ----------
    @staticmethod
    def _put(q: "asyncio.Queue", event: dict) -> None:
        """Thread-safe: sync endpoints run in a threadpool, queues belong to the event loop."""
        loop = getattr(q, "_tl_loop", None)
        try:
            running = asyncio.get_running_loop()
        except RuntimeError:
            running = None
        if loop is None or loop is running:
            q.put_nowait(event)
        else:
            loop.call_soon_threadsafe(q.put_nowait, event)

    @staticmethod
    def new_queue() -> "asyncio.Queue":
        q: asyncio.Queue = asyncio.Queue()
        q._tl_loop = asyncio.get_running_loop()  # type: ignore[attr-defined]
        return q

    def publish(self, session_id: str, event: dict) -> None:
        for q in list(self.session_subs.get(session_id, [])):
            self._put(q, event)

    def publish_admin(self, event: dict) -> None:
        for q in list(self.admin_subs):
            self._put(q, event)

    def publish_batch(self, event: dict) -> None:
        for q in list(self.batch_subs):
            self._put(q, event)

    # ---------- governance ----------
    def audit(self, actor: str, action: str, entity: str, entity_id: str | None = None,
              inp: Any = None, out: Any = None, model_v: str | None = None, prompt_v: str | None = None) -> dict:
        row = {
            "id": self.new_id("a"), "ts": iso(), "actor": actor, "action": action,
            "entity": entity, "entityId": entity_id, "modelVersion": model_v,
            "promptVersion": prompt_v, "rulesVersion": rules_version(),
            "inputHash": h(inp) if inp is not None else None,
            "outputHash": h(out) if out is not None else None,
        }
        self.audit_log.append(row)
        return row

    def guardrail(self, gtype: str, detail: str, session_id: str | None = None, extra: dict | None = None) -> dict:
        ev = {"id": self.new_id("g"), "ts": iso(), "type": "guardrail.event", "guardType": gtype,
              "detail": detail, "sessionId": session_id, **(extra or {})}
        self.guardrail_events.append(ev)
        self.publish_admin(ev)   # live-call callers append the returned event to their own session stream
        return ev

    def cost(self, session_id: str | None, kind: str, units: float, usd: float, note: str = "") -> None:
        self.cost_ledger.append({"ts": iso(), "sessionId": session_id, "kind": kind,
                                 "units": units, "usd": round(usd, 6), "note": note})

    def session_cost(self, session_id: str) -> dict:
        rows = [r for r in self.cost_ledger if r["sessionId"] == session_id]
        asr_s = sum(r["units"] for r in rows if r["kind"] == "asr")
        tokens = int(sum(r["units"] for r in rows if r["kind"] == "llm"))
        return {"type": "cost.update", "usd": round(sum(r["usd"] for r in rows), 5),
                "asrSeconds": round(asr_s, 1), "llmTokens": tokens}

    # ---------- helpers ----------
    def consent(self, customer_id: str) -> dict:
        return self.consents.setdefault(customer_id, {"recording": False, "ai_assist": False,
                                                      "marketing": False, "pilot_optin": False})

    def holdings_of(self, customer_id: str) -> list[dict]:
        return [x for x in self.holdings if x["customer_id"] == customer_id]

    def summaries_of(self, customer_id: str, status: str | None = "delivered") -> list[dict]:
        out = [s for s in self.summaries.values() if s["customer_id"] == customer_id and (status is None or s["status"] == status)]
        return sorted(out, key=lambda s: s["created_at"], reverse=True)

    def in_holdout(self, customer_id: str) -> bool:
        pct = cfg()["thresholds"]["holdout_pct"]
        forced = self.customers.get(customer_id, {}).get("holdout")
        if forced is not None:
            return bool(forced)
        return int(hashlib.md5(customer_id.encode()).hexdigest(), 16) % 100 < pct


STORE = Store()


def reset_store() -> Store:
    global STORE
    subs = (STORE.session_subs, STORE.admin_subs, STORE.batch_subs)
    fresh = Store()
    fresh.session_subs, fresh.admin_subs, fresh.batch_subs = subs  # keep live connections
    STORE.__dict__.clear()
    STORE.__dict__.update(fresh.__dict__)
    return STORE
