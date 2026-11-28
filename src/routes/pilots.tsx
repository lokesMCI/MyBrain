import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, FlaskConical, ArrowRight, Lightbulb, CheckCircle2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { PilotInput } from "@/lib/demo-types";
import { useApi } from "@/lib/use-api";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Loading } from "@/components/trustloop/ui";
import { Badge, Field, Meter, Sheet, Toggle, selectClass } from "@/components/trustloop/controls";
export const Route = createFileRoute("/pilots")({
  head: () => ({
    meta: [
      { title: "Customer-led pilot lab — TrustLoop" },
      {
        name: "description",
        content:
          "Create safe staff-first pilots, preview eligible cohorts and review customer opt-in and feedback.",
      },
      { property: "og:title", content: "Pilot lab — TrustLoop" },
      {
        property: "og:description",
        content: "Small, consent-led experiments shaped by confirmed customer needs.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pilots,
});
function Pilots() {
  const { t, tr } = useI18n();
  const pilots = useApi(["pilots"], () => api.listPilots()).data;
  const d = useApi(["demo"], () => api.getDemoState("insights")).data;
  const [create, setCreate] = useState(false);
  const [results, setResults] = useState<string | null>(null);
  const resultData = useApi(["pilot-results", results], () => results ? api.getPilotResults(results) : Promise.resolve(null)).data;
  const [input, setInput] = useState<PilotInput>({
    name: "",
    themeId: "th2",
    risk: "Low",
    stage: "Staff first",
    credit: false,
    excludeVulnerable: true,
    capacity: 100,
    endDate: "2027-01-31",
    facts: "",
  });
  const [count, setCount] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const selected = pilots?.find((x) => x.id === results);
  const update = <K extends keyof PilotInput>(key: K, value: PilotInput[K]) => {
    setInput((x) => ({ ...x, [key]: value }));
    setCount(null);
  };
  const save = async () => {
    setPending(true);
    try {
      await api.createPilot(input);
      setCreate(false);
      toast.success(t("saveDraft"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("invalidForm"));
    } finally {
      setPending(false);
    }
  };
  return (
    <div>
      <PageHeader
        title={t("pilotsTitle")}
        sub={api.mode === "MOCK" ? t("demoMetrics") : t("pilotsSub")}
        action={
          <Button onClick={() => setCreate(true)}>
            <Plus className="size-4" />
            {t("createPilot")}
          </Button>
        }
      />
      <div className="mb-6 flex flex-wrap gap-2">
        {[t("draft"), t("staffOnly"), t("live"), t("ended")].map((s, i) => (
          <span key={s} className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge>{s}</Badge>
            {i < 3 && <ArrowRight className="size-3" />}
          </span>
        ))}
      </div>
      {!pilots ? (
        <Loading />
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {pilots.map((p) => (
            <article
              key={p.id}
              className="flex flex-col rounded-2xl border bg-card p-6 shadow-card"
            >
              <div className="flex items-center justify-between">
                <FlaskConical className="size-7 text-accent" />
                <Badge
                  tone={p.stage === "Live" ? "green" : p.stage === "Ended" ? "neutral" : "amber"}
                >
                  {p.recommended && p.stage === "Draft" ? "Recommended" : p.stage === "Live"
                    ? t("live")
                    : p.stage === "Draft"
                      ? t("draft")
                      : p.stage === "Staff only"
                        ? t("staffOnly")
                        : t("ended")}
                </Badge>
              </div>
              <h2 className="mb-2 mt-5 text-lg font-semibold text-primary">{tr(p.name)}</h2>
              <p className="mb-4 text-sm text-muted-foreground">{tr(p.description)}</p>
              {p.evidence && (
                <p className="mb-4 flex gap-2 rounded-xl bg-accent/10 p-3 text-xs text-primary">
                  <Lightbulb className="size-4 shrink-0 text-accent" />
                  <span><strong>Why recommended: </strong>{p.evidence}</span>
                </p>
              )}
              {!!p.features?.length && (
                <ul className="mb-4 space-y-1.5">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-cue-opportunity" />
                      {f}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mb-4 flex flex-1 items-start gap-2 border-l-2 border-cue-compliance pl-3 text-xs text-muted-foreground">
                <ShieldCheck className="mt-px size-3.5 shrink-0" />
                {tr(p.facts)}
              </p>
              <div className="mb-4 flex justify-between text-xs text-muted-foreground">
                <span>Risk: {p.risk}</span>
                <span>
                  {t("endDate")}: {p.endDate}
                </span>
              </div>
              {p.stage !== "Live" && p.stage !== "Ended" && (
                <Button className="mt-2" onClick={() => void api.launchPilot(p.id)}>
                  {t("launch")} · {p.stage === "Draft" ? t("staffOnly") : t("invitedCohort")}
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
      <Sheet title={t("createPilot")} open={create} onClose={() => setCreate(false)}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label={t("featureName")}>
            <Input required value={input.name} onChange={(e) => update("name", e.target.value)} />
          </Field>
          <Field label={t("linkedTheme")}>
            <select
              value={input.themeId}
              onChange={(e) => update("themeId", e.target.value)}
              className={selectClass}
            >
              {d?.themes
                .filter((x) => x.customers >= 10 && x.rms >= 3)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {tr(x.label)}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={t("riskLevel")}>
            <select
              value={input.risk}
              onChange={(e) => update("risk", e.target.value as PilotInput["risk"])}
              className={selectClass}
            >
              <option value="Low">{t("low")}</option>
              <option value="Medium">{t("medium")}</option>
              <option value="High" disabled>
                {t("highDisabled")}
              </option>
            </select>
          </Field>
          <Field label={t("stage")}>
            <select
              value={input.stage}
              onChange={(e) => update("stage", e.target.value as PilotInput["stage"])}
              className={selectClass}
            >
              <option value="Staff first">{t("staffFirst")}</option>
              <option value="Invited cohort">{t("invitedCohort")}</option>
            </select>
          </Field>
          <div className="border-y py-3">
            <p className="mb-2 text-sm font-semibold">{t("cohortRules")}</p>
            <p className="text-xs text-muted-foreground">{t("cohortText")}</p>
            <Toggle
              label={t("creditPilot")}
              checked={input.credit}
              onChange={(v) => {
                setInput((x) => ({
                  ...x,
                  credit: v,
                  excludeVulnerable: v ? true : x.excludeVulnerable,
                }));
                setCount(null);
              }}
            />
            <Toggle
              label={t("excludeVulnerable")}
              checked={input.excludeVulnerable}
              disabled={input.credit}
              onChange={(v) => update("excludeVulnerable", v)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("maxParticipants")}>
              <Input
                required
                type="number"
                min="1"
                value={input.capacity}
                onChange={(e) => update("capacity", Number(e.target.value))}
              />
            </Field>
            <Field label={t("endDate")}>
              <Input
                required
                type="date"
                min="2026-11-29"
                value={input.endDate}
                onChange={(e) => update("endDate", e.target.value)}
              />
            </Field>
          </div>
          <Field label={t("keyFacts")}>
            <Textarea
              required
              value={input.facts}
              onChange={(e) => update("facts", e.target.value)}
            />
          </Field>
          <Button
            type="button"
            variant="outline"
            onClick={() => void api.previewCohort(input).then(setCount)}
          >
            {t("previewEligible")}
          </Button>
          {count !== null && (
            <Badge tone="blue">
              {api.mode} · {count} {t("eligibleCount")}
            </Badge>
          )}
          <Button
            type="submit"
            className="w-full"
            disabled={pending || !input.name.trim() || !input.facts.trim()}
          >
            {t("saveDraft")}
          </Button>
        </form>
      </Sheet>
      <Sheet
        title={selected ? tr(selected.name) + " · " + t("result") : t("result")}
        open={!!selected}
        onClose={() => setResults(null)}
      >
        {selected && (
          <>
            <Badge tone="amber">{api.mode === "MOCK" ? t("demoMetrics") : t("result")}</Badge>
            <div className="grid grid-cols-2 gap-5">
              {[
                { label: t("optInRate"), value: resultData ? `${resultData.optInRate}%` : "—" },
                { label: t("usage"), value: resultData ? `${resultData.usage}%` : "—" },
                { label: "👍 / 👎", value: resultData ? `${resultData.positive} / ${resultData.negative}` : "—" },
                { label: t("themeEffect"), value: resultData ? `${resultData.themeChange}%` : "—" },
              ].map((x) => (
                <div key={x.label} className="border-l-2 border-accent pl-3">
                  <p className="text-xs text-muted-foreground">{x.label}</p>
                  <p className="mt-1 text-2xl font-semibold text-primary">{x.value}</p>
                </div>
              ))}
            </div>
            <h3 className="font-semibold">{t("topComments")}</h3>
            {resultData?.comments.map((comment, index) => <blockquote key={index} className="border-l-2 border-accent pl-3 text-sm">{tr(comment)}</blockquote>)}
            {d?.feedback
              .filter((x) => x.pilotId === selected.id)
              .map((x, i) => (
                <p key={i} className="text-sm">
                  {x.positive ? "👍" : "👎"} {x.comment}
                </p>
              ))}
            <p className="text-xs text-muted-foreground">{tr(selected.facts)}</p>
          </>
        )}
      </Sheet>
    </div>
  );
}
