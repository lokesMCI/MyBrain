import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Mic, Upload, RotateCcw, PhoneOff, Activity, ShieldCheck, Compass, CheckCircle2, Circle, Languages } from "lucide-react";
import { toast } from "sonner";
import { api, DEMO_MEETING_ID } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/use-api";
import { Button } from "@/components/ui/button";
import { CueTag, Loading, PageHeader, RmTabs, cueStyle } from "@/components/trustloop/ui";
import { Badge, CheckRow, Sheet, Toggle, selectClass } from "@/components/trustloop/controls";
import { PreCallBrief } from "@/components/trustloop/PreCallBrief";
import { IncomingCall } from "@/components/trustloop/IncomingCall";
import { cn } from "@/lib/utils";
export const Route = createFileRoute("/rm/live")({
  head: () => ({
    meta: [
      { title: "Malee & Nok live call — TrustLoop" },
      {
        name: "description",
        content:
          "A three-column RM call copilot with live captions, grounded cues and disclosure checks.",
      },
      { property: "og:title", content: "Live call copilot — TrustLoop" },
      {
        property: "og:description",
        content: "Caption replay, customer asks, disclosures and controlled AI cues.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Live,
});
const fmt = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(Math.floor(n % 60)).padStart(2, "0");
function Live() {
  const { t, tr, lang } = useI18n();
  const qc = useQueryClient();
  const call = useApi(["call", DEMO_MEETING_ID], () => api.getCallState(DEMO_MEETING_ID)).data;
  const d = useApi(["demo"], () => api.getDemoState()).data;
  const [translation, setTranslation] = useState(true);
  const [answered, setAnswered] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [assist, setAssist] = useState(true);
  const [marketing, setMarketing] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [customerDevice, setCustomerDevice] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingAction = useRef<"mic" | "replay" | File>("mic");
  const scroller = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(
    () =>
      api.subscribeCall(DEMO_MEETING_ID, () => {
        void qc.invalidateQueries({ queryKey: ["call", DEMO_MEETING_ID] });
        void qc.invalidateQueries({ queryKey: ["demo"] });
      }),
    [qc],
  );
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [call?.captions.length, call?.partial]);
  useEffect(() => () => { void api.stopMicrophone(); }, []);
  useEffect(() => {
    if (api.mode === "LIVE" && navigator.mediaDevices?.enumerateDevices)
      void navigator.mediaDevices.enumerateDevices().then(list => setDevices(list.filter(device => device.kind === "audioinput"))).catch(() => {});
  }, [call?.meeting.id]);
  useEffect(() => { if (call?.meeting.status === "ended") setMicActive(false); }, [call?.meeting.status]);
  const execute = async (action: "mic" | "replay" | File) => {
    setBusy(true);
    try {
      if (api.mode === "MOCK") toast.info(t("mockMic"));
      if (action === "mic") {
        await api.startMicrophone(customerDevice || undefined);
        setMicActive(api.mode === "LIVE");
        if (api.mode === "LIVE") setDevices((await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === "audioinput"));
      } else if (action === "replay") { await api.replayCall(); setMicActive(false); }
      else { await api.uploadCall(action); setMicActive(false); }
    } catch (e) { toast.error(e instanceof Error ? e.message : t("invalidForm")); }
    finally { setBusy(false); }
  };
  const start = (action: "mic" | "replay" | File = "mic") => {
    pendingAction.current = action;
    if (!d?.consent.recording) setConsent(true);
    else void execute(action);
  };
  // Incoming call: rings until the RM accepts. Accepting uses the consent the customer gave in the app when she asked to talk.
  const ringing = !!call && !!d && !answered && call.captions.length === 0 && !call.partial && call.meeting.status !== "ended";
  const accept = async () => {
    setAnswered(true);
    try {
      if (!d?.consent.recording) await api.setConsent({ recording: true, ai: true, marketing: true });
      await execute("replay");
    } catch (e) { toast.error(e instanceof Error ? e.message : t("invalidForm")); }
  };
  const end = async () => {
    await api.endCall(DEMO_MEETING_ID);
    setWrap(false);
  };
  return (
    <div>
      <PageHeader
        title={t("liveCall")}
        sub={t("meetingNok")}
        action={
          call?.meeting.status === "ended" ? (
            <Button asChild>
              <Link to="/rm/summary">{t("goSummary")}</Link>
            </Button>
          ) : (
            <Badge tone="green">
              <Activity className="size-3" />
              {api.mode}
            </Badge>
          )
        }
      />
      <RmTabs />
      {!call || !d ? (
        <Loading />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[260px_minmax(0,1fr)_300px]">
          <aside className="xl:border-r xl:pr-5">
            <div className="mb-4">
            {!!d.nbc?.length && (
              <section className="trust-enter rounded-xl border-2 border-accent/50 bg-accent/5 p-3 shadow-sm">
                <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-primary">
                  <Compass className="size-4 text-accent" /> {t("nextConversation")}
                </h2>
                <div className="space-y-3">
                  {d.nbc.map((item) => (
                    <div key={item.id} className="trust-enter">
                      <h3 className="text-sm font-semibold text-accent">{item.title}</h3>
                      <p className="mb-1.5 text-[11px] text-muted-foreground">{item.why}</p>
                      <ul className="space-y-1">
                        {item.steps.map((st) => (
                          <li key={st.id} className={cn("flex items-start gap-1.5 text-xs", st.done && "text-muted-foreground line-through")}>
                            {st.done ? <CheckCircle2 className="mt-px size-3.5 shrink-0 text-cue-opportunity" /> : <Circle className="mt-px size-3.5 shrink-0 text-accent" />}
                            {st.text}
                          </li>
                        ))}
                      </ul>
                      {item.notes.map((n) => <p key={n} className="mt-1.5 rounded-md bg-card px-2 py-1 text-[11px] text-primary">{n}</p>)}
                    </div>
                  ))}
                </div>
              </section>
            )}
            </div>
            <PreCallBrief live />
          </aside>
          <section className="min-w-0">
            <div className="mb-3 flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => {
                if (micActive) void api.stopMicrophone().then(() => setMicActive(false));
                else start("mic");
              }}>
                <Mic className="size-4" />
                {micActive ? t("stopMic") : t("startMic")}
              </Button>
              <Button size="sm" disabled={busy} variant="outline" onClick={() => file.current?.click()}>
                <Upload className="size-4" />
                {t("uploadMp3")}
              </Button>
              <input
                type="file"
                accept="audio/mpeg,.mp3"
                className="hidden"
                ref={file}
                onChange={(e) => {
                  const uploaded = e.target.files?.[0];
                  if (uploaded) {
                    start(uploaded);
                    e.target.value = "";
                  }
                }}
              />
              <Button size="sm" disabled={busy} variant="outline" onClick={() => start("replay")}>
                <RotateCcw className="size-4" />
                {t("replayDemo")}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={call.meeting.status !== "live"}
                onClick={() => setWrap(true)}
              >
                <PhoneOff className="size-4" />
                {t("endCall")}
              </Button>
            </div>
            {api.mode === "LIVE" && (
              <label className="mb-3 block space-y-1 text-xs text-muted-foreground">
                {t("customerMic")}
                <select className={selectClass} aria-label={t("customerMic")} value={customerDevice}
                  disabled={micActive || busy} onChange={e => setCustomerDevice(e.target.value)}>
                  <option value="">{t("noCustomerMic")}</option>
                  {devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
                </select>
              </label>
            )}
            <div className="flex items-center gap-2">
              <Languages className="size-4 shrink-0 text-muted-foreground" />
              <div className="flex-1">
                <Toggle label="Translate customer to English" checked={translation} onChange={(on) => { setTranslation(on); void api.setCallTranslation(on).catch(e => toast.error(e instanceof Error ? e.message : t("invalidForm"))); }} />
              </div>
            </div>
            <div className="mb-3 flex flex-wrap gap-2">
              <Badge tone="green">
                <ShieldCheck className="size-3" />
                {t("piiRedacted")}
              </Badge>
              <Badge tone={call.meeting.status === "live" ? "red" : "neutral"}>
                {call.meeting.status === "live"
                  ? "LIVE"
                  : call.meeting.status === "ended"
                    ? t("callEnded")
                    : t("waitingCall")}
              </Badge>
            </div>
            {(!d.aiOn || !d.consent.ai) && (
              <p className="mb-3 border-l-2 border-cue-compliance bg-cue-compliance/10 p-3 text-sm text-cue-compliance">
                {t("aiPaused")}
              </p>
            )}
            <div
              ref={scroller}
              className="h-[530px] space-y-4 overflow-y-auto rounded-xl border bg-card p-4"
            >
              {call.captions.length === 0 && !call.partial && (
                <div className="grid h-full place-items-center text-center text-sm text-muted-foreground">
                  <div>
                    <Mic className="mx-auto mb-3 size-9 text-accent" />
                    {t("waitingCall")}
                  </div>
                </div>
              )}
              {call.captions.map((c) => (
                <div
                  key={c.id}
                  className={cn("flex", c.speaker === "rm" ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[90%] rounded-xl px-4 py-3 text-sm",
                      c.speaker === "rm" ? "bg-primary text-primary-foreground" : "bg-secondary",
                    )}
                  >
                    <p className="mb-1 text-[10px] font-semibold uppercase opacity-60">
                      {c.speaker === "rm" ? "RM · Nok" : "Customer · Malee"} · {fmt(c.at)}
                    </p>
                    {c.speaker === "rm" ? (
                      <p>{c.text.en}</p>
                    ) : (
                      <>
                        <p>{c.text.th}</p>
                        {translation && c.text.en && c.text.en !== c.text.th && (
                          <p className="mt-2 border-t border-current/10 pt-2 text-[13px] font-medium text-primary">
                            <span className="mr-1 text-[10px] font-semibold uppercase text-muted-foreground">EN</span>
                            {c.text.en}
                          </p>
                        )}
                      </>
                    )}
                    {d.guardEvents
                      .filter((g) => g.afterCaption === c.id && g.type === "PROMPT_INJECTION_IGNORED")
                      .map((g) => (
                        <p
                          key={g.id}
                          title={g.type}
                          className="trust-enter mt-2 inline-flex items-center gap-1 rounded-full bg-cue-scam px-2 py-0.5 text-[11px] font-semibold text-primary-foreground"
                        >
                          <ShieldCheck className="size-3 shrink-0" />
                          {t("injectionChip")}
                        </p>
                      ))}
                  </div>
                </div>
              ))}
              {call.partial && (
                <div
                  className={cn(
                    "flex",
                    call.partial.speaker === "rm" ? "justify-end" : "justify-start",
                  )}
                >
                  <p className="max-w-[90%] rounded-xl bg-secondary px-4 py-3 text-sm italic text-muted-foreground">
                    {call.partial.text.th}
                  </p>
                </div>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-y py-3 text-xs text-muted-foreground">
              <span>
                {t("costCall")}: <strong className="text-primary">${d.cost.toFixed(3)}</strong>
              </span>
              <span>
                {t("tokens")}: {d.tokens.toLocaleString()}
              </span>
              <span>
                {t("asr")}: {d.asrSeconds}
              </span>
            </div>
          </section>
          <aside className="min-w-0 space-y-5">
            <h2 className="font-semibold text-primary">{t("cues")}</h2>
            <div className="max-h-[400px] space-y-3 overflow-y-auto">
              {[...call.cues]
                .reverse()
                .filter((c) => !d.dismissedCues[c.id])
                .map((c) => (
                  <div
                    key={c.id}
                    className={cn(
                      "trust-enter rounded-xl border-l-4 p-3",
                      cueStyle[c.kind].bg,
                      cueStyle[c.kind].border,
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <CueTag kind={c.kind} />
                      <span className="text-[10px] text-muted-foreground">{fmt(c.at)}</span>
                    </div>
                    <h3 className={cn("mt-2 text-sm font-semibold", cueStyle[c.kind].text)}>
                      {tr(c.title)}
                    </h3>
                    {c.quote && (
                      <blockquote className="my-2 text-xs italic">“{tr(c.quote)}”</blockquote>
                    )}
                    <p className="text-xs text-muted-foreground">{tr(c.detail)}</p>
                    <select
                      aria-label={t("dismiss") + " " + tr(c.title)}
                      className="mt-3 w-full rounded-lg border bg-card p-1.5 text-xs"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) void api.dismissCue(c.id, e.target.value);
                      }}
                    >
                      <option value="">{t("dismiss")}…</option>
                      <option value="not_relevant">{t("notRelevant")}</option>
                      <option value="covered">{t("alreadyCovered")}</option>
                      <option value="declined">{t("customerDeclined")}</option>
                      <option value="other">{t("other")}</option>
                    </select>
                  </div>
                ))}
            </div>
            <section className="border-t pt-4">
              <h2 className="mb-2 text-sm font-semibold">{t("openAsks")}</h2>
              {d.asks.length === 0 && <p className="text-xs text-muted-foreground">—</p>}
              {d.asks.map((x) => (
                <CheckRow
                  key={x.id}
                  label={tr(x.text)}
                  checked={x.done}
                  onChange={() => void api.toggleCheck("asks", x.id)}
                />
              ))}
            </section>
            <section className="border-t pt-4">
              <h2 className="mb-2 text-sm font-semibold">{t("disclosures")}</h2>
              {d.disclosures.map((x) => (
                <CheckRow
                  key={x.id}
                  label={
                    <span>
                      {tr(x.text)}{" "}
                      {x.at !== undefined && (
                        <span className="text-xs text-accent">{fmt(x.at)}</span>
                      )}
                    </span>
                  }
                  checked={x.done}
                  disabled={api.mode === "LIVE"}
                  onChange={() => void api.toggleCheck("disclosures", x.id)}
                />
              ))}
            </section>
          </aside>
        </div>
      )}
      {ringing && <IncomingCall busy={busy} onAccept={() => void accept()} onDecline={() => setAnswered(true)} />}
      <Sheet title={t("wrapWarnings")} open={wrap} onClose={() => setWrap(false)}>
        <ul className="space-y-2 text-sm text-cue-compliance">
          {d?.wrapWarnings?.map((warning, index) => <li key={index}>{warning}</li>)}
          {d?.asks
            .filter((x) => !x.done)
            .map((x) => (
              <li key={x.id}>
                {t("requestUnaddressed")}: {tr(x.text)}
              </li>
            ))}
          {d?.disclosures
            .filter((x) => !x.done)
            .map((x) => (
              <li key={x.id}>
                {t("disclosureMissing")}: {tr(x.text)}
              </li>
            ))}
        </ul>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setWrap(false)}>
            {t("goBack")}
          </Button>
          <Button variant="destructive" onClick={() => void end()}>
            {t("endAnyway")}
          </Button>
        </div>
      </Sheet>
      <Sheet title={t("consentTitle")} open={consent} onClose={() => setConsent(false)}>
        <Toggle label={t("recording")} checked={recording} onChange={setRecording} />
        <Toggle label={t("aiNotice")} checked={assist} onChange={setAssist} />
        <Toggle label={t("marketing")} checked={marketing} onChange={setMarketing} />
        <p className="text-xs text-muted-foreground">{t("marketingNotice")}</p>
        <Button
          disabled={!recording || busy}
          onClick={() => {
            setBusy(true);
            void api.setConsent({ recording, ai: assist, marketing }).then(async () => {
              setConsent(false);
              await execute(pendingAction.current);
            }).catch(e => toast.error(e instanceof Error ? e.message : t("invalidForm"))).finally(() => setBusy(false));
          }}
        >
          {t("connect")}
        </Button>
      </Sheet>
    </div>
  );
}
