# TrustLoop backend

TrustLoop is an RM call copilot for Thai banks. Its operating principle is **AI listens and writes. Rules decide. Humans approve.**

It works for **every RM and every customer**. The seed creates 40 RMs, a contact-centre agent and about 1,580 synthetic customers in the retail, SME and wealth segments. Malee, Somchai and Prasert are three scripted demo calls; any other customer works through a live mic, an MP3 upload or typed text.

## Run it
```bash
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8027 --reload   # or from the project root: npm run backend
# tests (full journey over HTTP + WebSocket, 3 customers/RMs, red-team 10/10)
python -m pytest -q tests
```
- Without any keys, everything runs offline:
  - mock summariser (built from the transcript)
  - local embeddings
  - scripted replay for audio
- To use real AI, copy `.env.example` to `.env` and set `LLM_API_KEY` (and optionally `ASR_API_KEY`). Then confirm model names and prices in `config.yaml`.
- To expose the backend to a Lovable-hosted front end, run `cloudflared tunnel --url http://localhost:8027` (or ngrok). Then set `VITE_API_BASE_URL` in Lovable to that URL.

## How it maps to the master plan
| Master plan | Where in code |
|---|---|
| A. In-app request, consent (recording / AI / marketing, unticked), human-only option | `POST /api/sessions`, `live.start_session` (no AI when the customer opts out of AI) |
| B. Smart routing to the RM, or the contact centre if the RM is unavailable; language attached | `live.start_session`, `POST /api/rms/{id}/availability`, agent `cc1` |
| C. Pre-call brief: recurring vs new, timeline, overdue promises, life events, next best conversation, blocked alternatives | `decision.brief`, `GET /api/customers/{id}/brief` |
| D. Live call: two channels, VAD (skips silence), glossary and Thai-number normalisation, PII redaction, kill-switch check, rule cue engine (scam / life event / hardship / unmet need / objection / remind-later / tone with quote / confusion / injection), capped small-classifier fallback, open asks, disclosure checklist, cost meter, translation toggle | `/ws/call/{id}`, `live.process_utterance`, `providers.VADSegmenter`, `text.py`, `config.yaml: cues` |
| E. Wrap-up warnings (unanswered asks, missing disclosures by product type) | `live.end_call`, `POST /api/calls/{id}/end` |
| F. One LLM call with strict JSON schema, then validators (safety filter for links / unapproved phones / OTP requests → grounding → numbers from transcript or core banking → approved-catalogue check → decision rules → mandatory lines); CRM auto-filled | `summary.py` (`SYSTEM_PROMPT`, `SUMMARY_SCHEMA`, `validate`) |
| RM edits (still safety-filtered) and approval (every section reviewed) | `PATCH /api/summaries/{id}`, `POST /api/summaries/{id}/approve` |
| G. Delivery only to the in-app inbox, AI-assisted label, no links, language selection (translation re-filtered), key facts, talk to a human, pilot invites | `summary.customer_view`, `GET /api/summaries/{id}?lang=` |
| H. Feedback: confirm/correct, interested / remind / not interested, RM dismiss with reason (not a customer "no") | `summary.signal_action`, `decision.record_feedback`, `POST /api/cues/{id}/dismiss` |
| I. Decision core: 10 rules (offered, eligibility, applicability/hardship, suitability, marketing consent, no bundling, suppression 90d, contact cap 30d, auto-pause, holdout), benefit lane, score P×C×V×L×(1+B), Beta learning / Thompson option, 10% control group, who-to-call (10 of 1,500) | `decision.py` |
| J. Personalised home cards (confirmed signals only, consent-gated, plan maths from rules) | `decision.home_cards`, `GET /api/customers/{id}/home` |
| K. Insights batch: facets (never raw transcripts), local embeddings, clustering, label only new themes, spikes, k=10 / m=3 privacy filter, normalised by RM book, "driven by 1–2 RMs" flag, unmet needs, revenue / churn at stake, analyst approval, routing (to RM vs product), before/after measurement | `insights.py`, `/api/batch/*`, `/api/insights/*` |
| L. Pilots: high-risk pilots rejected (sandbox), staff first, cohort from *confirmed* signals + consent + eligibility, vulnerable excluded, explicit opt-in (`optin: true`), key facts + end date mandatory, feature usage, feedback, results | `pilots.py`, `/api/pilots/*` |
| Security console | kill switch, monitors (complaint / not-interested / correction / fairness) with auto-pause and human-only resume, guardrail feed (`/ws/admin`), 10 red-team tests mapped to the OWASP LLM Top 10, audit log (model / prompt / rules versions + hashes), privacy panel, cost panel (vs a chatbot, RM minutes saved) — `security.py`, `/api/admin/*` |
| Privacy | PII redacted before any AI; no voiceprints; emotion never stored; RM sets the vulnerable flag (never inferred); `DELETE /api/customers/{id}/data` also rebuilds embeddings and themes |

## Field names the front end must use
- **Cue events:** `cueType` holds the cue kind (`OPPORTUNITY`, `SCAM`, `TONE`, `CONFUSION`). The top-level `type` is always the event name (`cue.new`).
- **Guardrail events:** `{type: "guardrail.event", guardType, detail}`.
- **Replay:** emits `replay.done` when finished. `POST /api/calls/{id}/end` emits `call.ended` with `warnings`.
- **Approve:** send `{"reviewedSections": ["driver", "discussed", "plan", "signals", "products"]}`. Only sections that exist are required.
- **Audio frames:** 16 kHz mono 16-bit PCM, with a 1-byte channel prefix (0 = RM, 1 = customer). Alternatively, send `{"type":"channel","speaker":"rm"}` once and then unprefixed frames.
- **Extra WebSocket controls:** `{"type":"text","speaker","text"}`, `{"type":"translate","on":true}`, `{"type":"replay","script":"malee|somchai|prasert"}`, `{"type":"flush"}`, `{"type":"end"}`.
- **Demo helpers:**
  - `POST /api/demo/reset`
  - `POST /api/demo/next-day` (nightly batch + monitors)
  - `GET /api/demo/scripts`
  - `POST /api/admin/simulate/complaints`

## Honest limits (say these if asked)
- State is in memory, and `POST /api/demo/reset` reseeds it. Postgres is the production path.
- Prices and model names in `config.yaml` are placeholders and must be confirmed live.
- Live-mic ASR uses VAD-segmented utterances sent to an OpenAI-compatible transcription endpoint, giving about 1–2 s captions. Production would use a streaming Thai ASR, self-hosted Typhoon/Pathumma.
- Admin endpoints are open unless `ADMIN_TOKEN` is set. Production needs SSO and RBAC.
