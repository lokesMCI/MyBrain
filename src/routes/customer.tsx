import { createFileRoute } from "@tanstack/react-router";
import { CustomerExperience } from "@/components/trustloop/CustomerExperience";
export const Route = createFileRoute("/customer")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { view: "home" | "request" | "confirm" | "inbox" | "pilot" } => ({
    view:
      search["view"] === "request"
        ? "request"
        : search["view"] === "confirm"
          ? "confirm"
          : search["view"] === "inbox"
            ? "inbox"
            : search["view"] === "pilot"
              ? "pilot"
              : "home",
  }),
  head: () => ({
    meta: [
      { title: "Malee’s bank app — TrustLoop" },
      {
        name: "description",
        content:
          "Verified calls with Nok, customer-confirmed summaries and education planning in DemoBank TH.",
      },
      { property: "og:title", content: "Malee’s bank app — TrustLoop" },
      {
        property: "og:description",
        content: "Verified calls, reviewed summaries and pilot planning for Malee.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CustomerApp,
});
function CustomerApp() {
  const { view } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CustomerExperience
      view={view}
      setView={(v) => void navigate({ to: "/customer", search: { view: v } })}
    />
  );
}
