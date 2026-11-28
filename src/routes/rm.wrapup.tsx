import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { api, DEMO_MEETING_ID, type CueKind } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/use-api";
import { Button } from "@/components/ui/button";
import { CueTag, Loading, PageHeader, Panel, RmTabs, cueStyle } from "@/components/trustloop/ui";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/rm/wrapup")({
  head: () => ({
    meta: [
      { title: "Wrap-up — TrustLoop" },
      {
        name: "description",
        content: "Cues captured during the call, ready for the RM to act on.",
      },
      { property: "og:title", content: "Wrap-up — TrustLoop" },
      {
        property: "og:description",
        content: "Cues captured during the call, ready for the RM to act on.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Wrapup,
});

const kinds: CueKind[] = ["opportunity", "scam", "compliance", "tone", "confusion"];

function Wrapup() {
  const { t, tr } = useI18n();
  const d = useApi(["call", DEMO_MEETING_ID], () => api.getCallState(DEMO_MEETING_ID)).data;
  const state = useApi(["demo"], () => api.getDemoState()).data;
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const open = state?.asks.filter((x) => !x.done) ?? [];
  return (
    <div>
      <Dialog open={!dismissed && open.length > 0 && d?.meeting.status !== "ended"} onOpenChange={(v) => !v && setDismissed(true)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-cue-compliance">
              {open.length} {t("requestsNotAddressed")}: {open.map((x) => tr(x.text)).join(", ")}
            </DialogTitle>
            <DialogDescription>{t("wrapWarnings")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => void navigate({ to: "/rm/live" })}>
              {t("goBack")}
            </Button>
            <Button variant="destructive" onClick={() => setDismissed(true)}>
              {t("endAnyway")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PageHeader
        title={t("wrapupTitle")}
        sub={t("wrapupSub")}
        action={
          <Button asChild size="lg" className="rounded-xl">
            <Link to="/rm/summary">{t("goSummary")}</Link>
          </Button>
        }
      />
      <RmTabs />
      {!!state?.wrapWarnings?.length && <section className="mb-6 border-l-2 border-cue-compliance pl-4">
        <h2 className="font-semibold text-cue-compliance">{t("wrapWarnings")}</h2>
        <ul className="mt-2 space-y-1 text-sm">{state.wrapWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
      </section>}
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
            {kinds.map((k) => (
              <div
                key={k}
                className={cn("rounded-2xl border-l-4 bg-card p-5 shadow-card", cueStyle[k].border)}
              >
                <CueTag kind={k} />
                <div className={cn("mt-3 text-3xl font-semibold", cueStyle[k].text)}>
                  {d.cues.filter((c) => c.kind === k).length}
                </div>
              </div>
            ))}
          </div>
          <Panel title={t("cues")}>
            {d.cues.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("waitingCall")}</p>
            ) : (
              <ol className="space-y-3">
                {d.cues.map((c) => (
                  <li
                    key={c.id}
                    className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 rounded-xl border p-4"
                  >
                    <CueTag kind={c.kind} />
                    <div className="min-w-0">
                      <div className="font-medium text-primary">{tr(c.title)}</div>
                      <div className="text-sm text-muted-foreground">{tr(c.detail)}</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
