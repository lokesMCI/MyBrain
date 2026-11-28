# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

## TrustLoop external backend

Set the backend origin in the top-bar gear dialog; it is saved as `tl-backend-url`
in localStorage and takes precedence over `VITE_API_BASE_URL`. An empty override
explicitly selects mock mode. A startup transport failure falls back to MOCK;
HTTP 4xx/5xx errors show a toast and do not silently substitute fictional data.
The external server must allow this app's origin through CORS and WebSocket
origin checks; never paste a credential into the URL. This client does not add
authentication credentials because none were included in the contract.

REST paths follow the uploaded `/api/*` contract. Response schemas were not
included, so the adapter currently expects these JSON aggregates:
- Customer home: `{ customer, catalogue?, recommendations?, meetings?, consent?, signals?, homeCards?, invitation?, productResponses?, reminders? }`.
- RM today (`rm-001`): `{ customers, meetings?, tasks? }`.
- Customer brief: the UI's `Brief` fields plus optional `meeting`, `catalogue`,
  `recommendations`, `signals` and `disclosures`.
- Session creation: `{ sessionId }` (or `{ id }`), with optional `meeting`.
- Inbox: an array of summaries with `id`, or `{ summaries: [...] }`.
- Summary draft: `{ id, ...Summary }`; summary reads may use `plan` instead of
  `actions`, and carry `driver`, `signals` and `products`. PATCH uses `itemId/text`
  for line edits and section arrays for signals/products/plan edits. Customer
  confirmation uses PATCH status because no separate confirmation endpoint was
  supplied. Approval sends all five reviewedSections in their specified order.
- Insights KPIs: the `Insights` shape; themes, pilots, monitors, guardrails, audit
  and red-team results are arrays of their corresponding UI types.
- Killswitch: `{ aiOn }`; cost: `{ cost, tokens, asrSeconds }`.
- Batch SSE: JSON `{ step, done? }` in message/progress events, or a done event.
- Pilot results: `{ optInRate, usage, positive, negative, themeChange, comments }`,
  with rates in percent and comments as bilingual pairs.

Call events normalize wire `cueType` and `guardType`; one call socket at
`/ws/call/{sessionId}` handles both captions and audio. AudioWorklet capture
streams 16 kHz mono little-endian signed PCM16 in 100 ms / 3,200-byte frames,
preceded by a channel JSON message. The optional second microphone sends the
customer channel. MP3 upload uses multipart field `file`. Security uses the
separate `/ws/admin` feed and batch uses `/api/batch/stream`.

No disclosure-toggle, arbitrary demo-step, or post-routing state-advance endpoint
was supplied: live disclosures are event-driven, live presenter buttons open
current server state instead of fabricating it, and post-routing advance remains
mock-only. Cohort preview creates a backend draft (the contract requires an ID)
and reuses that draft when saved unchanged. Real-server verification requires a
reachable backend URL; automated tests use controlled contract fixtures.

## Deploy to Vercel

1. Import the repo in Vercel (framework preset: "Other"; `vercel.json` sets install/build).
2. Build uses Nitro's `vercel` preset (`NITRO_PRESET=vercel`), output goes to `.vercel/output`.
3. Optional env var `VITE_API_BASE_URL` = your backend origin (leave unset for the in-memory mock demo).
   The backend (`backend/`, FastAPI + WebSocket) cannot run on Vercel; host it elsewhere
   (Render/Railway/Fly) over HTTPS/WSS and set that URL, or paste it at runtime in the backend settings.

Local check: `NITRO_PRESET=vercel bun run build`.
