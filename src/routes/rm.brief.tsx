import { createFileRoute, Link } from "@tanstack/react-router";
import { Phone } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { PageHeader, RmTabs } from "@/components/trustloop/ui";
import { PreCallBrief } from "@/components/trustloop/PreCallBrief";
export const Route = createFileRoute("/rm/brief")({
  head: () => ({
    meta: [
      { title: "Malee’s pre-call brief — TrustLoop" },
      {
        name: "description",
        content:
          "Malee’s confirmed life events, repeated frozen-account issue and overdue refund promise.",
      },
      { property: "og:title", content: "Malee’s pre-call brief — TrustLoop" },
      {
        property: "og:description",
        content: "Confirmed events and overdue promises before Nok’s call.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Brief,
});
function Brief() {
  const { t } = useI18n();
  return (
    <div>
      <PageHeader
        title={t("briefTitle")}
        sub={t("nokTeam")}
        action={
          <Button asChild>
            <Link to="/rm/live">
              <Phone className="size-4" />
              {t("liveCall")}
            </Link>
          </Button>
        }
      />
      <RmTabs />
      <div className="max-w-xl">
        <PreCallBrief />
      </div>
    </div>
  );
}
