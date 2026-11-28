import { useEffect, useState } from "react";
import { Phone, PhoneOff, ShieldCheck, Volume2, VolumeX, History, AlertTriangle, Wallet, Clock } from "lucide-react";
import { api, DEMO_MEETING_ID } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Wire = any;

const PRODUCT_NAMES: Record<string, string> = {
  SAVINGS: "Savings account",
  "BIZ-LOAN": "Business loan",
  "TERM-DEP": "Fixed deposit",
  "EDU-SAVE": "Education Savings Goal",
};
const baht = (n: unknown) => "฿" + Number(n || 0).toLocaleString("en-GB");
const day = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/** UK-style "brr-brr" ring (400+450 Hz) every 3 s, plus device vibration where supported. */
function useRing(active: boolean, muted: boolean) {
  useEffect(() => {
    if (!active || muted || typeof window === "undefined" || !("AudioContext" in window)) return;
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0.09;
    master.connect(ctx.destination);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const burst = (t: number) => {
      for (const f of [400, 450]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = f;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(1, t + 0.02);
        g.gain.setValueAtTime(1, t + 0.38);
        g.gain.linearRampToValueAtTime(0, t + 0.4);
        osc.connect(g).connect(master);
        osc.start(t);
        osc.stop(t + 0.42);
      }
    };
    const cycle = () => {
      if (stopped) return;
      const t = ctx.currentTime + 0.05;
      burst(t);
      burst(t + 0.6);
      try { navigator.vibrate?.([400, 200, 400]); } catch { /* not supported */ }
      timer = setTimeout(cycle, 3000);
    };
    const unlock = () => { void ctx.resume(); };
    window.addEventListener("pointerdown", unlock);
    void ctx.resume().catch(() => {});
    cycle();
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("pointerdown", unlock);
      try { navigator.vibrate?.(0); } catch { /* not supported */ }
      void ctx.close();
    };
  }, [active, muted]);
}

export function IncomingCall({ onAccept, onDecline, busy }: { onAccept: () => void; onDecline: () => void; busy?: boolean }) {
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const brief = useApi(["brief", DEMO_MEETING_ID], () => api.getBrief(DEMO_MEETING_ID)).data as unknown as Wire | undefined;
  useRing(true, muted);
  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // Live backend fields, with Malee's demo values as a fallback (mock mode)
  const cust: Wire = brief?.customerRaw ?? {};
  const name = cust.name || "Malee Srisuk";
  const nameTh = cust.name_th || "มาลี ศรีสุข";
  const initials = name.split(/\s+/).map((x: string) => x[0]).join("").slice(0, 2);
  const recurring: Wire = brief?.recurring ?? { recurring: true, count: 3, topic: "Account frozen without warning" };
  const timeline: Wire[] = brief?.timeline?.length
    ? brief.timeline
    : [{ date: "2026-11-25", driver: "Account frozen again, asked to unfreeze urgently" },
       { date: "2026-11-20", driver: "Account frozen in error during mule-account checks" }];
  const overdue: Wire[] = brief?.promises?.overdue ?? [{ text: "Refund ฿350 fee", due: "2026-11-20" }];
  const holdings: Wire[] = brief?.holdings?.length
    ? brief.holdings
    : [{ product_id: "SAVINGS", balance: 500000 }, { product_id: "BIZ-LOAN", balance: 800000, type: "loan" }];
  const returning = Boolean(recurring?.recurring) || timeline.length > 0;
  const last = timeline[0];
  const earlier = timeline.slice(1, 2);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-primary/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`Incoming call from ${name}`}>
      <style>{`
        @keyframes tl-buzz { 0%,22%,100% { transform: translate(0) rotate(0) }
          2%,6%,10%,14%,18% { transform: translateX(-4px) rotate(-0.6deg) }
          4%,8%,12%,16%,20% { transform: translateX(4px) rotate(0.6deg) } }
        @keyframes tl-ring { 0% { transform: scale(1); opacity: .55 } 100% { transform: scale(2.1); opacity: 0 } }
        @keyframes tl-pulse { 0%,100% { box-shadow: 0 0 0 0 rgb(22 163 74 / .55) } 50% { box-shadow: 0 0 0 14px rgb(22 163 74 / 0) } }
      `}</style>
      <div className="w-full max-w-[540px] overflow-hidden rounded-3xl border bg-card shadow-2xl" style={{ animation: "tl-buzz 3s ease-in-out infinite" }}>
        <div className="relative bg-primary px-7 pb-6 pt-7 text-center text-primary-foreground">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="absolute right-4 top-4 rounded-full p-2 opacity-70 hover:bg-white/10 hover:opacity-100"
            aria-label={muted ? "Unmute ringing" : "Mute ringing"}
          >
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </button>
          <p className="flex items-center justify-center gap-1.5 text-xs font-medium uppercase tracking-wider opacity-80">
            <ShieldCheck className="size-3.5" /> Incoming in-app call · verified customer
          </p>
          <div className="relative mx-auto mt-5 grid size-20 place-items-center">
            <span className="absolute inset-0 rounded-full bg-accent" style={{ animation: "tl-ring 1.6s ease-out infinite" }} />
            <span className="absolute inset-0 rounded-full bg-accent" style={{ animation: "tl-ring 1.6s ease-out .8s infinite" }} />
            <span className="relative grid size-20 place-items-center rounded-full bg-accent text-2xl font-semibold text-accent-foreground">{initials}</span>
          </div>
          <h2 className="mt-4 text-2xl font-semibold">{name}</h2>
          <p className="text-sm opacity-80">{nameTh} · {cust.age ?? 58} · {cust.province ?? "Khon Kaen"} · {String(cust.segment ?? "retail").replace(/^\w/, (c: string) => c.toUpperCase())}</p>
          <p className="mt-1 text-xs opacity-70">Speaks Thai{cust.dialect ? ` (${String(cust.dialect).replace(/^\w/, (c: string) => c.toUpperCase())})` : ""} · ringing {seconds}s</p>
        </div>

        <div className="space-y-4 px-7 py-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {returning ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cue-scam/10 px-3 py-1 text-xs font-semibold text-cue-scam">
                <AlertTriangle className="size-3.5" />
                Returning caller{recurring?.count ? ` · ${ordinal(recurring.count)} contact` : ""}{recurring?.topic ? ` about ${String(recurring.topic).toLowerCase()}` : ""}
              </span>
            ) : (
              <span className="rounded-full bg-cue-opportunity/10 px-3 py-1 text-xs font-semibold text-cue-opportunity">First-time caller</span>
            )}
          </div>

          {last && (
            <section className="rounded-xl border bg-secondary/60 p-3">
              <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
                <History className="size-3.5" /> Last call · {day(last.date)}
              </h3>
              <p className="font-medium text-primary">{last.driver}</p>
              {earlier.map((e) => (
                <p key={e.date} className="mt-1 text-xs text-muted-foreground">Before that ({day(e.date)}): {e.driver}</p>
              ))}
            </section>
          )}

          {overdue.length > 0 && (
            <section className="border-l-2 border-cue-compliance bg-cue-compliance/10 p-3">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-cue-compliance"><Clock className="size-3.5" /> Promise overdue</h3>
              {overdue.map((p, i) => (
                <p key={i} className="mt-1">{p.text} · was due {day(p.due)}</p>
              ))}
            </section>
          )}

          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground"><Wallet className="size-3.5" /> Accounts</h3>
            <div className="grid grid-cols-2 gap-2">
              {holdings.map((h) => (
                <div key={h.product_id} className="rounded-xl bg-secondary p-3">
                  <p className="text-xs text-muted-foreground">{PRODUCT_NAMES[h.product_id] ?? h.product_id}</p>
                  <p className="font-semibold text-primary">{baht(h.balance)}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Customer since 2024 · RM Nok Wongsa · consent: recording ✓ AI notes ✓</p>
          </section>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t bg-secondary/40 px-7 py-4">
          <Button variant="outline" size="lg" className="rounded-xl border-cue-scam/40 text-cue-scam hover:bg-cue-scam/10" onClick={onDecline} disabled={busy}>
            <PhoneOff className="size-4" /> Decline
          </Button>
          <Button size="lg" className="rounded-xl bg-green-600 text-white hover:bg-green-700" style={{ animation: "tl-pulse 1.6s ease-in-out infinite" }} onClick={onAccept} disabled={busy}>
            <Phone className="size-4" /> Accept call
          </Button>
        </div>
      </div>
    </div>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? "th");
}
