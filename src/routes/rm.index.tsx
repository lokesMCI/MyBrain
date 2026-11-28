import { createFileRoute } from "@tanstack/react-router";
import { RmHome } from "@/components/trustloop/RmWorkspace";
export const Route = createFileRoute("/rm/")({
  head: () => ({
    meta: [
      { title: "Nok’s daily customer queue — TrustLoop" },
      {
        name: "description",
        content:
          "Ten fictional customers needing Nok today, prioritised by confirmed needs and overdue promises.",
      },
      { property: "og:title", content: "Nok’s customer queue — TrustLoop" },
      {
        property: "og:description",
        content: "Daily priorities, confirmed needs and customer follow-ups.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RmHome,
});
