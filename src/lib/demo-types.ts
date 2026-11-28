import type { L } from "./api";
export interface Product {
  id: string;
  name: L;
  type: "savings" | "credit" | "insurance" | "investment" | "benefit";
  offered: boolean;
  facts: L;
}
export interface Signal {
  id: string;
  text: L;
  value: string;
  correct: boolean;
  updated: boolean;
  at: number;
}
export interface CheckItem {
  id: string;
  text: L;
  done: boolean;
  at?: number;
}
export interface HomeCard {
  id: string;
  title: L;
  detail: L;
  productId: string;
}
export interface Consent {
  recording: boolean;
  ai: boolean;
  marketing: boolean;
}
export interface Theme {
  id: string;
  label: L;
  category: string;
  customers: number;
  rms: number;
  drivenByFew?: boolean;
  trend: number[];
  change: number;
  quotes: L[];
  productId: string;
  owner: L;
  status: "Draft" | "Approved" | "Routed" | "Fixed" | "Measured";
  before: number;
  after: number;
}
export interface PilotInput {
  name: string;
  themeId: string;
  risk: "Low" | "Medium" | "High";
  stage: "Staff first" | "Invited cohort";
  credit: boolean;
  excludeVulnerable: boolean;
  capacity: number;
  endDate: string;
  facts: string;
}
export interface PilotResults {
  optInRate: number;
  usage: number;
  positive: number;
  negative: number;
  themeChange: number;
  comments: L[];
}
export interface Audit {
  id: string;
  at: string;
  actor: "AI" | "RM" | "customer" | "system";
  action: L;
  model: string;
  prompt: string;
  rule: string;
  hash: string;
}
export interface GuardEvent {
  id: string;
  at: string;
  type: string;
  detail: L;
  afterCaption?: string;
}
export interface Monitor {
  productId: string;
  complaints: number;
  declined: number;
  corrections: number;
  paused: boolean;
  pending: boolean;
}
export interface AttackResult {
  name: L;
  category: string;
  pass: boolean;
}
export interface DemoState {
  presenterStep?: number;
  wrapWarnings?: string[];
  consent: Consent;
  connection: "idle" | "connecting" | "in_call" | "ended";
  aiOn: boolean;
  signals: Signal[];
  asks: CheckItem[];
  disclosures: CheckItem[];
  reviews: string[];
  homeCards: HomeCard[];
  dismissedCues: Record<string, string>;
  reminders: Record<string, string>;
  productResponses: Record<string, string>;
  invitation: string | null;
  feedback: { pilotId: string; positive: boolean; comment: string }[];
  themes: Theme[];
  batchStep: number;
  batchRunning: boolean;
  guardEvents: GuardEvent[];
  audit: Audit[];
  monitors: Monitor[];
  attacks: AttackResult[];
  tokens: number;
  asrSeconds: number;
  cost: number;
  nbc?: import("./api").NbcItem[];
}
