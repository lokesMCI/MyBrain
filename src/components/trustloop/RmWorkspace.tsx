import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Users, CheckSquare } from "lucide-react";
import { api, type Customer } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/use-api";
import { Button } from "@/components/ui/button";
import { Loading, PageHeader, RmTabs } from "@/components/trustloop/ui";
import { Badge, CheckRow, Sheet } from "@/components/trustloop/controls";
import { PreCallBrief } from "./PreCallBrief";
export function RmHome() {
  const { t, tr } = useI18n();
  const customers = useApi(["customers"], () => api.listCustomers()).data;
  const tasks = useApi(["tasks"], () => api.getTasks()).data;
  const [selected, setSelected] = useState<Customer | null>(null);
  return (
    <div>
      <PageHeader
        title={t("queueTitle")}
        sub={t("nokTeam")}
        action={
          <Badge tone="green">
            <Users className="size-3" />
            {t("queueCounter")}
          </Badge>
        }
      />
      <RmTabs />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          {tasks && tasks.length > 0 && (
            <section className="mb-6 border-b pb-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold text-primary">
                <CheckSquare className="size-4 text-accent" />
                {t("todayAgenda")}
              </h2>
              {tasks.map((x) => (
                <CheckRow
                  key={x.id}
                  checked={x.done}
                  onChange={() => void api.toggleTask(x.id)}
                  label={
                    <span>
                      {tr(x.text)}{" "}
                      <span className="text-xs text-muted-foreground">· {tr(x.due)}</span>
                    </span>
                  }
                />
              ))}
            </section>
          )}
          <div className="mb-3 grid grid-cols-[minmax(0,1fr)_90px] border-b pb-3 text-xs font-semibold uppercase text-muted-foreground">
            <span>
              {t("customers")} / {t("reason")}
            </span>
            <span>{t("priority")}</span>
          </div>
          {!customers ? (
            <Loading />
          ) : (
            customers.map((c, i) => (
              <div
                key={c.id}
                className="grid grid-cols-[minmax(0,1fr)_90px] items-center gap-3 border-b py-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-xs font-semibold text-primary">
                    {c.initials}
                  </span>
                  <div className="min-w-0">
                    {i === 0 ? (
                      <Button
                        asChild
                        variant="link"
                        className="h-auto justify-start p-0 text-left text-base"
                      >
                        <Link to="/rm/brief">
                          {tr(c.name)}
                          <ArrowUpRight className="size-4" />
                        </Link>
                      </Button>
                    ) : (
                      <Button
                        variant="link"
                        className="h-auto justify-start p-0 text-left text-base"
                        onClick={() => setSelected(c)}
                      >
                        {tr(c.name)}
                      </Button>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {c.reason ? tr(c.reason) : ""}
                    </p>
                    {c.control && <Badge tone="blue">{t("controlGroup")}</Badge>}
                  </div>
                </div>
                <div>
                  <Badge
                    tone={
                      c.priority === "urgent" ? "red" : c.priority === "high" ? "amber" : "neutral"
                    }
                  >
                    {c.priority === "urgent"
                      ? t("urgent")
                      : c.priority === "high"
                        ? t("high")
                        : t("normal")}
                  </Badge>
                </div>
              </div>
            ))
          )}
        </div>
        <aside className="border-l pl-5">
          <PreCallBrief />
        </aside>
      </div>
      <Sheet
        title={selected ? tr(selected.name) : t("customers")}
        open={selected !== null}
        onClose={() => setSelected(null)}
      >
        <p>{selected?.reason ? tr(selected.reason) : ""}</p>
        {selected?.control ? (
          <Badge tone="blue">{t("noSuggestion")}</Badge>
        ) : (
          <p className="text-sm text-muted-foreground">{t("nokTeam")}</p>
        )}
        <Button variant="outline" onClick={() => setSelected(null)}>
          {t("close")}
        </Button>
      </Sheet>
    </div>
  );
}
