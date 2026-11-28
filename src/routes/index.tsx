import { createFileRoute } from "@tanstack/react-router";
import { RmHome } from "@/components/trustloop/RmWorkspace";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TrustLoop — Nok’s daily priorities" },
      {
        name: "description",
        content:
          "DemoBank TH relationship manager workspace: customer needs, trusted conversations and confirmed actions.",
      },
      { property: "og:title", content: "TrustLoop — Nok’s daily priorities" },
      {
        property: "og:description",
        content: "Ten customers, confirmed needs and trusted next actions for Nok.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RmHome,
});
