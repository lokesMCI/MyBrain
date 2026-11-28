import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRestApi } from '@/lib/live-api';
import { normalizeCallEvent } from '@/lib/live-events';
import { Pcm16Encoder } from '@/lib/pcm';
import { BACKEND_URL_KEY, normalizeBackendUrl, readBackendUrl } from '@/lib/backend-config';
import { seed } from '@/lib/mock-data';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
class Socket {
  static OPEN = 1;
  static instances: Socket[] = [];
  readyState = 1;
  onopen: (() => void) | undefined;
  onerror: (() => void) | undefined;
  onclose: (() => void) | undefined;
  onmessage: ((e: { data: string }) => void) | undefined;
  send = vi.fn();
  constructor(public url: string) { Socket.instances.push(this); queueMicrotask(() => this.onopen?.()); }
  close() { this.readyState = 3; this.onclose?.(); }
}
const requests: { path: string; method: string; body: unknown; headers: HeadersInit | undefined }[] = [];
let connection: ReturnType<typeof createRestApi>;
const summary = { id: 'sum-9', ...seed.summary, driver: [], plan: seed.summary.actions };
beforeEach(() => {
  requests.length = 0; Socket.instances = []; localStorage.clear();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    requests.push({ path, method: init?.method ?? 'GET', body: init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : undefined, headers: init?.headers });
    let data: unknown = {};
    if (path.endsWith('/home')) data = { customer: seed.customers[0], catalogue: seed.catalogue, recommendations: seed.recommendations, meetings: seed.meetings };
    if (path.endsWith('/today')) data = { customers: seed.customers, meetings: seed.meetings, tasks: [] };
    if (path === '/api/sessions') data = { sessionId: 'session-42' };
    if (path.endsWith('/end')) data = { warnings: ['Missing disclosure'] };
    if (path.endsWith('/summary') || path === '/api/summaries/sum-9') data = summary;
    if (path.endsWith('/approve')) data = { ...summary, status: 'rm_approved' };
    if (path.endsWith('/inbox')) data = [];
    return new Response(JSON.stringify(data), { status: 200 });
  }));
  connection = createRestApi('https://backend.example', vi.fn());
});
afterEach(() => { connection.dispose(); vi.unstubAllGlobals(); });

describe('runtime backend settings', () => {
  it('uses the saved URL ahead of the environment URL, including explicit mock override', () => {
    localStorage.setItem(BACKEND_URL_KEY, 'https://runtime.example/');
    expect(readBackendUrl('https://env.example')).toBe('https://runtime.example');
    localStorage.setItem(BACKEND_URL_KEY, '');
    expect(readBackendUrl('https://env.example')).toBe('');
  });
  it('rejects unsafe schemes, credentials and query strings', () => {
    expect(() => normalizeBackendUrl('javascript:alert(1)')).toThrow();
    expect(() => normalizeBackendUrl('https://user:password@example.com')).toThrow();
    expect(() => normalizeBackendUrl('https://example.com?token=secret')).toThrow();
  });
});
describe('wire events', () => {
  it('preserves the backend translation on finalized captions', () => {
    expect(normalizeCallEvent({ type: 'caption.final', id: 'cap-2', speaker: 'customer', text: 'สวัสดี', translation: 'Hello' }))
      .toMatchObject({ type: 'caption.final', caption: { text: { th: 'สวัสดี', en: 'Hello' } } });
  });
  it('uses cueType rather than the cue.new event name as the cue kind', () => {
    const e = normalizeCallEvent({ type: 'cue.new', id: 'cue-7', cueType: 'scam', title: 'Scam', detail: 'Do not transfer', t: 12 });
    expect(e).toMatchObject({ type: 'cue.new', cue: { id: 'cue-7', kind: 'scam', at: 12 } });
    expect(normalizeCallEvent({ type: 'cue.new', cueType: 'unknown' })).toBeNull();
  });
  it('uses guardType rather than guardrail.event as the guardrail kind', () => {
    expect(normalizeCallEvent({ type: 'guardrail.event', guardType: 'CONSENT_GATE_BLOCKED', id: 'g-1', detail: 'No consent' })).toMatchObject({ type: 'guardrail.event', event: { type: 'CONSENT_GATE_BLOCKED', id: 'g-1' } });
  });
  it('keeps final captions while pausing AI and ends the call on server events', async () => {
    await connection.api.setConsent({ recording: true, ai: true, marketing: false });
    await connection.api.connectCall();
    const ws = Socket.instances[0]; if (!ws) throw new Error('Missing call socket');
    ws.onmessage?.({ data: JSON.stringify({ type: 'caption.final', id: 'cap-1', text: 'Hello', speaker: 'customer', t: 1 }) });
    ws.onmessage?.({ data: JSON.stringify({ type: 'ai.paused' }) });
    expect((await connection.api.getDemoState()).aiOn).toBe(false);
    expect((await connection.api.getCallState('unused')).captions[0]?.text.en).toBe('Hello');
    ws.onmessage?.({ data: JSON.stringify({ type: 'call.ended' }) });
    expect((await connection.api.getCallState('unused')).meeting.status).toBe('ended');
  });
});
describe('REST and socket contract', () => {
  it('sends translation toggle changes to the active session', async () => {
    await connection.api.setConsent({ recording: true, ai: true, marketing: false });
    await connection.api.connectCall();
    await connection.api.setCallTranslation(false);
    expect(requests.filter(r => r.path === '/api/calls/session-42/translate').at(-1)?.body).toEqual({ on: false });
  });
  it('creates a session with explicit consents and reuses one socket for replay and upload', async () => {
    await connection.api.setConsent({ recording: true, ai: true, marketing: false });
    await connection.api.replayCall();
    await connection.api.uploadCall(new File(['mp3'], 'call.mp3', { type: 'audio/mpeg' }));
    expect(requests.find(r => r.path === '/api/sessions')?.body).toEqual({ customerId: 'c-001', rmId: 'rm-001', consents: { recording: true, ai: true, marketing: false }, language: 'en' });
    expect(Socket.instances).toHaveLength(1);
    expect(Socket.instances[0]?.url).toBe('wss://backend.example/ws/call/session-42');
    expect(requests.some(r => r.path === '/api/calls/session-42/replay' && r.method === 'POST')).toBe(true);
    const upload = requests.find(r => r.path.endsWith('/upload'));
    expect(upload?.body).toBeInstanceOf(FormData);
    expect(new Headers(upload?.headers).has('Content-Type')).toBe(false);
  });
  it('requires all five reviewed sections and sends the exact ordered list on approval', async () => {
    await connection.api.setConsent({ recording: true, ai: true, marketing: true });
    await connection.api.endCall('unused');
    await connection.api.getSummary('unused');
    await expect(connection.api.approveSummary('unused')).rejects.toThrow('five');
    for (const section of ['driver', 'discussed', 'plan', 'signals', 'products']) await connection.api.reviewSection(section, true);
    await connection.api.approveSummary('unused');
    expect(requests.find(r => r.path === '/api/summaries/sum-9/approve')?.body).toEqual({ reviewedSections: ['driver', 'discussed', 'plan', 'signals', 'products'] });
    expect((await connection.api.getDemoState()).wrapWarnings).toEqual(['Missing disclosure']);
  });
  it('uses confirm/correct actions and feedback event/remindAt fields', async () => {
    await connection.api.setConsent({ recording: true, ai: false, marketing: false });
    await connection.api.endCall('unused'); await connection.api.getSummary('unused');
    await connection.api.correctSignal('savings', '500000');
    await connection.api.respondProduct('EDU-SAVE', 'later', '2026-12-10');
    expect(requests.find(r => r.path.endsWith('/signals/savings'))?.body).toEqual({ action: 'correct', value: '500000' });
    expect(requests.find(r => r.path === '/api/feedback')?.body).toEqual({ customerId: 'c-001', productId: 'EDU-SAVE', event: 'remind', remindAt: '2026-12-10' });
  });
  it('reports HTTP errors without returning mock data', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 503 }));
    await expect(connection.api.getCustomer('c-001')).rejects.toThrow('(503)');
  });
  it('does not overwrite an active session with older customer-home or RM-today meeting status', async () => {
    await connection.api.setConsent({ recording: true, ai: true, marketing: true });
    await connection.api.connectCall();
    await connection.api.getDemoState();
    await connection.api.listMeetings();
    expect((await connection.api.getCallState('unused')).meeting.status).toBe('live');
    expect((await connection.api.getCallState('unused')).meeting.id).toBe('session-42');
  });
});
describe('audio encoding', () => {
  it('downsamples 48 kHz to 16 kHz, with 100ms little-endian signed 16-bit frames', () => {
    const encoder = new Pcm16Encoder(48000);
    const frames = encoder.push(new Float32Array(4800).fill(1));
    expect(frames).toHaveLength(1);
    expect(frames[0]?.byteLength).toBe(3200);
    const frame = frames[0]; if (!frame) throw new Error('Missing audio frame');
    expect(new DataView(frame).getInt16(0, true)).toBe(32767);
  });
  it('preserves 44.1 kHz fractional resampling across worklet blocks and clamps negative samples', () => {
    const encoder = new Pcm16Encoder(44100);
    const frames: ArrayBuffer[] = [];
    for (let i = 0; i < 4410; i += 128) frames.push(...encoder.push(new Float32Array(Math.min(128, 4410 - i)).fill(-2)));
    expect(frames).toHaveLength(1);
    const frame = frames[0]; if (!frame) throw new Error('Missing audio frame');
    expect(new DataView(frame).getInt16(3198, true)).toBe(-32768);
  });
});
