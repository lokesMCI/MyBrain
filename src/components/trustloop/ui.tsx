import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ShieldAlert, Sparkles, MessageCircleQuestion } from "lucide-react";
import type { CueKind } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function Panel({
  title,
  icon,
  children,
  className,
  action,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <section className={cn("rounded-2xl border bg-card p-6 shadow-card", className)}>
      {title && (
        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-primary">
            {icon}
            {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const cueStyle: Record<
  CueKind,
  { text: string; bg: string; border: string; icon: typeof Sparkles }
> = {
  opportunity: {
    text: "text-cue-opportunity",
    bg: "bg-cue-opportunity/10",
    border: "border-cue-opportunity",
    icon: Sparkles,
  },
  scam: {
    text: "text-cue-scam",
    bg: "bg-cue-scam/10",
    border: "border-cue-scam",
    icon: ShieldAlert,
  },
  compliance: {
    text: "text-cue-compliance",
    bg: "bg-cue-compliance/10",
    border: "border-cue-compliance",
    icon: AlertTriangle,
  },
  confusion: {
    text: "text-cue-tone",
    bg: "bg-cue-tone/10",
    border: "border-cue-tone",
    icon: MessageCircleQuestion,
  },
  tone: {
    text: "text-cue-tone",
    bg: "bg-cue-tone/10",
    border: "border-cue-tone",
    icon: MessageCircleQuestion,
  },
};

export function CueTag({ kind }: { kind: CueKind }) {
  const { t } = useI18n();
  const s = cueStyle[kind];
  const Icon = s.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        s.bg,
        s.text,
      )}
    >
      <Icon className="size-3.5" />
      {t(`cue_${kind}`)}
    </span>
  );
}

export function PageHeader({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: string | undefined;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold text-primary sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function RmTabs() {
  const { t } = useI18n();
  const tabs = [
    { to: "/rm", label: t("today") },
    { to: "/rm/live", label: t("liveCall") },
    { to: "/rm/summary", label: t("summaryReview") },
  ] as const;
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto rounded-2xl border bg-card p-1 shadow-card">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          activeOptions={{ exact: true }}
          className="whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
          activeProps={{
            className: "bg-primary text-primary-foreground hover:text-primary-foreground",
          }}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

export function Loading() {
  const { t } = useI18n();
  return <div className="py-16 text-center text-muted-foreground">{t("loading")}</div>;
}
