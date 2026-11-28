import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronUp, RotateCcw, Presentation, ArrowLeft, ArrowRight, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { presenterSteps as steps, adjacentPresenterStep, isPresenterShortcut } from "@/lib/presenter";
import { api, getBackendRevision } from "@/lib/api";
import { BackendSettings } from "./BackendSettings";
import { useI18n } from "@/lib/i18n";
import { useApiSync } from "@/lib/use-api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path
        d="M9 16a7 7 0 1 1 7 7"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        className="stroke-accent"
      />
      <path
        d="M13 16l2.5 2.5L21 13"
        fill="none"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-primary-foreground"
      />
    </svg>
  );
}

function TopBar() {
  const { t, lang, setLang } = useI18n();
  useSyncExternalStore(api.onChange, getBackendRevision, () => 0);
  const links = [
    { to: "/customer", label: t("navCustomer") },
    { to: "/rm", label: t("navRm") },
    { to: "/insights", label: t("navInsights") },
    { to: "/pilots", label: t("navPilots") },
    { to: "/security", label: t("navSecurity") },
  ] as const;
  return (
    <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3 sm:gap-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <Logo />
          <div className="leading-tight">
            <div className="font-semibold text-primary">TrustLoop</div>
            <div className="text-[11px] text-muted-foreground">DemoBank TH · {t("appTagline")}</div>
          </div>
        </Link>
        <nav className="hidden flex-1 justify-center gap-1 md:flex">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
              activeProps={{ className: "bg-secondary text-primary" }}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <BackendSettings />
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wider",
              api.mode === "MOCK"
                ? "bg-cue-compliance/15 text-cue-compliance"
                : "bg-cue-opportunity/15 text-cue-opportunity",
            )}
          >
            {api.mode}
          </span>
          <div className="flex rounded-xl border p-0.5 text-xs font-semibold">
            {(["th", "en"] as const).map((l) => (
              <Button
                variant="ghost"
                size="sm"
                key={l}
                onClick={() => setLang(l)}
                className={cn(
                  "rounded-lg px-2.5 py-1 uppercase",
                  lang === l ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {l}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
        {links.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm text-muted-foreground"
            activeProps={{ className: "bg-secondary text-primary" }}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

function PresenterBar() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const stepList = useRef<HTMLDivElement>(null);

  const go = useCallback(async (s: (typeof steps)[number]) => {
    if (locked.current) return;
    locked.current = true; setPending(true);
    try {
      await api.demoGoto(s.n);
      if (s.n === 3 && api.mode === "MOCK") await api.replayCall();
      if (s.to === "/customer") await navigate({ to: "/customer", search: { view: "view" in s ? s.view : "request" } });
      else await navigate({ to: s.to });
      setActive(s.n);
    } catch (error) { toast.error(error instanceof Error ? error.message : t("invalidForm")); }
    finally { locked.current = false; setPending(false); }
  }, [navigate, t]);
  const advance = useCallback((direction: -1 | 1) => {
    const step = steps.find(s => s.n === adjacentPresenterStep(active, direction));
    if (step) void go(step);
  }, [active, go]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isPresenterShortcut(event)) return;
      event.preventDefault(); advance(event.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance]);
  useEffect(() => {
    const button = stepList.current?.querySelector('[aria-current="step"]');
    button?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [active]);

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-primary/40 bg-primary text-primary-foreground shadow-card">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2">
        <Button
          variant="ghost"
          onClick={() => setOpen(!open)}
          className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold opacity-90 hover:opacity-100"
          aria-label={t("presenter")}
        >
          <Presentation className="size-4" />
          {t("presenter")}
          {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
        </Button>
        <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={pending || active === 1} title={t("backStep")} aria-label={t("backStep")} onClick={() => advance(-1)}><ArrowLeft className="size-4" /></Button>
        <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={pending || active === 10} title={t("nextStep")} aria-label={t("nextStep")} onClick={() => advance(1)}><ArrowRight className="size-4" /></Button>
        {(active === 7 || active === 9) && <Button asChild variant="ghost" size="icon" className="size-8 shrink-0" title={active === 7 ? t("viewEducation") : t("viewInvitation")} aria-label={active === 7 ? t("viewEducation") : t("viewInvitation")}><Link to="/customer" search={{ view: "home" }}><Smartphone className="size-4" /></Link></Button>}
        {open && (
          <div ref={stepList} className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {steps.map((s) => (
              <Button
                variant="ghost"
                size="sm"
                key={s.n}
                disabled={pending}
                aria-current={active === s.n ? "step" : undefined}
                onClick={() => void go(s)}
                className={cn(
                  "whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                  active === s.n
                    ? "bg-accent text-accent-foreground"
                    : "bg-primary-foreground/10 hover:bg-primary-foreground/20",
                )}
              >
                {s.n} {t(s.label)}
              </Button>
            ))}
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => {
                setActive(null);
                void api.reset().then(() => navigate({ to: "/" }));
              }}
              className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-primary-foreground/30 px-2.5 py-1.5 text-xs font-medium hover:bg-primary-foreground/10"
            >
              <RotateCcw className="size-3.5" />
              {t("resetDemo")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  useApiSync();
  return (
    <div className="min-h-screen pb-20">
      <TopBar />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
      <PresenterBar />
    </div>
  );
}
