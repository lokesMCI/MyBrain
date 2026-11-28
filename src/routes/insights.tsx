import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BarChart3, Play, Check, ShieldCheck, TrendingUp, ArrowUpRight } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, isThemeVisible, type Theme } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { useI18n, type DictKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { PageHeader, Loading } from "@/components/trustloop/ui";
import { Badge, Meter, Sheet } from "@/components/trustloop/controls";
import { cn } from "@/lib/utils";
export const Route = createFileRoute("/insights")({
  head: () => ({
    meta: [
      { title: "Customer pain-point radar — TrustLoop" },
      {
        name: "description",
        content:
          "Privacy-filtered customer themes, unmet needs and product-owner routing from confirmed signals.",
      },
      { property: "og:title", content: "Pain-point radar — TrustLoop" },
      {
        property: "og:description",
        content: "Confirmed signals become actionable, privacy-filtered bank insights.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Insights,
});
function Spark({ values }: { values: number[] }) {
  return (
    <svg width="88" height="28" viewBox="0 0 88 28" className="text-accent" aria-hidden>
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        points={values.map((v, i) => `${i * 17},${26 - (v / Math.max(...values)) * 22}`).join(" ")}
      />
    </svg>
  );
}
function Insights() {
  const { t, tr } = useI18n();
  const stats = useApi(["insights"], () => api.getInsights()).data;
  const d = useApi(["demo"], () => api.getDemoState("insights")).data;
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { if (api.mode === "MOCK" && d?.presenterStep === 8) setSelected("th2"); }, [d?.presenterStep]);
  const detail = useApi(["theme", selected], () => selected ? api.getTheme(selected) : Promise.resolve(null)).data;
  const products = useApi(["catalogue"], () => api.getCatalogue()).data;
  const theme = detail ?? d?.themes.find((x) => x.id === selected);
  if (!stats || !d) return <Loading />;
  const stages: DictKey[] = ["batch0", "batch1", "batch2", "batch3", "batch4", "batch5", "batch6"];
  return (
    <div>
      <PageHeader
        title={t("radar")}
        sub={api.mode === "MOCK" ? t("demoMetrics") : t("insightsTitle")}
        action={
          <Button disabled={d.batchRunning} onClick={() => void api.runBatch()}>
            <Play className="size-4" />
            {t("batchNow")}
          </Button>
        }
      />
      <div className="mb-7 grid grid-cols-2 gap-5 lg:grid-cols-4">
        {stats.kpis.map((k) => (
          <div key={k.label.en} className="border-l-2 border-accent pl-4">
            <p className="text-xs text-muted-foreground">{tr(k.label)}</p>
            <p className="my-2 text-3xl font-semibold text-primary">{k.value}</p>
            <span className="text-xs text-cue-opportunity">{k.delta}</span>
          </div>
        ))}
      </div>
      {d.batchStep >= 0 && (
        <section className="mb-7 border-y py-4">
          <div className="flex flex-wrap gap-3">
            {stages.map((key, i) => (
              <div
                key={key}
                className={cn(
                  "flex items-center gap-2 text-xs",
                  i <= d.batchStep ? "text-accent" : "text-muted-foreground",
                )}
              >
                <span className="grid size-5 place-items-center rounded-full border">
                  {i < d.batchStep || (!d.batchRunning && i === 6) ? (
                    <Check className="size-3" />
                  ) : (
                    i + 1
                  )}
                </span>
                {t(key)}
              </div>
            ))}
          </div>
          {!d.batchRunning && <Badge tone="green">{t("batchDone")}</Badge>}
        </section>
      )}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_290px]">
        <section className="min-w-0">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-primary">{t("themes")}</h2>
            <Badge tone="blue">
              <ShieldCheck className="size-3" />
              {t("privacyThreshold")}
            </Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-y text-xs text-muted-foreground">
                <tr>
                  <th className="py-3">{t("themes")} / BOT</th>
                  <th className="px-3">{t("customers")}</th>
                  <th>{t("rms")}</th>
                  <th className="px-3">{t("trend")}</th>
                </tr>
              </thead>
              <tbody>
                {d.themes.map((x) => {
                  const visible = isThemeVisible(x);
                  return (
                    <tr key={x.id} className={cn("border-b", !visible && "text-muted-foreground")}>
                      <td className="py-4">
                        {visible ? (
                          <Button
                            variant="link"
                            className="h-auto p-0 text-left whitespace-normal"
                            onClick={() => setSelected(x.id)}
                          >
                            {tr(x.label)}
                            <ArrowUpRight className="size-3 shrink-0" />
                          </Button>
                        ) : (
                          <p className="max-w-64 text-xs">{t("hiddenThreshold")}</p>
                        )}
                        {visible && <div className="mt-1 flex flex-wrap gap-1">
                          <Badge>{x.category}</Badge>
                          {x.change >= 200 && (
                            <Badge tone="red">
                              <span aria-hidden className="trust-spike-dot size-1.5 shrink-0 rounded-full bg-cue-scam" />
                              ↑{x.change}% · {t("spike")}
                            </Badge>
                          )}
                          {x.drivenByFew && <Badge tone="amber">{t("drivenFew")}</Badge>}
                        </div>}
                      </td>
                      <td className="px-3 font-semibold">{visible ? x.customers : "—"}</td>
                      <td>{visible ? x.rms : "—"}</td>
                      <td className="px-3">
                        {visible ? <Spark values={x.trend} /> : <span>—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <section className="mt-7">
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <BarChart3 className="size-4 text-accent" />
              {t("trend")}
            </h2>
            <div className="h-56">
              <ResponsiveContainer>
                <AreaChart data={stats.trend}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="week" fontSize={11} stroke="var(--muted-foreground)" />
                  <YAxis fontSize={11} stroke="var(--muted-foreground)" />
                  <Tooltip />
                  <Area
                    dataKey="raised"
                    name={t("raised")}
                    stroke="var(--primary)"
                    fill="var(--primary)"
                    fillOpacity={0.06}
                  />
                  <Area
                    dataKey="resolved"
                    name={t("resolved")}
                    stroke="var(--accent)"
                    fill="var(--accent)"
                    fillOpacity={0.12}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
        </section>
        {api.mode === "MOCK" && <aside className="space-y-7">
          <section className="border-l-2 border-cue-tone pl-4">
            <h2 className="mb-4 font-semibold">{t("treatmentControl")}</h2>
            <p className="mb-2 text-xs">
              {t("treatment")} <strong className="float-right">32%</strong>
            </p>
            <Meter value={32} />
            <p className="mb-2 mt-4 text-xs">
              {t("control")} <strong className="float-right">18%</strong>
            </p>
            <Meter value={18} tone="primary" />
          </section>
          <section className="border-t pt-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <TrendingUp className="size-4 text-cue-compliance" />
              {t("unmetNeeds")}
            </h2>
            {[
              { text: t("tuitionUnmet"), revenue: "฿2.4M", id: "th2" },
              { text: t("invoiceUnmet"), revenue: "฿1.8M", id: "th3" },
            ].map((x) => (
              <div key={x.id} className="mb-4 rounded-xl border p-4">
                <p className="text-sm font-medium">{x.text}</p>
                <p className="my-3 text-xs text-muted-foreground">
                  {t("revenueStake")}: <strong className="text-primary">{x.revenue}</strong>
                </p>
                <Badge tone="amber">{t("churnRisk")}</Badge>
                <Button
                  variant="link"
                  className="mt-1 px-0 text-xs"
                  onClick={() => setSelected(x.id)}
                >
                  {t("themes")}
                  <ArrowUpRight className="size-3" />
                </Button>
              </div>
            ))}
          </section>
        </aside>}
      </div>
      <Sheet
        title={theme ? tr(theme.label) : t("themes")}
        open={!!theme}
        onClose={() => setSelected(null)}
      >
        {theme && (
          <>
            <Badge tone="blue">{theme.status}</Badge>
            <p className="text-sm">
              {theme.customers} {t("customers")} · {theme.rms} {t("rms")} · ↑{theme.change}%
            </p>
            <h3 className="font-semibold">{t("deidentified")}</h3>
            {theme.quotes.map((q) => (
              <blockquote key={q.en} className="border-l-2 border-accent pl-3 text-sm italic">
                “{tr(q)}”
              </blockquote>
            ))}
            <p className="text-sm">
              {t("linkedProduct")}:{" "}
              <strong>
                {products?.find((x) => x.id === theme.productId)?.name
                  ? tr(products.find((x) => x.id === theme.productId)?.name ?? { th: "", en: "" })
                  : theme.productId}
              </strong>
            </p>
            <p className="text-sm">
              {t("owner")}: {tr(theme.owner)}
            </p>
            <div className="flex flex-wrap gap-2 text-xs">
              {(["Draft", "Approved", "Routed", "Fixed", "Measured"] as Theme["status"][]).map(
                (x) => (
                  <Badge key={x} tone={theme.status === x ? "green" : "neutral"}>
                    {x}
                  </Badge>
                ),
              )}
            </div>
            <Button onClick={() => void api.routeTheme(theme.id, "product")}>
              {t("routeProduct")}
            </Button>
            <Button variant="outline" onClick={() => void api.routeTheme(theme.id, "rm")}>
              {t("routeRm")}
            </Button>
            {api.mode === "MOCK" && (theme.status === "Routed" || theme.status === "Fixed") ? (
              <Button variant="secondary" onClick={() => void api.advanceTheme(theme.id)}>
                {t("advanceStatus")}
              </Button>
            ) : null}
            <h3 className="mt-3 font-semibold">{t("result")}</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-muted-foreground">{t("before")}</p>
                <p className="text-2xl font-semibold">{theme.before}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("after")}</p>
                <p className="text-2xl font-semibold text-accent">
                  {theme.status === "Fixed" || theme.status === "Measured" ? theme.after : "—"}
                </p>
              </div>
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}
