<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## TrustLoop rules
- All screens read/write data only through `src/lib/api.ts` (`api`): REST+WebSocket when a runtime URL (localStorage override) or `VITE_API_BASE_URL` is set, otherwise the in-memory mock (seed in `src/lib/mock-data.ts`). Why: one contract for mock and live demo.
- Queries run client-side via `useApi` and refresh on `api.onChange`; mock state lives in browser memory, so no SSR loaders for app data.
- UI labels come from the `src/lib/i18n.tsx` dictionary (TH/EN); content data carries `{ th, en }` pairs. Why: every view has a language toggle.
- Presenter steps call `api.demoGoto(step)` to force the right state before navigating. Why: the pitch must jump to any step.
- Cue colours use `cue-opportunity/scam/compliance/tone` tokens in styles.css; blocked items are red + line-through and never shown to customers.

- Expanded demo entities and event contracts are typed in `src/lib/demo-types.ts`; keep operational state inside the API adapter so all five views share one browser-memory simulation.
- The root content view renders the daily RM workspace, not a marketing page, so the demo opens on actionable customer priorities.

- Keep external backend transport in `src/lib/live-api.ts`, selected by the stable API facade after hydration; runtime changes dispose sockets/audio and isolate query caches. Why: runtime URLs must never mix live and mock data or leak browser APIs into SSR.
- Normalize wire events via `live-events.ts` and stream PCM via the streaming encoder and AudioWorklet capture module. Why: cueType/guardType differ from event names and audio must preserve sample timing across blocks.
- Keep presenter destinations and keyboard guards in `src/lib/presenter.ts`; mock `demoGoto` prepares prior milestones and the current stage's actions. Why: every pitch jump must remain reproducible without intercepting form controls or mutating a live backend's consent.
