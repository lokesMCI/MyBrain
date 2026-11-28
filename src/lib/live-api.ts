import { toast } from 'sonner';
import type { TrustLoopApi, Customer, Meeting, Brief, Summary, Recommendation, Task, Product, DemoState, CallState, CallEvent, Insights, Pilot, SecurityData, Consent, Lang } from './api';
import type { Theme, Monitor, GuardEvent, Audit, AttackResult, PilotInput } from './demo-types';
import { normalizeCallEvent } from './live-events';
import { captureCallAudio } from './call-audio';

export const REVIEWED_SECTIONS = ['driver', 'discussed', 'plan', 'signals', 'products'] as const;
type Home = Partial<DemoState> & { customer: Customer; catalogue?: Product[]; recommendations?: Recommendation[]; meetings?: Meeting[] };
type Today = { customers: Customer[]; meetings?: Meeting[]; tasks?: Task[] };
type LiveBrief = Brief & Partial<DemoState> & { recommendations?: Recommendation[]; catalogue?: Product[]; meeting?: Meeting };
type Wire = any;
const obj = (v: unknown): Wire => v && typeof v === 'object' ? v as Wire : {};
const arr = (v: unknown): Wire[] => Array.isArray(v) ? v : [];
const s = (v: unknown) => typeof v === 'string' ? v : '';
const bilingual = (en: unknown, th?: unknown) => ({ en: s(en), th: s(th) || s(en) });
const customerIdForWire = (id: string) => id === 'c-001' ? 'c1' : id;
const customerFromWire = (c: Wire): Customer => ({ id: s(c.id), name: bilingual(c.name, c.name_th), initials: s(c.name).split(/\s+/).map(x => x[0]).join('').slice(0, 2), segment: bilingual(c.segment || 'retail'), products: [], riskProfile: bilingual(c.risk_profile || 'moderate'), since: 2024, aum: '', ...(c.reasons?.length ? { reason: bilingual(c.reasons.join(' · ')) } : {}), ...(c.priority == null ? {} : { priority: String(c.priority) }), control: Boolean(c.controlGroup) });
const itemFromWire = (v: unknown, i = 0): import('./api').SummaryItem => { const x = obj(v); return { id: s(x.id || x.lineId || x.signalId || `item-${i}`), text: bilingual(x.text || x.value || x), ...(x.owner ? { owner: bilingual(x.owner) } : {}), ...(x.due ? { deadline: s(x.due) } : {}) }; };
const themeFromWire = (v: unknown): Theme => { const x = obj(v); const trend = arr(x.trend).map(t => Number(t.customers || 0)); return { id: s(x.id), label: bilingual(x.label, x.label_th), category: s(x.botCategory), customers: Number(x.customers || 0), rms: Number(x.rms || 0), drivenByFew: Boolean(x.drivenByFewRms), trend, change: Number(x.spike?.growthPct || 0), quotes: arr(x.examples).map(q => bilingual(q.text || q)), productId: s(x.card?.linkedProduct), owner: bilingual(x.card?.owner), status: x.card?.status || 'Draft', before: Number(x.beforeAfter?.before || 0), after: Number(x.beforeAfter?.after || 0) }; };
const pilotFromWire = (v: unknown): Pilot => { const x = obj(v); const stage = s(x.stage).toLowerCase(); return { id: s(x.id), name: bilingual(x.name, x.name_th), description: bilingual(x.description || x.keyFacts || x.productType), evidence: s(x.evidence), features: arr(x.features).map(s), recommended: x.status === 'Recommended', enrolled: Number(x.joined || 0), capacity: Number(x.maxParticipants || 0), status: stage === 'ended' ? 'closed' : stage === 'invited' || x.status === 'Live' ? 'running' : 'recruiting', joined: Boolean(x.customerJoined), satisfaction: 0, endDate: s(x.endDate), stage: stage === 'staff' ? 'Staff only' : stage === 'invited' || x.status === 'Live' ? 'Live' : 'Draft', risk: (s(x.riskLevel).toLowerCase() === 'high' ? 'High' : s(x.riskLevel).toLowerCase() === 'medium' ? 'Medium' : 'Low'), themeId: s(x.themeId), facts: bilingual(x.keyFacts || ''), targetStage: x.stage === 'staff' ? 'Staff first' : 'Invited cohort' }; };
const pilotPayload = (i: PilotInput) => ({ name: i.name, themeId: i.themeId, riskLevel: i.risk.toLowerCase(), productType: i.credit ? 'credit' : 'feature', stage: i.stage === 'Staff first' ? 'staff' : 'invited', cohortRules: { excludeVulnerable: i.excludeVulnerable, marketingConsent: true }, maxParticipants: i.capacity, endDate: i.endDate, keyFacts: i.facts });
export class BackendHttpError extends Error {}

export function createRestApi(root: string, emit: () => void) {
  const customerId = 'c1';
  const rmId = 'rm1';
  let sessionId = '';
  let callTranslation = true;
  let summaryId = '';
  let home: Home | undefined;
  let today: Today | undefined;
  let summary: Summary = { meetingId: '', status: 'draft', discussed: [], actions: [] };
  let meeting: Meeting = { id: '', customerId, rmName: bilingual('Nok'), topic: bilingual(''), slot: bilingual(''), channel: bilingual('In-app call'), status: 'requested' };
  let captions: CallState['captions'] = [];
  let cues: CallState['cues'] = [];
  let partial: CallState['partial'];
  let catalogue: Product[] = [];
  let recommendations: Recommendation[] = [];
  const d: DemoState = { consent: { recording: false, ai: false, marketing: false }, connection: 'idle', aiOn: true, signals: [], asks: [], disclosures: [], reviews: [], homeCards: [], dismissedCues: {}, reminders: {}, productResponses: {}, invitation: null, feedback: [], themes: [], batchStep: 0, batchRunning: false, guardEvents: [], audit: [], monitors: [], attacks: [], tokens: 0, asrSeconds: 0, cost: 0 };
  let socket: WebSocket | undefined;
  let socketReady: Promise<WebSocket> | undefined;
  let stopAudio: (() => void) | undefined;
  let batch: EventSource | undefined;
  let admin: WebSocket | undefined;
  let disposed = false;
  let draftRequest: Promise<Summary> | undefined;
  let previewDraft: { key: string; pilot: Pilot } | undefined;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  const subscribers = new Set<(e: CallEvent) => void>();
  const language = (): Lang => {
    try { return localStorage.getItem('tl-lang') === 'th' ? 'th' : 'en'; } catch { return 'en'; }
  };
  const msg = (en: string, th: string) => language() === 'th' ? th : en;
  async function req<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${root}${path}`, { ...init, signal: init?.signal ?? AbortSignal.timeout(8000), headers: { ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...init?.headers } });
    } catch (error) {
      toast.error(msg('Backend connection unavailable', 'ไม่สามารถเชื่อมต่อระบบได้'));
      throw error;
    }
    if (!res.ok) {
      const message = msg(`Backend request failed (${res.status})`, `คำขอไม่สำเร็จ (${res.status})`);
      toast.error(message);
      throw new BackendHttpError(message);
    }
    return res.status === 204 ? undefined as T : await res.json() as T;
  }
  async function mutation<T>(path: string, body: unknown = {}, method = 'POST'): Promise<T> {
    const result = await req<T>(path, { method, body: JSON.stringify(body) });
    emit();
    return result;
  }
  function applyHome(h: Home) {
    home = h;
    for (const key of ['consent', 'signals', 'homeCards', 'productResponses', 'reminders', 'invitation'] as const) {
      if (h[key] !== undefined) Object.assign(d, { [key]: h[key] });
    }
    if (h.catalogue) catalogue = h.catalogue;
    if (h.recommendations) recommendations = h.recommendations;
    if (!sessionId && h.meetings?.[0]) meeting = h.meetings[0];
  }
  const loadHome = async (id = customerId) => {
    const h = obj(await req<Wire>(`/api/customers/${encodeURIComponent(customerIdForWire(id))}/home`));
    const cons = obj(h.consents);
    const mappedCards = arr(h.homeCards).map(c => ({ id: s(c.productId), productId: s(c.productId), title: bilingual(c.title, c.title_th), detail: bilingual(c.text || c.why), type: s(c.type) }));
    const holdings = arr(h.holdings);
    const savings = holdings.find(x => x.product_id === 'SAVINGS');
    const productNames: Record<string, [string, string]> = { SAVINGS: ['Savings', 'ออมทรัพย์'], 'BIZ-LOAN': ['Business loan', 'สินเชื่อธุรกิจ'] };
    const baseCustomer = customerFromWire(obj(h.customer));
    const customer = { ...baseCustomer, aum: savings ? '฿' + Number(savings.balance).toLocaleString('en-GB') : baseCustomer.aum,
      products: holdings.map(x => { const n = productNames[s(x.product_id)] ?? [s(x.product_id), s(x.product_id)]; const v = '฿' + Number(x.balance || 0).toLocaleString('en-GB'); return bilingual(`${n[0]} ${v}`, `${n[1]} ${v}`); }) };
    const mapped = { ...h, customer, consent: { recording: Boolean(cons.recording), ai: Boolean(cons.ai_assist ?? cons.ai), marketing: Boolean(cons.marketing) }, homeCards: mappedCards, recommendations: arr(h.homeCards).map(c => ({ id: s(c.productId), productId: s(c.productId), product: bilingual(c.title, c.title_th), rule: bilingual('Eligibility rules passed'), reason: bilingual(c.why), score: 0, status: 'suggested' })), invitation: arr(h.pilotInvites)[0]?.id ?? null } as unknown as Home;
    if (customerIdForWire(id) === customerId) applyHome(mapped);
    return mapped;
  };
  const loadToday = async () => {
    const raw = obj(await req<Wire>(`/api/rm/${rmId}/today`));
    today = { customers: arr(raw.customers).map(customerFromWire), meetings: [], tasks: arr(raw.customers).flatMap(c => arr(c.reasons).map((reason, i) => ({ id: `${c.customerId}-${i}`, due: bilingual('Today'), text: bilingual(reason), done: false }))) };
    return today;
  };
  function applyEvent(e: CallEvent) {
    if (e.type === 'caption.partial') partial = { speaker: e.speaker, text: e.text, at: e.t };
    if (e.type === 'caption.final' || e.type === 'caption') {
      partial = undefined;
      captions = [...captions.filter(c => c.id !== e.caption.id), e.caption];
    }
    if (e.type === 'cue.new' || e.type === 'cue') cues = [...cues.filter(c => c.id !== e.cue.id), e.cue];
    if (e.type === 'ask.new') d.asks = [...d.asks.filter(a => a.id !== e.ask.id), e.ask];
    if (e.type === 'ask.done' || e.type === 'disclosure.done') {
      const list = e.type === 'ask.done' ? d.asks : d.disclosures;
      const item = list.find(x => x.id === e.id);
      if (item) { item.done = true; item.at = e.t; }
    }
    if (e.type === 'cost.update') Object.assign(d, { cost: e.cost, tokens: e.tokens, asrSeconds: e.asrSeconds });
    if (e.type === 'guardrail.event') { const last = captions[captions.length - 1]; d.guardEvents.unshift(e.event.afterCaption || !last ? e.event : { ...e.event, afterCaption: last.id }); }
    if (e.type === 'ai.paused') d.aiOn = false;
    if (e.type === 'nbc.update') d.nbc = e.items;
    if (e.type === 'call.ended' || e.type === 'ended') {
      meeting.status = 'ended'; d.connection = 'ended'; partial = undefined;
      stopAudio?.(); stopAudio = undefined;
    }
    subscribers.forEach(cb => cb(e));
    emit();
  }
  function ensureSocket(): Promise<WebSocket> {
    if (!sessionId) return Promise.reject(new Error(msg('Confirm call preferences first', 'กรุณายืนยันความยินยอมก่อน')));
    if (socket?.readyState === WebSocket.OPEN) return Promise.resolve(socket);
    if (socketReady) return socketReady;
    socketReady = new Promise((resolve, reject) => {
      const ws = new WebSocket(`${root.replace(/^http/, 'ws')}/ws/call/${encodeURIComponent(sessionId)}`);
      socket = ws;
      const timeout = setTimeout(() => { ws.close(); reject(new Error('Call connection timed out')); }, 8000);
      ws.onopen = () => { clearTimeout(timeout); socketReady = undefined; resolve(ws); };
      ws.onerror = () => { clearTimeout(timeout); socketReady = undefined; reject(new Error('Call connection failed')); };
      ws.onmessage = event => {
        try { const e = normalizeCallEvent(JSON.parse(String(event.data))); if (e) applyEvent(e); } catch { /* invalid frame */ }
      };
      ws.onclose = () => {
        if (socket !== ws) return;
        clearTimeout(timeout); socketReady = undefined; socket = undefined;
        stopAudio?.(); stopAudio = undefined;
        if (!disposed && d.connection === 'in_call') {
          toast.error(msg('Call connection lost; microphone stopped', 'การเชื่อมต่อขาด ไมค์หยุดแล้ว'));
          reconnect = setTimeout(() => { void ensureSocket().catch(() => {}); }, 1500);
        }
      };
    });
    return socketReady;
  }
  const requireSession = () => { if (!sessionId) throw new Error('Confirm call preferences first'); return encodeURIComponent(sessionId); };
  const requireSummary = () => { if (!summaryId) throw new Error('No summary available yet'); return encodeURIComponent(summaryId); };
  const patchSummary = async (edits: unknown) => {
    const payload = Array.isArray(obj(edits).edits) ? edits : { edits: [obj(edits)] };
    const result = await mutation<Wire>(`/api/summaries/${requireSummary()}`, payload, 'PATCH');
    if (result) summary = mapSummary(result);
    d.reviews = []; emit(); return summary;
  };
  const mapSummary = (rawValue: unknown): Summary => {
    const raw = obj(rawValue); const sections = obj(raw.sections);
    const list = (v: unknown) => Array.isArray(v) ? v.map((x, i) => itemFromWire(typeof x === 'string' ? { text: x } : x, i)) : typeof v === 'string' && v ? [itemFromWire({ text: v })] : [];
    const status = s(raw.status);
    return { meetingId: s(raw.sessionId || raw.id), status: status === 'customer_confirmed' ? 'customer_confirmed' : status === 'customer_disputed' || status === 'disputed' ? 'customer_disputed' : status === 'delivered' || status === 'rm_approved' || status === 'approved' ? 'rm_approved' : 'draft', driver: list(sections.driver || raw.callDriver), discussed: [...list(sections.discussed || raw.discussed), ...arr(raw.removedByGuardrails).map((r, i) => ({ id: `removed-${i}`, text: bilingual(r.text), blocked: true, blockReason: bilingual(r.reason) }))], actions: list(sections.plan || raw.plan), customerNote: s(raw.customerNote) };
  };
  const createSession = async (consent: Consent) => {
    if (!consent.recording) throw new Error('Recording consent required');
    const result = await mutation<{ id?: string; sessionId?: string; meeting?: Meeting; requiredDisclosures?: string[] }>('/api/sessions', { customerId, rmId, consents: consent, language: language() });
    const id = result.sessionId ?? result.id;
    if (!id) throw new Error('Backend did not return a sessionId');
    stopAudio?.(); socket?.close(); socket = undefined; socketReady = undefined;
    clearTimeout(reconnect); sessionId = id; summaryId = ''; draftRequest = undefined;
    summary = { meetingId: id, status: 'draft', discussed: [], actions: [] };
    captions = []; cues = []; partial = undefined; d.reviews = []; d.asks = []; d.wrapWarnings = []; d.nbc = [];
    d.disclosures = (result.requiredDisclosures ?? []).map(id => ({ id, text: bilingual(id.replace(/_/g, ' ')), done: false }));
    await mutation(`/api/calls/${encodeURIComponent(sessionId)}/translate`, { on: callTranslation });
    meeting = result.meeting ?? { ...meeting, id, customerId, status: 'scheduled' };
    d.consent = { ...consent }; d.connection = 'idle'; emit(); return meeting;
  };
  const live: TrustLoopApi = {
    mode: 'LIVE',
    getCustomer: async id => (await loadHome(id)).customer,
    listCustomers: async () => (await loadToday()).customers,
    listMeetings: async () => (await loadToday()).meetings ?? [],
    getMeeting: async () => structuredClone(meeting),
    requestMeeting: async () => { if (!sessionId) await createSession(d.consent); return structuredClone(meeting); },
    getBrief: async () => {
      const raw = obj(await req<Wire>(`/api/customers/${customerId}/brief`));
      const brief = { holdings: arr(raw.holdings), timeline: arr(raw.timeline), customerRaw: obj(raw.customer), meetingId: meeting.id, highlights: arr(raw.lifeEvents).map(e => bilingual(e.value)), recentEvents: arr(raw.timeline).map(e => bilingual(e.driver)), talkingPoints: arr(raw.serviceFirst).map(x => bilingual(x)), compliance: arr(raw.blockedAlternatives).map(e => bilingual(e.blockedReason)), recurring: raw.recurring, promises: raw.promises, nextBestConversation: raw.nextBestConversation, blockedAlternatives: raw.blockedAlternatives } as unknown as LiveBrief;
      return brief;
    },
    getCallState: async () => structuredClone({ meeting, captions, cues, ...(partial ? { partial } : {}) }),
    setConsent: async consent => { await mutation(`/api/customers/${customerId}/consents`, { recording: consent.recording, ai: consent.ai, marketing: consent.marketing }); d.consent = { ...consent }; emit(); },
    connectCall: async () => { if (!sessionId) await createSession(d.consent); await ensureSocket(); d.connection = 'in_call'; meeting.status = 'live'; emit(); },
    setCallTranslation: async on => {
      callTranslation = on;
      if (sessionId) await mutation(`/api/calls/${encodeURIComponent(sessionId)}/translate`, { on });
    },
    startCall: async () => live.connectCall(),
    startMicrophone: async deviceId => {
      await live.connectCall();
      const ws = await ensureSocket();
      stopAudio?.();
      stopAudio = await captureCallAudio((speaker, frame) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ type: 'channel', speaker })); ws.send(frame);
      }, deviceId);
    },
    stopMicrophone: async () => { stopAudio?.(); stopAudio = undefined; },
    uploadCall: async file => {
      await live.connectCall();
      stopAudio?.(); stopAudio = undefined;
      const data = new FormData(); data.append('file', file);
      await req(`/api/calls/${requireSession()}/upload`, { method: 'POST', body: data }); emit();
    },
    replayCall: async () => {
      await live.connectCall();
      stopAudio?.(); stopAudio = undefined; captions = []; cues = []; partial = undefined; d.nbc = []; d.asks = [];
      await mutation(`/api/calls/${requireSession()}/replay`, { script: 'malee' });
    },
    endCall: async () => {
      const result = await mutation<{ warnings?: Array<string | { text?: string }> }>(`/api/calls/${requireSession()}/end`);
      d.wrapWarnings = (result?.warnings ?? []).map(w => typeof w === 'string' ? w : s(w.text));
      applyEvent({ type: 'call.ended' });
    },
    subscribeCall: (_id, cb) => { subscribers.add(cb); if (sessionId) void ensureSocket().catch(() => {}); return () => { subscribers.delete(cb); }; },
    getSummary: async () => {
      if (!summaryId && sessionId && meeting.status === 'ended') {
        if (!draftRequest) draftRequest = (async () => {
          const wire = await mutation<Wire>(`/api/calls/${requireSession()}/summary`);
          const draft = mapSummary(wire) as Summary & { id: string };
          draft.id = s(wire.id);
          if (!draft.id) throw new Error('Backend did not return a summary id');
          summaryId = draft.id; summary = draft; return draft;
        })().catch(error => { draftRequest = undefined; throw error; });
        await draftRequest;
      } else if (!summaryId && !sessionId) {
        const inbox = await req<Wire>(`/api/customers/${customerId}/inbox`);
        summaryId = arr(inbox.summaries)[0]?.id ?? '';
      }
      if (summaryId) {
        const result = obj(await req<Wire>(`/api/summaries/${requireSummary()}?lang=${language()}${summary.status === 'draft' ? '&view=rm' : ''}`));
        summary = mapSummary(result);
        const signalRows = arr(result.checkWhatWeUnderstood || result.signals);
        d.signals = signalRows.map((x, i) => ({ id: s(x.signalId || x.id || `sig-${i}`), text: bilingual(x.text || x.value), value: s(x.value || x.text), correct: ['confirmed', 'corrected'].includes(s(x.status)), updated: s(x.status) === 'corrected', at: 0 }));
        const productRows = arr(result.suggested || result.products);
        recommendations = productRows.map(p => ({ id: s(p.productId), productId: s(p.productId), product: bilingual(p.name, p.name_th), rule: bilingual('Rules checked'), reason: bilingual(p.why || p.text), score: 0, status: 'suggested' }));
      }
      return structuredClone(summary);
    },
    updateSummaryItem: async (_id, itemId, text) => patchSummary({ edits: [{ lineId: itemId, text }] }),
    editSignal: async (id, text) => { await patchSummary({ edits: [{ signalId: id, text }] }); },
    editRecommendation: async (id, text) => { await patchSummary({ products: [{ id, text }] }); },
    approveSummary: async () => {
      if (!REVIEWED_SECTIONS.every(s => d.reviews.includes(s))) throw new Error('Review all five sections before approval');
      const result = await mutation<Wire>(`/api/summaries/${requireSummary()}/approve`, { reviewedSections: [...REVIEWED_SECTIONS], rmId });
      summary = result ? mapSummary(result) : { ...summary, status: 'rm_approved' }; emit(); return summary;
    },
    reviewSection: async (id, checked) => { d.reviews = d.reviews.filter(s => s !== id); if (checked) d.reviews.push(id); emit(); },
    correctSignal: async (id, value) => {
      await mutation(`/api/summaries/${requireSummary()}/signals/${encodeURIComponent(id)}`, { action: value === undefined ? 'confirm' : 'correct', ...(value === undefined ? {} : { value }) });
      const signal = d.signals.find(x => x.id === id);
      if (signal) { signal.correct = true; signal.updated = value !== undefined; if (value !== undefined) { signal.value = value; signal.text = bilingual(value); } }
      emit();
    },
    confirmSummary: async (_id, confirmed, note) => {
      const current = await live.getSummary(_id);
      if (confirmed) {
        const result = await mutation<Wire>(`/api/summaries/${requireSummary()}/confirm`);
        summary = mapSummary(result);
      } else if (note) {
        await mutation(`/api/summaries/${requireSummary()}/report`, { note });
        summary = { ...current, status: 'customer_disputed', customerNote: note };
      }
      return summary;
    },
    getRecommendations: async id => (await loadHome(id)).recommendations ?? recommendations,
    setRecommendation: async (id, status) => { await live.respondProduct(id, status === 'dismissed' ? 'declined' : 'interested'); },
    getCatalogue: async () => { if (!home) await loadHome(); return structuredClone(catalogue); },
    getTasks: async () => (await loadToday()).tasks ?? [],
    toggleTask: async id => { await patchSummary({ plan: [{ id, done: !(today?.tasks?.find(t => t.id === id)?.done ?? false) }] }); },
    respondProduct: async (id, response, date) => {
      await mutation('/api/feedback', { customerId, productId: id, event: response === 'later' ? 'remind' : response === 'declined' ? 'not_interested' : response, ...(date ? { remindAt: date } : {}) });
    },
    dismissCue: async (id, reason) => { await mutation(`/api/cues/${encodeURIComponent(id)}/dismiss`, { reason }); d.dismissedCues[id] = reason; emit(); },
    toggleCheck: async (kind, id) => {
      if (kind === 'disclosures') throw new Error('Disclosure completion is supplied by live events');
      await mutation(`/api/asks/${encodeURIComponent(id)}/done`);
      const item = d.asks.find(a => a.id === id); if (item) item.done = true; emit();
    },
    getInsights: async () => {
      const [stats, rawThemes] = await Promise.all([req<Wire>('/api/insights/kpis'), req<unknown[]>('/api/insights/themes')]);
      const themes = rawThemes.map(themeFromWire); d.themes = themes;
      const acceptance = obj(stats.acceptance);
      return { kpis: [
        { label: bilingual('Customer confirmed summaries'), value: String(stats.summariesConfirmedByCustomers || 0), delta: '' },
        { label: bilingual('Correction rate'), value: `${Math.round(Number(stats.correctionRate || 0) * 100)}%`, delta: '' },
        { label: bilingual('Repeat contact rate'), value: `${Math.round(Number(stats.repeatContactRate || 0) * 100)}%`, delta: '' },
        { label: bilingual('Treatment vs control uplift'), value: `${Number(acceptance.upliftPts || 0)} pts`, delta: '' },
        { label: bilingual('Minutes saved per call'), value: String(stats.afterCallMinutesSaved || 0), delta: '' },
      ], painPoints: themes.map(t => ({ theme: t.label, count: t.customers, change: t.change })), trend: [], cueMix: [] };
    },
    getTheme: async id => themeFromWire(await req(`/api/insights/themes/${encodeURIComponent(id)}`)),
    routeTheme: async (id, target) => { await mutation(`/api/insights/themes/${encodeURIComponent(id)}/approve`); await mutation(`/api/insights/themes/${encodeURIComponent(id)}/route`, { to: target }); },
    advanceTheme: async id => { await mutation(`/api/insights/themes/${encodeURIComponent(id)}/approve`); },
    runBatch: async () => {
      batch?.close();
      batch = new EventSource(`${root}/api/batch/stream`);
      d.batchRunning = true; d.batchStep = 0; emit();
      const progress = (event: MessageEvent<string>) => {
        try { const p = JSON.parse(event.data) as { step?: number; type?: string }; d.batchStep = p.step ?? d.batchStep + 1; if (p.type === 'batch.done') { d.batchRunning = false; d.batchStep = 6; batch?.close(); } emit(); } catch { /* invalid progress */ }
      };
      batch.onmessage = progress;
      batch.addEventListener('batch.done', () => { d.batchRunning = false; d.batchStep = 6; batch?.close(); emit(); });
      batch.onerror = () => { d.batchRunning = false; batch?.close(); toast.error(msg('Batch progress connection lost', 'การเชื่อมต่อความคืบหน้าขาด')); emit(); };
      try { await mutation('/api/batch/run'); } catch (e) { d.batchRunning = false; batch.close(); emit(); throw e; }
    },
    listPilots: async () => (await req<unknown[]>('/api/pilots')).map(pilotFromWire),
    createPilot: async input => {
      if (previewDraft?.key === JSON.stringify(input)) {
        const pilot = previewDraft.pilot; previewDraft = undefined; return pilot;
      }
      return pilotFromWire(await mutation('/api/pilots', pilotPayload(input)));
    },
    previewCohort: async input => {
      const key = JSON.stringify(input);
      const draft = previewDraft?.key === key ? previewDraft.pilot : pilotFromWire(await mutation('/api/pilots', pilotPayload(input)));
      previewDraft = { key, pilot: draft };
      const preview = await mutation<Wire>(`/api/pilots/${encodeURIComponent(draft.id)}/preview`);
      return Number(preview.eligible || 0);
    },
    launchPilot: async id => { await mutation(`/api/pilots/${encodeURIComponent(id)}/launch`, { stage: 'invited' }); },
    getPilotResults: async id => { const x = await req<Wire>(`/api/pilots/${encodeURIComponent(id)}/results`); return { optInRate: Number(x.optInRate || 0) * 100, usage: Number(x.uses || 0), positive: Number(x.thumbsUp || 0), negative: Number(x.thumbsDown || 0), themeChange: Number(x.themeVolume?.changePct || 0), comments: arr(x.comments).map(c => bilingual(c.text || c)) }; },
    joinPilot: async id => { await mutation(`/api/pilots/${encodeURIComponent(id)}/join`, { customerId, optin: true }); },
    leavePilot: async id => { await mutation(`/api/pilots/${encodeURIComponent(id)}/leave`, { customerId }); },
    pilotFeedback: async (id, positive, comment) => { await mutation(`/api/pilots/${encodeURIComponent(id)}/feedback`, { customerId, thumbs: positive ? 'up' : 'down', comment }); },
    declinePilot: async () => { if (d.invitation) await mutation(`/api/pilots/${encodeURIComponent(d.invitation)}/decline`, { customerId }); d.invitation = null; emit(); },
    getDemoState: async area => {
      await loadHome();
      if (area === 'security') {
        const [kill, monitorData, guardRows, auditRows, cost] = await Promise.all([req<Wire>('/api/admin/killswitch'), req<Wire>('/api/admin/monitors'), req<unknown[]>('/api/admin/guardrails'), req<unknown[]>('/api/admin/audit'), req<Wire>('/api/admin/cost')]);
        const monitors: Monitor[] = arr(monitorData.products).map(p => ({ productId: s(p.productId), complaints: Math.round(Number(p.metrics?.complaint_rate || 0) * 100), declined: Math.round(Number(p.metrics?.not_interested_rate || 0) * 100), corrections: 0, paused: Boolean(p.paused), pending: false }));
        const normalizedGuards: GuardEvent[] = guardRows.map((v, i) => { const g = obj(v); return { id: s(g.id || `${g.guardType}-${i}`), at: s(g.ts || g.at), type: s(g.guardType || g.type), detail: bilingual(g.detail) }; });
        const audit: Audit[] = auditRows.map((v, i) => { const a = obj(v); return { id: s(a.id || `audit-${i}`), at: s(a.ts || a.at), actor: a.actor === 'AI' || a.actor === 'RM' || a.actor === 'customer' ? a.actor : 'system', action: bilingual(a.action), model: s(a.modelVersion), prompt: s(a.promptVersion), rule: s(a.rulesVersion), hash: s(a.inputHash) }; });
        Object.assign(d, { aiOn: Boolean(kill.aiEnabled), monitors, guardEvents: normalizedGuards, audit, cost: Number(cost.perCall || 0), tokens: 0, asrSeconds: 0 });
        if (!admin) {
          admin = new WebSocket(`${root.replace(/^http/, 'ws')}/ws/admin`);
          admin.onmessage = event => { try { const e = normalizeCallEvent(JSON.parse(String(event.data))); if (e) applyEvent(e); } catch { /* invalid event */ } };
        }
      }
      if (area === 'insights') d.themes = (await req<unknown[]>('/api/insights/themes')).map(themeFromWire);
      return structuredClone(d);
    },
    getSecurity: async () => ({ controls: [], events: [], model: { name: '', region: bilingual(''), retention: bilingual(''), humanApproval: bilingual('') } }) as SecurityData,
    setAi: async on => { await mutation('/api/admin/killswitch', { aiEnabled: on }); d.aiOn = on; emit(); },
    simulateComplaints: async productId => { await mutation('/api/admin/simulate/complaints', { productId, n: 40 }); await live.getDemoState('security'); },
    requestResume: async id => { await mutation(`/api/admin/products/${encodeURIComponent(id)}/resume`, { approver: 'risk_officer' }); },
    runAttacks: async () => { const result = await mutation<Wire>('/api/admin/redteam/run'); d.attacks = arr(result.results).map(x => ({ name: bilingual(x.test), category: s(x.owasp), pass: ['pass', 'blocked'].includes(s(x.result).toLowerCase()) })); emit(); return structuredClone(d.attacks); },
    reportProblem: async note => { if (summaryId) await mutation(`/api/summaries/${requireSummary()}/report`, { note }); else toast.info(note); },
    demoGoto: async step => {
      if (step === 1) await live.reset();
      else if (step === 7) await mutation('/api/demo/next-day');
      else if (step === 8) await live.runBatch();
      else if (step === 9) { const pilots = await live.listPilots(); const pilot = pilots[0]; if (pilot) await live.launchPilot(pilot.id); }
      else if (step === 10) await live.runAttacks();
      else toast.info(msg('LIVE: opening current backend state', 'LIVE: เปิดสถานะปัจจุบัน'));
    },
    reset: async () => { await mutation('/api/demo/reset'); dispose(); sessionId = ''; summaryId = ''; callTranslation = true; draftRequest = undefined; previewDraft = undefined; home = undefined; today = undefined; captions = []; cues = []; partial = undefined; d.reviews = []; d.nbc = []; d.connection = 'idle'; d.consent = { recording: false, ai: false, marketing: false }; summary = { meetingId: '', status: 'draft', discussed: [], actions: [] }; disposed = false; emit(); },
    onChange: () => () => {},
  };
  function dispose() {
    disposed = true; clearTimeout(reconnect); stopAudio?.(); stopAudio = undefined;
    socket?.close(); socket = undefined; socketReady = undefined;
    admin?.close(); admin = undefined; batch?.close(); batch = undefined;
  }
  return { api: live, probe: async () => { await loadHome(); }, dispose };
}
