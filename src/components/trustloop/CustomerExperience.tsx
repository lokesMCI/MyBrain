import { useEffect, useState } from "react";
import {
  Home,
  Inbox,
  Phone,
  ShieldCheck,
  Info,
  GraduationCap,
  Wallet,
  Check,
  Pencil,
  ThumbsUp,
  ThumbsDown,
  PhoneOff,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { api, DEMO_CUSTOMER_ID, DEMO_MEETING_ID, monthlyTuition, type Product } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { useI18n, translatedSummary, type SummaryLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge, CheckRow, Field, Sheet, Toggle, selectClass } from "./controls";
import { Loading } from "./ui";
import { cn } from "@/lib/utils";
type View = "home" | "request" | "confirm" | "inbox" | "pilot";
export function CustomerExperience({ view, setView }: { view: View; setView: (v: View) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex justify-center">
      <div className="customer-phone flex h-[844px] w-[390px] max-w-full flex-col overflow-hidden rounded-[2.5rem] border-[7px] border-primary bg-card shadow-card">
        <div className="flex items-center justify-between bg-primary px-5 pb-4 pt-5 text-primary-foreground">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-6 text-accent" />
            <div>
              <div className="text-lg font-semibold">DemoBank TH</div>
              <div className="text-[10px] opacity-70">TrustLoop</div>
            </div>
          </div>
          <span className="text-xs">11:45</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {view === "home" ? (
            <CustomerHome onOpen={setView} />
          ) : view === "request" ? (
            <CustomerCall />
          ) : view === "pilot" ? (
            <PilotPlanner />
          ) : (
            <CustomerInbox onOpen={setView} />
          )}
        </div>
        <nav className="grid shrink-0 grid-cols-3 border-t bg-card pb-3 pt-2">
          {(
            [
              { v: "home", label: t("home"), icon: Home },
              { v: "inbox", label: t("inbox"), icon: Inbox },
              { v: "request", label: t("talk"), icon: Phone },
            ] as const
          ).map((x) => (
            <Button
              key={x.v}
              variant="ghost"
              className={cn(
                "h-auto flex-col gap-1 rounded-lg px-1 text-[11px]",
                view === x.v || (view === "confirm" && x.v === "inbox")
                  ? "text-accent"
                  : "text-muted-foreground",
              )}
              onClick={() => setView(x.v)}
            >
              <x.icon className="size-5" />
              {x.label}
            </Button>
          ))}
        </nav>
      </div>
    </div>
  );
}
function CustomerHome({ onOpen }: { onOpen: (v: View) => void }) {
  const { t, tr } = useI18n();
  const c = useApi(["customer", DEMO_CUSTOMER_ID], () => api.getCustomer(DEMO_CUSTOMER_ID)).data;
  const d = useApi(["demo"], () => api.getDemoState()).data;
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold text-primary">{t("greeting")}</h1>
      <div className="rounded-2xl bg-primary p-5 text-primary-foreground">
        <Wallet className="mb-5 size-6 text-accent" />
        <p className="text-xs opacity-70">{t("savingsBalance")}</p>
        <p className="mt-1 text-3xl font-semibold">{c?.aum ?? "฿500,000"}</p>
        <p className="mt-3 text-xs opacity-70">•••• 4821 · DemoBank TH</p>
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {t("personalised")}
        <span title={t("personalisedInfo")} tabIndex={0}>
          <Info className="size-3.5" />
        </span>
      </div>
      {d?.homeCards.map((h) => (
        <div key={h.id} className="rounded-2xl border bg-accent-soft p-4">
          <GraduationCap className="mb-3 size-6 text-accent" />
          <h2 className="font-semibold text-primary">{tr(h.title)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{tr(h.detail)}</p>
          <Button variant="link" className="px-0" onClick={() => onOpen("inbox")}>
            {t("keyFacts")}
            <ArrowRight className="size-4" />
          </Button>
        </div>
      ))}
      {d?.invitation && (
        <div className="rounded-xl border border-accent/30 p-4">
          <Badge tone="green">{t("pilotTry")}</Badge>
          <Button className="mt-3 w-full" variant="outline" onClick={() => onOpen("inbox")}>
            {t("inbox")}
            <ArrowRight className="size-4" />
          </Button>
        </div>
      )}
      <Button className="w-full" size="lg" onClick={() => onOpen("request")}>
        <Phone className="size-4" />
        {t("talkNok")}
      </Button>
    </div>
  );
}
function CustomerCall() {
  const { t } = useI18n();
  const [sheet, setSheet] = useState(false);
  const [recording, setRecording] = useState(false);
  const [ai, setAi] = useState(true);
  const [marketing, setMarketing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const d = useApi(["demo"], () => api.getDemoState()).data;
  useEffect(() => {
    if (d?.connection !== "in_call") return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(timer);
  }, [d?.connection]);
  const connect = async () => {
    await api.setConsent({ recording, ai, marketing });
    await api.connectCall();
    setSheet(false);
  };
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold text-primary">{t("talk")}</h1>
      <div className="rounded-xl bg-accent-soft p-4 text-sm text-primary">
        <ShieldCheck className="mb-2 size-6 text-accent" />
        {t("verified")}
      </div>
      <div className="customer-call-profile flex flex-col items-center gap-3 py-10 text-center">
        <div className="grid size-20 place-items-center rounded-full bg-secondary text-2xl font-semibold text-primary">
          NW
        </div>
        <h2 className="text-lg font-semibold">{t("yourRm")} · Nok</h2>
        {d?.connection === "connecting" ? (
          <p className="animate-pulse text-accent">{t("connecting")}</p>
        ) : d?.connection === "in_call" ? (
          <>
            <Badge tone="green">
              {t("inCall")} · {String(Math.floor(seconds / 60)).padStart(2, "0")}:
              {String(seconds % 60).padStart(2, "0")}
            </Badge>
            <Button variant="destructive" onClick={() => void api.endCall(DEMO_MEETING_ID)}>
              <PhoneOff className="size-4" />
              {t("endCall")}
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {d?.connection === "ended" ? t("callEnded") : t("nokTeam")}
            </p>
            <Button className="mt-3 w-full" onClick={() => setSheet(true)}>
              <Phone className="size-4" />
              {t("talkNok")}
            </Button>
            <Button
              variant="link"
              className="whitespace-normal"
              onClick={() => {
                setAi(false);
                setSheet(true);
              }}
            >
              {t("humanOnly")}
            </Button>
          </>
        )}
      </div>
      <Sheet title={t("consentTitle")} open={sheet} onClose={() => setSheet(false)}>
        <div className="divide-y">
          <Toggle label={t("recording")} checked={recording} onChange={setRecording} />
          <Toggle label={t("aiNotice")} checked={ai} onChange={setAi} />
          <div>
            <Toggle label={t("marketing")} checked={marketing} onChange={setMarketing} />
            <p className="pb-3 text-xs text-muted-foreground">{t("marketingNotice")}</p>
          </div>
        </div>
        <Button disabled={!recording} onClick={() => void connect()}>
          {t("connect")}
        </Button>
      </Sheet>
    </div>
  );
}
function CustomerInbox({ onOpen }: { onOpen: (v: View) => void }) {
  const { t, tr, lang } = useI18n();
  const [large, setLarge] = useState(false);
  const [locale, setLocale] = useState<SummaryLanguage>(lang);
  const [fixing, setFixing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [report, setReport] = useState(false);
  const [note, setNote] = useState("");
  const [disputing, setDisputing] = useState(false);
  const s = useApi(["summary", DEMO_MEETING_ID], () => api.getSummary(DEMO_MEETING_ID)).data;
  const d = useApi(["demo"], () => api.getDemoState()).data;
  const products = useApi(["catalogue"], () => api.getCatalogue()).data;
  const recs = useApi(["recs", DEMO_CUSTOMER_ID], () =>
    api.getRecommendations(DEMO_CUSTOMER_ID),
  ).data;
  if (!s || !d) return <Loading />;
  if (s.status === "draft")
    return (
      <div className="py-12 text-center">
        <Inbox className="mx-auto mb-4 size-12 text-accent" />
        <h1 className="font-semibold">{t("inbox")}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t("noSummaryYet")}</p>
      </div>
    );
  return (
    <div className={cn("space-y-5", large ? "text-lg" : "text-sm")}>
      <h1 className="text-xl font-semibold text-primary">{t("meetingNok")}</h1>
      <Badge tone="green">
        <ShieldCheck className="size-3" />
        {d.consent.ai ? t("approvedNok") : t("humanApprovedNok")}
      </Badge>
      <label className="block">
        <span className="sr-only">{t("changeLanguage")}</span>
        <select
          value={locale}
          onChange={(e) => setLocale(e.target.value as SummaryLanguage)}
          className={selectClass}
        >
          <option value="th">ไทย</option>
          <option value="en">English</option>
          <option value="my">မြန်မာ</option>
          <option value="km">ខ្មែរ</option>
          <option value="lo">ລາວ</option>
        </select>
      </label>
      <Toggle label={t("largePrint")} checked={large} onChange={setLarge} />
      <section className="border-b pb-4">
        <h2 className="mb-3 font-semibold text-primary">{t("discussed")}</h2>
        <ul className="list-disc space-y-2 pl-4">
          {s.discussed
            .filter((x) => !x.blocked)
            .map((x) => (
              <li key={x.id}>{translatedSummary(locale, x.id, x.text)}</li>
            ))}
        </ul>
      </section>
      <section className="border-b pb-4">
        <h2 className="mb-3 font-semibold text-primary">{t("yourPlan")}</h2>
        {s.actions
          .filter((x) => !x.blocked)
          .map((x) => (
            <div key={x.id} className="mb-3 border-l-2 border-accent pl-3">
              <p>
                {x.owner ? translatedSummary(locale, x.owner.en, x.owner) + ": " : ""}
                {translatedSummary(locale, x.id, x.text)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{x.deadline}</p>
            </div>
          ))}
      </section>
      <section>
        <h2 className="mb-3 font-semibold text-primary">{t("checkSignals")}</h2>
        {d.signals.map((x) => (
          <div key={x.id} className="mb-3 rounded-xl border p-3">
            <p>
              {translatedSummary(
                locale,
                x.id,
                x.text,
                x.id === "savings" ? "฿" + x.value : x.value,
              )}
            </p>
            {fixing === x.id ? (
              <div className="mt-2 flex gap-2">
                <Input
                  aria-label={t("fix")}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
                <Button
                  size="icon"
                  title={t("save")}
                  disabled={!value.trim()}
                  onClick={() => {
                    void api.correctSignal(x.id, value);
                    setFixing(null);
                  }}
                >
                  <Check className="size-4" />
                </Button>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {x.correct ? (
                  <Badge tone="green">
                    <Check className="size-3" />
                    {x.updated ? t("updatedYou") : t("correct")}
                  </Badge>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => void api.correctSignal(x.id)}>
                    <Check className="size-3" />
                    {t("correct")}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFixing(x.id);
                    setValue(x.value);
                  }}
                >
                  <Pencil className="size-3" />
                  {t("fix")}
                </Button>
              </div>
            )}
          </div>
        ))}
      </section>
      <section>
        <h2 className="mb-3 font-semibold text-primary">{t("suggestedYou")}</h2>
        {recs
          ?.filter((r) => d.consent.marketing)
          .map((r) => {
            const p = products?.find((x) => x.id === r.productId);
            return p ? <ProductCard key={p.id} product={p} reason={tr(r.reason)} /> : null;
          })}
      </section>
      <p className="border-l-2 border-cue-compliance bg-cue-compliance/10 p-3 text-xs text-cue-compliance">
        {t("mandatorySafeAccount")}
      </p>
      {s.status === "customer_confirmed" ? (
        <Badge tone="green">{t("confirmed")}</Badge>
      ) : s.status === "customer_disputed" ? (
        <Badge tone="amber">{t("disputed")}</Badge>
      ) : (
        <div className="space-y-2">
          {disputing ? (
            <>
              <Textarea
                aria-label={t("disputeNote")}
                placeholder={t("disputeNote")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button
                className="w-full"
                disabled={!note.trim()}
                onClick={() => void api.confirmSummary(DEMO_MEETING_ID, false, note)}
              >
                {t("sendCorrection")}
              </Button>
            </>
          ) : (
            <>
              <Button
                className="h-auto w-full whitespace-normal"
                disabled={!d.signals.every((x) => x.correct)}
                onClick={() => void api.confirmSummary(DEMO_MEETING_ID, true)}
              >
                {t("confirmBtn")}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => setDisputing(true)}>
                {t("disputeBtn")}
              </Button>
            </>
          )}
        </div>
      )}
      {d.invitation && <PilotInvitation id={d.invitation} onOpen={() => onOpen("pilot")} />}
      <div className="border-t pt-3">
        <Button variant="link" className="px-0" onClick={() => onOpen("request")}>
          {t("human")}
        </Button>
        <Button
          variant="link"
          className="h-auto px-0 text-left whitespace-normal"
          onClick={() => setReport(true)}
        >
          {t("report")}
        </Button>
      </div>
      <Sheet title={t("report")} open={report} onClose={() => setReport(false)}>
        <Textarea
          aria-label={t("comment")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button
          disabled={!note.trim()}
          onClick={() => {
            void api.reportProblem(note);
            setReport(false);
            toast.success(t("reportSent"));
          }}
        >
          {t("sendCorrection")}
        </Button>
      </Sheet>
    </div>
  );
}
function ProductCard({ product: p, reason }: { product: Product; reason: string }) {
  const { t, tr } = useI18n();
  const [facts, setFacts] = useState(false);
  const [why, setWhy] = useState(false);
  const [reminder, setReminder] = useState(false);
  const [date, setDate] = useState("2026-12-05");
  const d = useApi(["demo"], () => api.getDemoState()).data;
  return (
    <div className="mb-3 rounded-xl border p-4">
      <h3 className="font-semibold text-primary">{tr(p.name)}</h3>
      <Button
        variant="link"
        className="h-auto px-0 py-2 text-xs whitespace-normal"
        onClick={() => setWhy(!why)}
      >
        <Info className="size-3" />
        {t("whySeeing")}
      </Button>
      {why && <p className="mb-2 text-xs text-muted-foreground">{reason}</p>}
      <Button variant="outline" size="sm" onClick={() => setFacts(true)}>
        {t("keyFacts")}
      </Button>
      {p.type === "insurance" && (
        <div className="mt-3 space-y-2 text-xs text-cue-compliance">
          <p>{t("insuranceCancel")}</p>
          <p>{t("insurancePay")}</p>
        </div>
      )}
      {d?.productResponses[p.id] ? (
        <p className="mt-3 text-xs text-accent">
          {d.productResponses[p.id] === "interested"
            ? t("interested")
            : d.productResponses[p.id] === "later"
              ? t("remindLater") + " · " + d.reminders[p.id]
              : t("notInterested")}
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1">
          <Button size="sm" onClick={() => void api.respondProduct(p.id, "interested")}>
            {t("interested")}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setReminder(true)}>
            {t("remindLater")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void api.respondProduct(p.id, "declined")}
          >
            {t("notInterested")}
          </Button>
        </div>
      )}
      <Sheet
        title={tr(p.name) + " · " + t("keyFacts")}
        open={facts}
        onClose={() => setFacts(false)}
      >
        <p className="text-sm leading-relaxed">{tr(p.facts)}</p>
        {p.type === "insurance" && (
          <>
            <p>{t("insuranceCancel")}</p>
            <p>{t("insurancePay")}</p>
          </>
        )}
      </Sheet>
      <Sheet title={t("remindLater")} open={reminder} onClose={() => setReminder(false)}>
        <Input
          aria-label={t("endDate")}
          type="date"
          min="2026-11-29"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <Button
          disabled={!date || date <= "2026-11-28"}
          onClick={() => {
            void api.respondProduct(p.id, "later", date);
            setReminder(false);
          }}
        >
          {t("save")}
        </Button>
      </Sheet>
    </div>
  );
}
function PilotInvitation({ id, onOpen }: { id: string; onOpen: () => void }) {
  const { t, tr } = useI18n();
  const [checked, setChecked] = useState(false);
  const [facts, setFacts] = useState(false);
  const p = useApi(["pilots"], () => api.listPilots()).data?.find((x) => x.id === id);
  if (!p) return null;
  return (
    <div className="rounded-xl border border-accent bg-accent-soft p-4">
      <GraduationCap className="mb-2 size-6 text-accent" />
      <h3 className="font-semibold">{t("pilotTry")}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("endDate")} · {p.endDate}
      </p>
      <Button variant="link" className="px-0" onClick={() => setFacts(true)}>
        {t("keyFacts")}
      </Button>
      {p.joined ? (
        <Button className="w-full" onClick={onOpen}>
          {t("openPlanner")}
        </Button>
      ) : (
        <>
          <CheckRow label={t("pilotOptIn")} checked={checked} onChange={setChecked} />
          <Button
            className="w-full"
            disabled={!checked}
            onClick={() => void api.joinPilot(id).then(onOpen)}
          >
            {t("pilotJoin")}
          </Button>
          <Button variant="link" className="w-full" onClick={() => void api.declinePilot()}>
            {t("notNow")}
          </Button>
        </>
      )}
      <Sheet title={t("keyFacts")} open={facts} onClose={() => setFacts(false)}>
        <p>{tr(p.facts)}</p>
      </Sheet>
    </div>
  );
}
function PilotPlanner() {
  const { t } = useI18n();
  const [amount, setAmount] = useState(60000);
  const [months, setMonths] = useState(6);
  const [positive, setPositive] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const p = useApi(["pilots"], () => api.listPilots()).data?.find((x) => x.joined);
  if (!p) return <p className="text-sm text-muted-foreground">{t("pilotOptIn")}</p>;
  return (
    <div className="space-y-5">
      <Badge tone="amber">{t("pilotEarly")}</Badge>
      <GraduationCap className="size-10 text-accent" />
      <h1 className="text-xl font-semibold text-primary">{t("pilotTry")}</h1>
      <Field label={t("tuition")}>
        <Input
          type="number"
          min="0"
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
        />
      </Field>
      <Field label={t("months")}>
        <Input
          type="number"
          min="1"
          max="120"
          value={months}
          onChange={(e) => setMonths(Number(e.target.value))}
        />
      </Field>
      <div className="border-y py-5">
        <p className="text-xs text-muted-foreground">{t("monthly")}</p>
        <p className="mt-2 text-3xl font-semibold text-accent">
          ฿{monthlyTuition(amount, months).toLocaleString("en", { maximumFractionDigits: 2 })}
        </p>
      </div>
      <h2 className="font-semibold">{t("feedback")}</h2>
      <div className="flex gap-2">
        <Button
          variant={positive === true ? "default" : "outline"}
          size="icon"
          title="👍"
          onClick={() => setPositive(true)}
        >
          <ThumbsUp className="size-5" />
        </Button>
        <Button
          variant={positive === false ? "default" : "outline"}
          size="icon"
          title="👎"
          onClick={() => setPositive(false)}
        >
          <ThumbsDown className="size-5" />
        </Button>
      </div>
      <Textarea
        aria-label={t("comment")}
        placeholder={t("comment")}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      <Button
        className="w-full"
        disabled={positive === null || sent}
        onClick={() => {
          if (positive !== null) void api.pilotFeedback(p.id, positive, comment);
          setSent(true);
        }}
      >
        {sent ? t("feedbackSent") : t("sendFeedback")}
      </Button>
      <Button variant="outline" className="w-full" onClick={() => void api.leavePilot(p.id)}>
        {t("leavePilot")}
      </Button>
    </div>
  );
}
