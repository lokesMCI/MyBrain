import { api, DEMO_CUSTOMER_ID } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/use-api";
import { Loading, Panel } from "./ui";

export function CustomerCard() {
  const { t, tr } = useI18n();
  const c = useApi(["customer", DEMO_CUSTOMER_ID], () => api.getCustomer(DEMO_CUSTOMER_ID)).data;
  return (
    <Panel>
      {!c ? (
        <Loading />
      ) : (
        <div>
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary font-semibold text-primary-foreground">
              {c.initials}
            </span>
            <div className="min-w-0">
              <div className="font-semibold text-primary">{tr(c.name)}</div>
              <div className="text-xs text-muted-foreground">{tr(c.segment)}</div>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-secondary p-3">
              <dt className="text-xs text-muted-foreground">{t("savingsBalance")}</dt>
              <dd className="whitespace-nowrap text-[13px] font-semibold">{c.aum || "—"}</dd>
            </div>
            <div className="rounded-xl bg-secondary p-3">
              <dt className="text-xs text-muted-foreground">Since</dt>
              <dd className="font-semibold">{c.since}</dd>
            </div>
          </dl>
          <div className="mt-3 text-xs text-muted-foreground">{tr(c.riskProfile)}</div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {c.products.map((p) => (
              <span key={p.en} className="rounded-full border px-2 py-0.5 text-xs">
                {tr(p)}
              </span>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
