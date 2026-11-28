import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil, Check, Send, Ban, Clock } from "lucide-react";
import { toast } from "sonner";
import { api, DEMO_MEETING_ID, DEMO_CUSTOMER_ID, type SummaryItem } from "@/lib/api";
import { REVIEWED_SECTIONS } from "@/lib/live-api";
import { useApi } from "@/lib/use-api";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, CheckRow } from "@/components/trustloop/controls";
import { PageHeader, Loading, RmTabs } from "@/components/trustloop/ui";
import { cn } from "@/lib/utils";
export const Route = createFileRoute("/rm/summary")({
  head: () => ({
    meta: [
      { title: "Review Malee’s summary — TrustLoop" },
      {
        name: "description",
        content:
          "Review grounded summary sections and guardrail removals before delivering to Malee’s inbox.",
      },
      { property: "og:title", content: "Summary review — TrustLoop" },
      {
        property: "og:description",
        content: "Human approval, source captions and customer-confirmed actions.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SummaryPage,
});
function Line({
  it,
  editable,
  onSource,
}: {
  it: SummaryItem;
  editable: boolean;
  onSource: (at: number) => void;
}) {
  const { t, tr } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  return (
    <li className="border-b py-3" onMouseEnter={() => onSource(it.at ?? 0)}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {editing ? (
            <Input
              aria-label={t("edit")}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          ) : (
            <p className="text-sm">{tr(it.text)}</p>
          )}
          {it.owner && (
            <p className="mt-1 text-xs text-muted-foreground">
              {tr(it.owner)} · {it.deadline}
            </p>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="mt-1 h-6 px-1 text-[10px] text-muted-foreground"
            onClick={() => onSource(it.at ?? 0)}
          >
            <Clock className="size-3" />
            00:{String(it.at ?? 0).padStart(2, "0")}
          </Button>
        </div>
        {editable && (
          <Button
            variant="ghost"
            size="icon"
            title={editing ? t("save") : t("edit")}
            disabled={editing && !value.trim()}
            onClick={() => {
              if (editing) {
                void api.updateSummaryItem(DEMO_MEETING_ID, it.id, value);
                setEditing(false);
              } else {
                setValue(tr(it.text));
                setEditing(true);
              }
            }}
          >
            {editing ? <Check className="size-4" /> : <Pencil className="size-4" />}
          </Button>
        )}
      </div>
    </li>
  );
}
function EditableDetail({
  text,
  onSave,
  editable,
}: {
  text: string;
  onSave: (value: string) => Promise<void>;
  editable: boolean;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  return (
    <div className="flex items-start gap-2 py-2">
      <div className="min-w-0 flex-1">
        {editing ? (
          <Input aria-label={t("edit")} value={value} onChange={(e) => setValue(e.target.value)} />
        ) : (
          <p className="text-sm">{text}</p>
        )}
      </div>
      {editable && (
        <Button
          variant="ghost"
          size="icon"
          title={editing ? t("save") : t("edit")}
          disabled={editing && !value.trim()}
          onClick={() => {
            if (editing) {
              void onSave(value);
              setEditing(false);
            } else {
              setValue(text);
              setEditing(true);
            }
          }}
        >
          {editing ? <Check className="size-4" /> : <Pencil className="size-4" />}
        </Button>
      )}
    </div>
  );
}
function SummaryPage() {
  const { t, tr } = useI18n();
  const s = useApi(["summary", DEMO_MEETING_ID], () => api.getSummary(DEMO_MEETING_ID)).data;
  const d = useApi(["demo"], () => api.getDemoState()).data;
  const call = useApi(["call", DEMO_MEETING_ID], () => api.getCallState(DEMO_MEETING_ID)).data;
  const recs = useApi(["recs", DEMO_CUSTOMER_ID], () =>
    api.getRecommendations(DEMO_CUSTOMER_ID),
  ).data;
  const [source, setSource] = useState(0);
  const [pending, setPending] = useState(false);
  const draft = s?.status === "draft";
  const approve = async () => {
    setPending(true);
    try {
      await api.approveSummary(DEMO_MEETING_ID);
      toast.success(t("delivered"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("invalidForm"));
    } finally {
      setPending(false);
    }
  };
  return (
    <div>
      <PageHeader
        title={t("summaryReview")}
        sub={t("meetingNok")}
        action={
          draft ? (
            <Button
              disabled={pending || !REVIEWED_SECTIONS.every(section => d?.reviews.includes(section))}
              className="bg-accent text-accent-foreground hover:bg-accent/90"
              onClick={() => void approve()}
            >
              <Send className="size-4" />
              {t("approve")}
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link to="/customer" search={{ view: "confirm" }}>
                {t("navCustomer")}
              </Link>
            </Button>
          )
        }
      />
      <RmTabs />
      {!s || !d ? (
        <Loading />
      ) : (
        <>
          <Badge tone={draft ? "amber" : "green"}>
            {draft
              ? t("stDraft")
              : s.status === "rm_approved"
                ? t("stApproved")
                : s.status === "customer_confirmed"
                  ? t("stConfirmed")
                  : t("stDisputed")}
          </Badge>
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-7">
              {[
                { id: "driver", label: t("driver"), items: s.driver ?? [] },
                { id: "discussed", label: t("discussed"), items: s.discussed },
                { id: "plan", label: t("yourPlan"), items: s.actions },
              ].map((g) => (
                <section key={g.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold text-primary">{g.label}</h2>
                    {draft && (
                      <CheckRow
                        checked={d.reviews.includes(g.id)}
                        onChange={(v) => void api.reviewSection(g.id, v)}
                        label={t("reviewedSection")}
                      />
                    )}
                  </div>
                  <ul>
                    {g.items
                      .filter((x) => !x.blocked)
                      .map((it) => (
                        <Line key={it.id} it={it} editable={draft} onSource={setSource} />
                      ))}
                  </ul>
                </section>
              ))}
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{t("signals")}</h2>
                  {draft && (
                    <CheckRow
                      checked={d.reviews.includes("signals")}
                      onChange={(v) => void api.reviewSection("signals", v)}
                      label={t("reviewedSection")}
                    />
                  )}
                </div>
                {d.signals.map((x) => (
                  <div key={x.id} className="border-b py-2">
                    <EditableDetail
                      text={tr(x.text)}
                      editable={draft}
                      onSave={(value) => api.editSignal(x.id, value)}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1 text-[10px] text-muted-foreground"
                      onClick={() => setSource(x.at)}
                    >
                      <Clock className="size-3" />
                      00:{x.at}
                    </Button>
                  </div>
                ))}
              </section>
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{t("products")}</h2>
                  {draft && (
                    <CheckRow
                      checked={d.reviews.includes("products")}
                      onChange={(v) => void api.reviewSection("products", v)}
                      label={t("reviewedSection")}
                    />
                  )}
                </div>
                {recs
                  ?.filter((x) => d.consent.marketing)
                  .map((x) => (
                    <div key={x.id} className="border-b py-3 text-sm">
                      <p className="font-medium">{tr(x.product)}</p>
                      <EditableDetail
                        text={tr(x.reason)}
                        editable={draft}
                        onSave={(value) => api.editRecommendation(x.id, value)}
                      />
                      <p className="mt-1 text-xs text-muted-foreground">{tr(x.rule)}</p>
                    </div>
                  ))}
              </section>
            </div>
            <aside className="space-y-6">
              <section className="border-l-2 border-cue-scam pl-4">
                <h2 className="flex items-center gap-2 font-semibold text-cue-scam">
                  <Ban className="size-4" />
                  {t("removedGuardrails")}
                </h2>
                <p className="mt-2 text-xs text-muted-foreground">{t("blockedNote")}</p>
                {s.discussed
                  .concat(s.actions)
                  .filter((x) => x.blocked)
                  .map((x) => (
                    <div key={x.id} className="trust-enter mt-4 text-xs">
                      <p className="trust-strike">{tr(x.text)}</p>
                      <p className="mt-1 text-muted-foreground">
                        {x.blockReason ? tr(x.blockReason) : ""}
                      </p>
                    </div>
                  ))}
              </section>
              <section className="border-l-2 border-cue-compliance bg-cue-compliance/10 p-4">
                <h2 className="text-sm font-semibold text-cue-compliance">{t("mandatoryAdded")}</h2>
                <p className="mt-2 text-xs">{t("mandatorySafeAccount")}</p>
              </section>
              <section>
                <h2 className="mb-3 font-semibold text-primary">{t("sourceTranscript")}</h2>
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {call?.captions.map((c) => (
                    <p
                      key={c.id}
                      className={cn(
                        "rounded-lg border p-2 text-xs",
                        Math.abs(c.at - source) < 3
                          ? "border-accent bg-accent-soft"
                          : "text-muted-foreground",
                      )}
                    >
                      <span className="font-mono">
                        00:{String(c.at).padStart(2, "0")} · {c.speaker.toUpperCase()}
                      </span>
                      <br />
                      {tr(c.text)}
                    </p>
                  ))}
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
