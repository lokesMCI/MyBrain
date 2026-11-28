import { api, DEMO_MEETING_ID } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { useI18n } from "@/lib/i18n";
import { CustomerCard } from "./CustomerCard";
import { Badge, Meter } from "./controls";
import { AlertTriangle, History, GraduationCap } from "lucide-react";
export function PreCallBrief({ live = false }: { live?: boolean }) {
  const { t, tr } = useI18n();
  const meetings = useApi(["meetings"], () => api.listMeetings()).data;
  const brief = useApi(["brief", DEMO_MEETING_ID], () => api.getBrief(DEMO_MEETING_ID)).data;
  return (
    <div className="space-y-5">
      <CustomerCard />
      <div className="px-1">
        <Badge tone="red">
          <AlertTriangle className="size-3 shrink-0" />
          {t("recurring")}
        </Badge>
        <h3 className="mt-5 flex items-center gap-2 text-sm font-semibold text-primary">
          <History className="size-4" />
          {t("recentEvents")}
        </h3>
        <ol className="mt-3 space-y-3 border-l border-border pl-3">
          {meetings
            ?.filter((x) => x.status === "ended")
            .map((m) => (
              <li key={m.id} className="text-xs">
                <p className="text-muted-foreground">{tr(m.slot)}</p>
                <p className="mt-1">{tr(m.topic)}</p>
                {m.id === "m-0998" ? (
                  <Badge tone="amber">{t("refundUnpaid")}</Badge>
                ) : (
                  <Badge tone="green">{t("customerConfirmedBadge")}</Badge>
                )}
              </li>
            ))}
        </ol>
        <div className="my-4 border-l-2 border-cue-compliance bg-cue-compliance/10 p-3">
          <h3 className="text-xs font-semibold text-cue-compliance">{t("overdue")}</h3>
          <p className="mt-1 text-sm">{t("refundOverdue")}</p>
        </div>
        <h3 className="mb-2 text-sm font-semibold">{t("confirmedLife")}</h3>
        <Badge tone="blue">
          <GraduationCap className="size-3" />
          {t("daughter")}
        </Badge>
        {/* During the call the next best conversation is built live (right column), never shown up front */}
        {!live && <div className="mt-5 border-t pt-4">
          <h3 className="text-sm font-semibold text-primary">{t("nextConversation")}</h3>
          <p className="mt-2 text-sm text-accent">{t("educationGoal")}</p>
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer font-medium text-muted-foreground">
              {t("whyThis")}
            </summary>
            <p className="mt-3 text-cue-opportunity">
              {t("eligibleCheck")}
            </p>
            <blockquote className="my-3 border-l-2 border-accent pl-2">
              “{brief?.highlights[0] ? tr(brief.highlights[0]) : t("daughter")}”
            </blockquote>
            <Meter value={86} />
            <p className="mt-1 text-right text-muted-foreground">86%</p>
            <h4 className="mt-3 font-semibold">{t("blockedAlternatives")}</h4>
            <p className="mt-2 text-cue-scam line-through">{t("blockedInsurance")}</p>
            <p className="mt-2 text-cue-scam line-through">{t("blockedEquity")}</p>
          </details>
        </div>}
      </div>
    </div>
  );
}
