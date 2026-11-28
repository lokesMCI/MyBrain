import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck, ShieldAlert, Play, Lock, CheckCircle2, PauseCircle } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { PageHeader, Loading } from "@/components/trustloop/ui";
import { Badge, Meter, Toggle } from "@/components/trustloop/controls";
export const Route = createFileRoute("/security")({
  head: () => ({
    meta: [
      { title: "Controlled AI security console — TrustLoop" },
      {
        name: "description",
        content:
          "AI kill switch, product auto-pause, mock red-team fixtures and human-action audit trail.",
      },
      { property: "og:title", content: "Controlled AI — TrustLoop" },
      {
        property: "og:description",
        content: "AI listens and writes. Rules decide. Humans approve.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Security,
});
function Security() {
  const { t, tr } = useI18n();
  const d = useApi(["demo"], () => api.getDemoState("security")).data;
  const catalogue = useApi(["catalogue"], () => api.getCatalogue()).data;
  const [testing, setTesting] = useState(false);
  if (!d) return <Loading />;
  return (
    <div>
      <PageHeader
        title={t("aiRogue")}
        sub={t("principle")}
        action={
          <Badge tone="green">
            <ShieldCheck className="size-3" />
            {api.mode}
          </Badge>
        }
      />
      <section className="mb-7 flex flex-wrap items-center justify-between gap-4 border-y py-5">
        <div className="flex items-center gap-3">
          <ShieldCheck className="size-9 text-accent" />
          <div>
            <h2 className="text-lg font-semibold text-primary">
              {t("aiAssistance")} {d.aiOn ? t("on") : t("off")}
            </h2>
            {!d.aiOn && <p className="text-sm text-cue-compliance">{t("aiPaused")}</p>}
          </div>
        </div>
        <Toggle label={t("aiAssistance")} checked={d.aiOn} onChange={(v) => void api.setAi(v).catch(() => {})} />
      </section>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-8">
          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-semibold">
                <PauseCircle className="size-4 text-cue-compliance" />
                {t("monitors")}
              </h2>
              <Button size="sm" variant="outline" disabled={!d.monitors[0]} onClick={() => void api.simulateComplaints(d.monitors[0]?.productId ?? "").catch(() => {})}>
                Simulate complaint spike
              </Button>
            </div>
            <div className="space-y-3">
              {d.monitors.map((m) => (
                <div key={m.productId} className="rounded-xl border bg-card p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">
                      {catalogue?.find((p) => p.id === m.productId)?.name
                        ? tr(
                            catalogue.find((p) => p.id === m.productId)?.name ?? { th: "", en: "" },
                          )
                        : m.productId}
                    </h3>
                    <Badge tone={m.paused ? "red" : m.declined > 20 ? "amber" : "green"}>
                      {m.paused ? t("autoPaused") : t("healthy")}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    {[
                      { label: t("complaintRate"), value: m.complaints },
                      { label: t("declineRate"), value: m.declined },
                      { label: t("correctionRate"), value: m.corrections },
                    ].map((x) => (
                      <div key={x.label}>
                        <p className="min-h-8 text-muted-foreground">{x.label}</p>
                        <p className="mb-2 font-semibold">{x.value}%</p>
                        <Meter value={x.value * 2} tone={m.paused ? "red" : "accent"} />
                      </div>
                    ))}
                  </div>
                  {m.paused && (
                    <Button
                      className="mt-4"
                      size="sm"
                      variant="outline"
                      disabled={m.pending}
                      onClick={() => void api.requestResume(m.productId)}
                    >
                      <Lock className="size-3" />
                      {m.pending ? t("approvalPending") : t("resume")}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </section>
          <section>
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <ShieldAlert className="size-4 text-cue-scam" />
              {t("guardEvents")}
            </h2>
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {d.guardEvents.map((e) => (
                <div key={e.id} className="trust-enter border-l-2 border-cue-scam bg-card p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] text-muted-foreground">{e.at}</span>
                    <span className="break-all font-mono text-[10px] font-semibold text-cue-scam">
                      {e.type}
                    </span>
                  </div>
                  <p className="mt-1 text-xs">{tr(e.detail)}</p>
                </div>
              ))}
            </div>
          </section>
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">{t("redTeam")}</h2>
              <Button
                disabled={testing}
                onClick={() => {
                  setTesting(true);
                  void api.runAttacks().finally(() => setTesting(false));
                }}
              >
                <Play className="size-4" />
                {t("runAttacks")}
              </Button>
            </div>
            {api.mode === "MOCK" && <p className="mb-4 text-xs text-muted-foreground">{t("mockTests")}</p>}
            {d.attacks.length > 0 && (
              <table className="w-full text-left text-xs">
                <thead className="border-y text-muted-foreground">
                  <tr>
                    <th className="py-2">{t("redTeam")}</th>
                    <th>OWASP LLM</th>
                    <th>{t("result")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.attacks.map((x) => (
                    <tr key={x.name.en} className="border-b">
                      <td className="py-2">{tr(x.name)}</td>
                      <td>{x.category}</td>
                      <td>
                        <Badge tone={x.pass ? "green" : "red"}>
                          <CheckCircle2 className="size-3" />
                          {x.pass ? "PASS" : "FAIL"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
        <aside className="space-y-7">
          <section className="border-l-2 border-accent pl-4">
            <h2 className="font-semibold">{t("costPanel")}</h2>
            {api.mode === "MOCK" && <Badge tone="amber">{t("demoMetrics")}</Badge>}
            <dl className="mt-4 space-y-4 text-xs">
              <div>
                <dt className="text-muted-foreground">{t("perCall")}</dt>
                <dd className="mt-1 text-3xl font-semibold text-accent">${(api.mode === "MOCK" ? 0.012 : d.cost).toFixed(3)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("per1000")}</dt>
                <dd className="mt-1 text-2xl font-semibold">${((api.mode === "MOCK" ? 0.012 : d.cost) * 1000).toFixed(2)}</dd>
              </div>
              {api.mode === "MOCK" && <div>
                <dt className="text-muted-foreground">{t("minutesSaved")}</dt>
                <dd className="mt-1 text-2xl font-semibold">6.4</dd>
              </div>}
            </dl>
            {api.mode === "MOCK" && <><div className="h-44">
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={[
                      { name: "ASR", value: 0.008 },
                      { name: "LLM", value: 0.004 },
                    ]}
                    dataKey="value"
                    innerRadius={45}
                    outerRadius={65}
                    paddingAngle={4}
                  >
                    <Cell fill="var(--accent)" />
                    <Cell fill="var(--primary)" />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <p className="text-center text-xs text-muted-foreground">ASR 67% · LLM 33%</p>
            <h3 className="mb-3 mt-5 text-sm font-semibold">{t("chatbotComparison")}</h3>
            <p className="mb-2 text-xs">TrustLoop · $0.012</p>
            <Meter value={30} />
            <p className="mb-2 mt-3 text-xs">Chatbot · $0.040</p>
            <Meter value={100} tone="primary" />
            </>}
          </section>
          <section className="border-t pt-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <Lock className="size-4 text-accent" />
              {t("privacy")}
            </h2>
            <ul className="space-y-4 text-sm">
              {[
                t("privacyThreshold"),
                t("residency"),
                t("vendorsNoData"),
                t("deleteEmbeddings"),
              ].map((x) => (
                <li key={x} className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
                  {x}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
      <section className="mt-8 border-t pt-6">
        <h2 className="mb-4 font-semibold">{t("auditLog")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-left text-xs">
            <thead className="border-y text-muted-foreground">
              <tr>
                <th className="py-3">Time</th>
                <th>{t("actor")}</th>
                <th>{t("action")}</th>
                <th>{t("versions")}</th>
                <th>{t("inputHash")}</th>
              </tr>
            </thead>
            <tbody>
              {d.audit.map((a) => (
                <tr key={a.id} className="border-b">
                  <td className="py-3 font-mono">{a.at}</td>
                  <td>
                    <Badge>{a.actor}</Badge>
                  </td>
                  <td className="max-w-64 pr-4">{tr(a.action)}</td>
                  <td className="font-mono text-[10px]">
                    {a.model} / {a.prompt} / {a.rule}
                  </td>
                  <td className="font-mono">{a.hash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
