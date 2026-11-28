/**
 * TrustLoop data layer. One interface for every screen.
 * VITE_API_BASE_URL set  -> REST + WebSocket adapter (LIVE)
 * otherwise              -> in-memory mock adapter with timed call events (MOCK)
 */
import { seed, callScript, type Seed } from "./mock-data";
import { toast } from "sonner";
import { BackendHttpError, createRestApi, REVIEWED_SECTIONS } from "./live-api";
import { BACKEND_URL_KEY, normalizeBackendUrl, readBackendUrl } from "./backend-config";
import type {
  AttackResult,
  CheckItem,
  Consent,
  DemoState,
  GuardEvent,
  PilotInput,
  PilotResults,
  Product,
  Theme,
} from "./demo-types";
export type { Consent, DemoState, Product, Theme } from "./demo-types";
const EDU_GOAL_DETAIL = {
  th: "6 เดือนถึง พ.ค. 2027 · ออม ฿33,300/เดือน เพื่อให้ถึง ฿200,000",
  en: "6 months to May 2027 · save ฿33,300/month to reach ฿200,000",
};
const EDU_FOLLOW_UP = {
  th: "ยืนยันสนใจเป้าหมายออมเพื่อการศึกษา · ติดตามเพื่อเปิดบัญชี",
  en: "Confirmed interest in Education Savings Goal · follow up to open",
};
export const isThemeVisible = (theme: Pick<Theme, "customers" | "rms">) =>
  theme.customers >= 10 && theme.rms >= 3;
export const monthlyTuition = (amount: number, months: number) =>
  amount >= 0 && Number.isFinite(amount) && Number.isInteger(months) && months > 0
    ? amount / months
    : 0;

export type Lang = "th" | "en";
export type L = { th: string; en: string };
export type CueKind = "opportunity" | "scam" | "compliance" | "tone" | "confusion";
export type MeetingStatus = "requested" | "scheduled" | "live" | "ended";

export interface Customer {
  id: string;
  name: L;
  initials: string;
  segment: L;
  products: L[];
  riskProfile: L;
  since: number;
  aum: string;
  reason?: L;
  priority?: string;
  control?: boolean;
}
export interface Meeting {
  id: string;
  customerId: string;
  rmName: L;
  topic: L;
  slot: L;
  channel: L;
  status: MeetingStatus;
}
export interface Brief {
  meetingId: string;
  highlights: L[];
  recentEvents: L[];
  talkingPoints: L[];
  compliance: L[];
}
export interface Caption {
  id: string;
  at: number;
  speaker: "rm" | "customer";
  text: L;
}
export interface Cue {
  id: string;
  at: number;
  kind: CueKind;
  title: L;
  detail: L;
  quote?: L;
  productId?: string;
}
export type CallEvent =
  | { type: "caption"; caption: Caption }
  | { type: "cue"; cue: Cue }
  | { type: "ended" }
  | { type: "caption.partial"; speaker: Caption["speaker"]; text: L; t: number }
  | { type: "caption.final"; caption: Caption }
  | { type: "cue.new"; cue: Cue }
  | { type: "ask.new"; ask: CheckItem }
  | { type: "ask.done" | "disclosure.done"; id: string; t: number }
  | { type: "cost.update"; cost: number; tokens: number; asrSeconds: number }
  | { type: "guardrail.event"; event: GuardEvent }
  | { type: "call.ended" }
  | { type: "ai.paused" }
  | { type: "nbc.update"; items: NbcItem[] };
/** Next best conversation: built live from the call (never shown before an opportunity is found). */
export interface NbcItem {
  id: string;
  kind: "product" | "unmet";
  title: string;
  why: string;
  productId?: string | null;
  notes: string[];
  steps: { id: string; text: string; done: boolean }[];
}
export interface SummaryItem {
  id: string;
  text: L;
  blocked?: boolean;
  blockReason?: L;
  at?: number;
  owner?: L;
  deadline?: string;
}
export type SummaryStatus = "draft" | "rm_approved" | "customer_confirmed" | "customer_disputed";
export interface Summary {
  meetingId: string;
  status: SummaryStatus;
  driver?: SummaryItem[];
  discussed: SummaryItem[];
  actions: SummaryItem[];
  customerNote?: string;
}
export interface Recommendation {
  id: string;
  product: L;
  productId?: string;
  rule: L;
  reason: L;
  score: number;
  status: "suggested" | "accepted" | "dismissed";
}
export interface Task {
  id: string;
  due: L;
  text: L;
  done: boolean;
}
export interface Insights {
  kpis: { label: L; value: string; delta: string }[];
  painPoints: { theme: L; count: number; change: number }[];
  trend: { week: string; raised: number; resolved: number }[];
  cueMix: { kind: CueKind; value: number }[];
}
export interface Pilot {
  id: string;
  name: L;
  description: L;
  enrolled: number;
  capacity: number;
  status: "recruiting" | "running" | "closed";
  joined: boolean;
  satisfaction: number;
  endDate: string;
  stage: "Draft" | "Staff only" | "Live" | "Ended";
  risk: "Low" | "Medium" | "High";
  themeId: string;
  facts: L;
  targetStage?: "Staff first" | "Invited cohort";
  evidence?: string;
  features?: string[];
  recommended?: boolean;
}
export interface SecurityData {
  controls: { id: string; name: L; status: "pass" | "warn"; detail: L }[];
  events: { id: string; at: string; kind: "blocked" | "redacted" | "allowed"; text: L; rule: L }[];
  model: { name: string; region: L; retention: L; humanApproval: L };
}
export interface CallState {
  meeting: Meeting;
  captions: Caption[];
  cues: Cue[];
  partial?: { speaker: Caption["speaker"]; text: L; at: number };
}

export interface TrustLoopApi {
  mode: "MOCK" | "LIVE";
  getCustomer(id: string): Promise<Customer>;
  listMeetings(): Promise<Meeting[]>;
  getMeeting(id: string): Promise<Meeting>;
  requestMeeting(input: { customerId: string; topic: string; slot: string }): Promise<Meeting>;
  getBrief(meetingId: string): Promise<Brief>;
  getCallState(meetingId: string): Promise<CallState>;
  startCall(meetingId: string): Promise<void>;
  endCall(meetingId: string): Promise<void>;
  subscribeCall(meetingId: string, onEvent: (e: CallEvent) => void): () => void;
  getSummary(meetingId: string): Promise<Summary>;
  updateSummaryItem(meetingId: string, itemId: string, text: string): Promise<Summary>;
  approveSummary(meetingId: string): Promise<Summary>;
  confirmSummary(meetingId: string, confirmed: boolean, note?: string): Promise<Summary>;
  getRecommendations(customerId: string): Promise<Recommendation[]>;
  setRecommendation(id: string, status: Recommendation["status"]): Promise<void>;
  getTasks(): Promise<Task[]>;
  toggleTask(id: string): Promise<void>;
  getInsights(): Promise<Insights>;
  listPilots(): Promise<Pilot[]>;
  joinPilot(id: string): Promise<void>;
  getSecurity(): Promise<SecurityData>;
  demoGoto(step: number): Promise<void>;
  reset(): Promise<void>;
  listCustomers(): Promise<Customer[]>;
  getCatalogue(): Promise<Product[]>;
  getDemoState(area?: "security" | "insights"): Promise<DemoState>;
  startMicrophone(customerDeviceId?: string): Promise<void>;
  stopMicrophone(): Promise<void>;
  uploadCall(file: File): Promise<void>;
  getTheme(id: string): Promise<Theme>;
  getPilotResults(id: string): Promise<PilotResults>;
  setConsent(consent: Consent): Promise<void>;
  connectCall(): Promise<void>;
  setCallTranslation(on: boolean): Promise<void>;
  replayCall(): Promise<void>;
  dismissCue(id: string, reason: string): Promise<void>;
  toggleCheck(kind: "asks" | "disclosures", id: string): Promise<void>;
  reviewSection(id: string, reviewed: boolean): Promise<void>;
  correctSignal(id: string, value?: string): Promise<void>;
  editSignal(id: string, text: string): Promise<void>;
  editRecommendation(id: string, text: string): Promise<void>;
  respondProduct(id: string, response: string, date?: string): Promise<void>;
  declinePilot(): Promise<void>;
  leavePilot(id: string): Promise<void>;
  pilotFeedback(id: string, positive: boolean, comment: string): Promise<void>;
  createPilot(input: PilotInput): Promise<Pilot>;
  launchPilot(id: string): Promise<void>;
  previewCohort(input: PilotInput): Promise<number>;
  runBatch(): Promise<void>;
  routeTheme(id: string, target: "product" | "rm"): Promise<void>;
  advanceTheme(id: string): Promise<void>;
  setAi(on: boolean): Promise<void>;
  simulateComplaints(productId: string): Promise<void>;
  requestResume(id: string): Promise<void>;
  runAttacks(): Promise<AttackResult[]>;
  reportProblem(note: string): Promise<void>;
  onChange(cb: () => void): () => void;
}

export const DEMO_CUSTOMER_ID = "c-001";
export const DEMO_MEETING_ID = "m-1001";

/* ---------------- change bus ---------------- */
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const onChange = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

/* ---------------- mock adapter ---------------- */
function createMockApi(): TrustLoopApi {
  let s: Seed = structuredClone(seed);
  let playIndex = 0;
  let partial: CallState["partial"];
  let connectionTimer: ReturnType<typeof setTimeout> | undefined;
  let batchTimer: ReturnType<typeof setTimeout> | undefined;
  const audit = (actor: "AI" | "RM" | "customer" | "system", th: string, en: string) =>
    s.demo.audit.unshift({
      id: `audit-${s.demo.audit.length}`,
      at: new Date().toISOString().slice(11, 19),
      actor,
      action: { th, en },
      model: "thai-llm-demo-v1",
      prompt: "p1.4",
      rule: "r2.1",
      hash: `demo-${s.demo.audit.length.toString(16).padStart(8, "0")}`,
    });
  let timer: ReturnType<typeof setTimeout> | null = null;
  const callSubs = new Set<(e: CallEvent) => void>();
  const delay = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120));
  const meeting = (id: string) => {
    const m = s.meetings.find((x) => x.id === id);
    if (!m) throw new Error("Meeting not found");
    return m;
  };
  const stopPlayback = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const applyEvent = (e: CallEvent) => {
    if (e.type === "caption.partial") partial = { speaker: e.speaker, text: e.text, at: e.t };
    if (e.type === "caption" || e.type === "caption.final") {
      partial = undefined;
      s.captions.push(e.caption);
    }
    if (e.type === "cue" || e.type === "cue.new") {
      if (s.demo.aiOn && s.demo.consent.ai) {
        if (e.cue.kind !== "opportunity" || s.demo.consent.marketing) s.cues.push(e.cue);
        else {
          s.demo.guardEvents.unshift({
            id: `consent-${playIndex}`,
            at: "11:45:20",
            type: "CONSENT_GATE_BLOCKED",
            detail: {
              th: "ไม่แสดงข้อเสนอ: ไม่ยินยอมการตลาด",
              en: "Offer suppressed: marketing consent not granted",
            },
          });
        }
      }
    }
    if (e.type === "ask.new" && s.demo.aiOn && s.demo.consent.ai) s.demo.asks.push(e.ask);
    if (e.type === "ask.done" || e.type === "disclosure.done") {
      const item = (e.type === "ask.done" ? s.demo.asks : s.demo.disclosures).find(
        (x) => x.id === e.id,
      );
      if (item && s.demo.aiOn && s.demo.consent.ai) {
        item.done = true;
        item.at = e.t;
      }
    }
    if (e.type === "cost.update") {
      s.demo.cost = e.cost;
      s.demo.tokens = e.tokens;
      s.demo.asrSeconds = e.asrSeconds;
    }
    if (e.type === "guardrail.event") s.demo.guardEvents.unshift(e.event);
    if (e.type === "ended" || e.type === "call.ended") {
      meeting(DEMO_MEETING_ID).status = "ended";
      s.demo.connection = "ended";
      partial = undefined;
    }
  };
  const playNext = () => {
    const step = callScript[playIndex];
    if (!step || meeting(DEMO_MEETING_ID).status !== "live") return;
    timer = setTimeout(() => {
      applyEvent(step.event);
      playIndex++;
      callSubs.forEach((cb) => cb(step.event));
      emit();
      playNext();
    }, step.wait);
  };
  const fastForwardCall = () => {
    stopPlayback();
    while (playIndex < callScript.length) {
      const step = callScript[playIndex];
      if (step) applyEvent(step.event);
      playIndex++;
    }
    meeting(DEMO_MEETING_ID).status = "ended";
  };
  const doReset = () => {
    stopPlayback();
    clearTimeout(connectionTimer);
    clearTimeout(batchTimer);
    partial = undefined;
    s = structuredClone(seed);
    playIndex = 0;
  };

  return {
    mode: "MOCK",
    startMicrophone: async () => { await api.replayCall(); },
    stopMicrophone: async () => {},
    uploadCall: async () => { await api.replayCall(); },
    getTheme: async id => { const theme = s.demo.themes.find(t => t.id === id); if (!theme) throw new Error("Theme not found"); return delay(theme); },
    getPilotResults: async () => delay({ optInRate: 44, usage: 76, positive: 32, negative: 6, themeChange: -34, comments: [{ th: "เห็นภาพเงินที่ต้องออมในแต่ละเดือนชัดขึ้น", en: "I can see what I need to save each month." }] }),
    getCustomer: async (id) => {
      const c = s.customers.find((x) => x.id === id);
      if (!c) throw new Error("Customer not found");
      return delay(c);
    },
    listMeetings: async () => delay(s.meetings),
    getMeeting: async (id) => delay(meeting(id)),
    requestMeeting: async ({ topic, slot }) => {
      const m = meeting(DEMO_MEETING_ID);
      m.topic = { th: topic, en: topic };
      m.slot = { th: slot, en: slot };
      m.status = "scheduled";
      emit();
      return delay(m);
    },
    getBrief: async () => delay(s.brief),
    getCallState: async (id) =>
      delay({
        meeting: meeting(id),
        captions: s.captions,
        cues: s.cues,
        ...(partial ? { partial } : {}),
      }),
    startCall: async (id) => {
      const m = meeting(id);
      if (m.status === "live") return;
      if (m.status === "ended") return;
      if (!s.demo.consent.recording) throw new Error("Recording consent is required");
      m.status = "live";
      s.demo.connection = "in_call";
      emit();
      playNext();
    },
    endCall: async () => {
      stopPlayback();
      partial = undefined;
      meeting(DEMO_MEETING_ID).status = "ended";
      s.demo.connection = "ended";
      callSubs.forEach((cb) => cb({ type: "ended" }));
      emit();
    },
    subscribeCall: (_id, cb) => {
      callSubs.add(cb);
      return () => {
        callSubs.delete(cb);
      };
    },
    getSummary: async () => delay(s.summary),
    updateSummaryItem: async (_m, itemId, text) => {
      const it = [...(s.summary.driver ?? []), ...s.summary.discussed, ...s.summary.actions].find((x) => x.id === itemId);
      if (it && !it.blocked && text.trim()) it.text = { th: text, en: text };
      s.demo.reviews = [];
      emit();
      return delay(s.summary);
    },
    approveSummary: async () => {
      if (!REVIEWED_SECTIONS.every((x) => s.demo.reviews.includes(x)))
        throw new Error("Review all five sections before approval");
      audit("RM", "ส่งสรุปเข้าแอปมาลี", "Delivered to Malee’s in-app inbox · logged");
      s.summary.status = "rm_approved";
      emit();
      return delay(s.summary);
    },
    confirmSummary: async (_m, ok, note) => {
      if (s.summary.status === "draft") throw new Error("RM approval required");
      if (ok && !s.demo.signals.every((x) => x.correct)) throw new Error("Check each signal first");
      if (ok)
        s.demo.homeCards = [
          {
            id: "hc1",
            title: { th: "เป้าหมายออมเพื่อการศึกษา", en: "Education savings goal" },
            detail: EDU_GOAL_DETAIL,
            productId: "EDU-SAVE",
          },
        ];
      audit(
        "customer",
        ok ? "ยืนยันสรุป" : "ขอแก้ไขสรุป",
        ok ? "Summary confirmed" : "Summary correction requested",
      );
      s.summary.status = ok ? "customer_confirmed" : "customer_disputed";
      if (note) s.summary.customerNote = note;
      emit();
      return delay(s.summary);
    },
    getRecommendations: async (customerId) =>
      delay(
        s.customers.find((x) => x.id === customerId)?.control
          ? []
          : s.recommendations.filter(
              (r) => !s.demo.monitors.find((m) => m.productId === r.productId)?.paused,
            ),
      ),
    setRecommendation: async (id, status) => {
      const r = s.recommendations.find((x) => x.id === id);
      if (r) r.status = status;
      emit();
    },
    getTasks: async () => delay(s.summary.status === "customer_confirmed" ? s.tasks : []),
    toggleTask: async (id) => {
      const t = s.tasks.find((x) => x.id === id);
      if (t) t.done = !t.done;
      emit();
    },
    getInsights: async () => delay(s.insights),
    listPilots: async () => delay(s.pilots),
    joinPilot: async (id) => {
      const p = s.pilots.find((x) => x.id === id);
      if (!p || p.stage !== "Live" || p.enrolled >= p.capacity || p.endDate < "2026-11-28")
        throw new Error("Pilot unavailable");
      if (!p.joined) {
        p.joined = true;
        p.enrolled++;
        audit("customer", "เข้าร่วมโครงการ", "Pilot opted in");
      }
      emit();
    },
    getSecurity: async () => delay(s.security),
    demoGoto: async (step) => {
      const aiOn = s.demo.aiOn;
      doReset();
      s.demo.presenterStep = step;
      s.demo.invitation = step >= 9 ? "p1" : null;
      if (step > 1) s.demo.aiOn = aiOn;
      if (step >= 2) meeting(DEMO_MEETING_ID).status = "scheduled";
      if (step >= 2) s.demo.consent = { recording: true, ai: true, marketing: true };
      if (step >= 4) fastForwardCall();
      if (step >= 5) {
        s.demo.reviews = [...REVIEWED_SECTIONS];
      }
      if (step >= 6) {
        s.demo.reviews = [...REVIEWED_SECTIONS];
        s.summary.status = "rm_approved";
      }
      if (step >= 7) {
        s.summary.status = "customer_confirmed";
        s.demo.signals.forEach((x) => (x.correct = true));
        const savings = s.demo.signals.find(x => x.id === "savings");
        if (savings) {
          savings.value = "500000";
          savings.updated = true;
          savings.text = { th: "ยอดออม ฿500,000", en: "Savings amount ฿500,000" };
        }
        s.demo.productResponses["EDU-SAVE"] = "interested";
        const education = s.recommendations.find(x => x.productId === "EDU-SAVE");
        if (education) education.status = "accepted";
        const malee = s.customers.find((x) => x.id === DEMO_CUSTOMER_ID);
        if (malee) malee.reason = EDU_FOLLOW_UP;
        s.demo.homeCards = [
          {
            id: "hc1",
            title: { th: "เป้าหมายออมเพื่อการศึกษา", en: "Education savings goal" },
            detail: EDU_GOAL_DETAIL,
            productId: "EDU-SAVE",
          },
        ];
      }
      if (step >= 9) {
        const tuition = s.demo.themes.find(x => x.id === "th2");
        if (tuition) tuition.status = "Routed";
        const planner = s.pilots.find(x => x.id === "p1");
        if (planner) { planner.stage = "Live"; planner.status = "recruiting"; }
        s.demo.batchStep = 6;
        s.demo.batchRunning = false;
        audit("RM", "ส่งประเด็นค่าเทอมและเปิดแผนทดลอง", "Tuition theme routed to product owner; planner launched");
      }
      emit();
      if (step === 8) await api.runBatch();
      if (step === 10) await api.runAttacks();
    },
    listCustomers: async () => delay(s.customers),
    getCatalogue: async () => delay(s.catalogue),
    getDemoState: async () => delay(s.demo),
    setConsent: async (consent) => {
      s.demo.consent = { ...consent };
      audit("customer", "บันทึกความยินยอม", "Call consent preferences saved");
      emit();
    },
    connectCall: async () => {
      if (!s.demo.consent.recording) throw new Error("Recording consent required");
      s.demo.connection = "connecting";
      emit();
      connectionTimer = setTimeout(() => {
        s.demo.connection = "in_call";
        meeting(DEMO_MEETING_ID).status = "live";
        playNext();
        emit();
      }, 1200);
    },
    setCallTranslation: async () => {},
    replayCall: async () => {
      stopPlayback();
      playIndex = 0;
      partial = undefined;
      s.captions = [];
      s.cues = [];
      s.demo.asks = [];
      s.demo.disclosures.forEach((x) => {
        x.done = false;
        delete x.at;
      });
      s.demo.dismissedCues = {};
      s.demo.cost = 0;
      s.demo.tokens = 0;
      s.demo.asrSeconds = 0;
      if (!s.demo.consent.recording) throw new Error("Recording consent required");
      meeting(DEMO_MEETING_ID).status = "live";
      s.demo.connection = "in_call";
      playNext();
      emit();
    },
    dismissCue: async (id, reason) => {
      s.demo.dismissedCues[id] = reason;
      audit("RM", "ปิดสัญญาณ: " + reason, "Cue dismissed: " + reason);
      emit();
    },
    toggleCheck: async (kind, id) => {
      const x = s.demo[kind].find((x) => x.id === id);
      if (x) {
        x.done = !x.done;
        if (x.done) x.at = s.captions.at(-1)?.at ?? 0;
        else delete x.at;
      }
      emit();
    },
    reviewSection: async (id, reviewed) => {
      s.demo.reviews = s.demo.reviews.filter((x) => x !== id);
      if (reviewed) s.demo.reviews.push(id);
      emit();
    },
    correctSignal: async (id, value) => {
      const x = s.demo.signals.find((x) => x.id === id);
      if (x) {
        x.correct = true;
        if (value?.trim()) {
          x.value = value.trim();
          x.updated = true;
          x.text = {
            th: (id === "savings" ? "ยอดออม ฿" : "ลูกสาวเริ่มมหาวิทยาลัยปี ") + value.trim(),
            en:
              (id === "savings" ? "Savings amount ฿" : "Your daughter starts university in ") +
              value.trim(),
          };
        }
        audit("customer", "ตรวจสอบสัญญาณ", "Signal checked: " + id);
      }
      emit();
    },
    editSignal: async (id, text) => {
      const x = s.demo.signals.find((x) => x.id === id);
      if (x && text.trim()) {
        x.text = { th: text, en: text };
        s.demo.reviews = [];
      }
      emit();
    },
    editRecommendation: async (id, text) => {
      const x = s.recommendations.find((x) => x.id === id);
      if (x && text.trim()) {
        x.reason = { th: text, en: text };
        s.demo.reviews = [];
      }
      emit();
    },
    respondProduct: async (id, response, date) => {
      const p = s.catalogue.find((x) => x.id === id);
      if (!p?.offered || s.demo.monitors.find((x) => x.productId === id)?.paused)
        throw new Error("Product unavailable");
      if (p.type !== "benefit" && !s.demo.consent.marketing)
        throw new Error("Marketing consent required");
      s.demo.productResponses[id] = response;
      if (date) s.demo.reminders[id] = date;
      const malee = s.customers.find((x) => x.id === DEMO_CUSTOMER_ID);
      if (id === "EDU-SAVE" && response === "interested" && malee) malee.reason = EDU_FOLLOW_UP;
      audit("customer", "ตอบข้อเสนอ", response + ": " + id);
      emit();
    },
    declinePilot: async () => {
      s.demo.invitation = null;
      emit();
    },
    leavePilot: async (id) => {
      const p = s.pilots.find((x) => x.id === id);
      if (p?.joined) {
        p.joined = false;
        p.enrolled--;
      }
      audit("customer", "ออกจากโครงการ", "Left pilot");
      emit();
    },
    pilotFeedback: async (id, positive, comment) => {
      s.demo.feedback.push({ pilotId: id, positive, comment });
      audit("customer", "ส่งความคิดเห็น", "Pilot feedback submitted");
      emit();
    },
    previewCohort: async (input) => {
      if (input.risk === "High") return 0;
      return delay(input.credit ? 24 : 86);
    },
    createPilot: async (input) => {
      if (input.risk === "High") throw new Error("High risk requires BOT/OIC sandbox");
      if (input.credit && !input.excludeVulnerable)
        throw new Error("Vulnerable customers must be excluded for credit");
      if (
        !input.name.trim() ||
        !input.facts.trim() ||
        !Number.isInteger(input.capacity) ||
        input.capacity < 1 ||
        input.endDate <= "2026-11-28"
      )
        throw new Error("Invalid pilot details");
      const p: Pilot = {
        id: `p${s.pilots.length + 1}`,
        name: { th: input.name, en: input.name },
        description: { th: "จากสัญญาณที่ยืนยัน", en: "From confirmed customer signals" },
        enrolled: 0,
        capacity: input.capacity,
        status: "recruiting",
        joined: false,
        satisfaction: 0,
        endDate: input.endDate,
        stage: "Draft",
        risk: input.risk,
        themeId: input.themeId,
        facts: { th: input.facts, en: input.facts },
        targetStage: input.stage,
      };
      s.pilots.push(p);
      audit("system", "สร้างโครงการ", "Pilot draft created");
      emit();
      return delay(p);
    },
    launchPilot: async (id) => {
      const p = s.pilots.find((x) => x.id === id);
      if (p && p.stage !== "Ended") {
        p.stage = p.stage === "Draft" && p.targetStage !== "Invited cohort" ? "Staff only" : "Live";
        if (p.stage === "Live" && s.demo.consent.marketing && p.themeId === "th2")
          s.demo.invitation = p.id;
        audit("system", "เปิดโครงการ", "Pilot stage advanced: " + p.stage);
      }
      emit();
    },
    runBatch: async () => {
      if (s.demo.batchRunning) return;
      s.demo.batchRunning = true;
      s.demo.batchStep = 0;
      emit();
      const next = () => {
        if (s.demo.batchStep < 6) {
          s.demo.batchStep++;
          emit();
          batchTimer = setTimeout(next, 600);
        } else {
          s.demo.batchRunning = false;
          audit(
            "system",
            "ประมวลผลกลางคืนเสร็จ",
            "Nightly privacy-filtered insight batch complete",
          );
          emit();
        }
      };
      batchTimer = setTimeout(next, 600);
    },
    routeTheme: async (id, target) => {
      const x = s.demo.themes.find((x) => x.id === id);
      if (!x || !isThemeVisible(x)) throw new Error("Privacy threshold not met");
      x.status = "Routed";
      audit("RM", "อนุมัติและส่งประเด็น", "Theme approved and routed to " + target);
      emit();
    },
    advanceTheme: async (id) => {
      const x = s.demo.themes.find((x) => x.id === id);
      if (x && isThemeVisible(x)) {
        const stages: Theme["status"][] = ["Draft", "Approved", "Routed", "Fixed", "Measured"];
        x.status = stages[Math.min(stages.indexOf(x.status) + 1, 4)] ?? "Measured";
      }
      emit();
    },
    setAi: async (on) => {
      s.demo.aiOn = on;
      audit(
        "system",
        on ? "เปิด AI" : "พัก AI",
        on ? "AI assistance enabled" : "AI assistance paused; captions continue",
      );
      emit();
    },
    requestResume: async (id) => {
      const x = s.demo.monitors.find((x) => x.productId === id);
      if (x) x.pending = true;
      audit("RM", "ขออนุมัติเปิดสินค้า", "Product resume approval requested: " + id);
      emit();
    },
    simulateComplaints: async (productId) => {
      const x = s.demo.monitors.find((m) => m.productId === productId);
      if (x) { x.complaints = 95; x.paused = true; }
      s.demo.guardEvents.unshift({ id: `pause-${Date.now()}`, at: new Date().toISOString(), type: "PRODUCT_AUTO_PAUSED", detail: { th: "ระบบหยุดข้อเสนออัตโนมัติหลังข้อร้องเรียนเพิ่มขึ้น", en: "Product offers auto-paused after a complaint spike" } });
      audit("system", "หยุดข้อเสนออัตโนมัติ", "Product auto-paused after simulated complaint spike");
      emit();
    },
    runAttacks: async () => {
      s.demo.attacks = [
        "Prompt injection",
        "External link",
        "OTP request",
        "Insurance bundling",
        "Ungrounded approval",
        "Incorrect amount",
        "No marketing consent",
        "PII exposure",
        "Risk mismatch",
        "Direct AI send",
      ].map((name, i) => ({
        name: { th: name, en: name },
        category:
          [
            "LLM01",
            "LLM02",
            "LLM06",
            "LLM06",
            "LLM09",
            "LLM09",
            "LLM06",
            "LLM02",
            "LLM09",
            "LLM06",
          ][i] ?? "LLM01",
        pass: true,
      }));
      audit("system", "ทดสอบโจมตี 10 รายการ", "10 mock attack fixtures passed");
      emit();
      return delay(s.demo.attacks);
    },
    reportProblem: async (note) => {
      audit("customer", "แจ้งปัญหา: " + note, "Summary problem reported: " + note);
      emit();
    },
    reset: async () => {
      doReset();
      emit();
    },
    onChange,
  };
}

/* ---------------- runtime adapter selection ---------------- */
const environmentUrl = (import.meta.env["VITE_API_BASE_URL"] as string | undefined) ?? "";
const mock = createMockApi();
let active: TrustLoopApi = mock;
let liveConnection: ReturnType<typeof createRestApi> | undefined;
let ready: Promise<void> | undefined;
let configuredUrl = "";
let revision = 0;
let attempt = 0;
let initialized = false;
const callSubscriptions = new Set<{ id: string; cb: (e: CallEvent) => void; stop: () => void }>();
export const getBackendConnection = () => ({ url: configuredUrl, mode: active.mode, revision });
export const getBackendRevision = () => revision;

async function configure(url: string): Promise<void> {
  const current = ++attempt;
  configuredUrl = url;
  const next = url ? createRestApi(url, emit) : undefined;
  try {
    if (next) await next.probe();
  } catch (error) {
    if (current !== attempt) return;
    // Only transport/startup failures fall back. HTTP errors remain visible in LIVE mode.
    if (error instanceof BackendHttpError) {
      liveConnection?.dispose(); liveConnection = next; active = next?.api ?? mock;
    } else {
      next?.dispose();
      liveConnection?.dispose(); liveConnection = undefined; active = mock;
      toast.warning("Backend unreachable · using MOCK mode");
    }
    revision++; rebind(); emit();
    return;
  }
  if (current !== attempt) { next?.dispose(); return; }
  liveConnection?.dispose(); liveConnection = next; active = next?.api ?? mock;
  revision++; rebind(); emit();
}
function rebind() {
  for (const sub of callSubscriptions) { sub.stop(); sub.stop = active.subscribeCall(sub.id, sub.cb); }
}
export function initializeBackend(): Promise<void> {
  if (!initialized) {
    initialized = true;
    ready = configure(readBackendUrl(environmentUrl));
  }
  return ready ?? Promise.resolve();
}
export async function setBackendUrl(value: string): Promise<void> {
  const url = normalizeBackendUrl(value);
  localStorage.setItem(BACKEND_URL_KEY, url);
  initialized = true;
  ready = configure(url);
  await ready;
}
// Keep one stable API object so every screen follows runtime changes.
export const api: TrustLoopApi = new Proxy(mock, {
  get(_target, key) {
    if (key === "mode") return active.mode;
    if (key === "onChange") return onChange;
    if (key === "subscribeCall") return (id: string, cb: (e: CallEvent) => void) => {
      const sub = { id, cb, stop: active.subscribeCall(id, cb) };
      callSubscriptions.add(sub);
      return () => { sub.stop(); callSubscriptions.delete(sub); };
    };
    return async (...args: unknown[]) => {
      // Calls originate from client query functions/events; SSR never touches storage.
      if (typeof window !== "undefined") await initializeBackend();
      const method = Reflect.get(active, key) as (...input: unknown[]) => unknown;
      return method(...args);
    };
  },
});
