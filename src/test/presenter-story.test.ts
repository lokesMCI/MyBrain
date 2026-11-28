import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, DEMO_MEETING_ID } from '@/lib/api';
import { adjacentPresenterStep, isPresenterShortcut } from '@/lib/presenter';

afterEach(async () => { vi.useRealTimers(); await api.reset(); });
describe('Malee pitch storyline', () => {
  it('opens Request without consent and Brief with confirmed consent', async () => {
    await api.demoGoto(1);
    expect((await api.getDemoState()).consent).toEqual({ recording: false, ai: true, marketing: false });
    await api.demoGoto(2);
    expect((await api.getDemoState()).consent).toEqual({ recording: true, ai: true, marketing: true });
  });
  it('prepares all five sections for RM approval but leaves approval to the presenter', async () => {
    await api.demoGoto(5);
    expect((await api.getSummary(DEMO_MEETING_ID)).status).toBe('draft');
    expect((await api.getDemoState()).reviews).toEqual(['driver','discussed','plan','signals','products']);
    expect((await api.approveSummary(DEMO_MEETING_ID)).status).toBe('rm_approved');
  });
  it('lets Malee correct 50,000 to 500,000 before confirming and tapping Interested', async () => {
    await api.demoGoto(6);
    expect((await api.getDemoState()).signals.find(s => s.id === 'savings')?.value).toBe('50000');
    await api.correctSignal('savings', '500000');
    await api.correctSignal('child_university');
    await api.confirmSummary(DEMO_MEETING_ID, true);
    await api.respondProduct('EDU-SAVE', 'interested');
    expect((await api.getDemoState()).signals.find(s => s.id === 'savings')?.value).toBe('500000');
    expect((await api.getDemoState()).productResponses['EDU-SAVE']).toBe('interested');
  });
  it('Next day preserves corrected savings, Interested, Malee in the queue and education goal', async () => {
    await api.demoGoto(7);
    const d = await api.getDemoState();
    expect(d.signals.find(s => s.id === 'savings')).toMatchObject({ value: '500000', correct: true, updated: true });
    expect(d.productResponses['EDU-SAVE']).toBe('interested');
    expect(d.homeCards[0]?.productId).toBe('EDU-SAVE');
    expect((await api.listCustomers())[0]?.id).toBe('c-001');
    expect((await api.getSummary(DEMO_MEETING_ID)).status).toBe('customer_confirmed');
  });
  it('Insights runs the batch and tuition remains actionable for approval and routing', async () => {
    await api.demoGoto(8);
    expect((await api.getDemoState()).batchRunning).toBe(true);
    expect((await api.getDemoState()).presenterStep).toBe(8);
    await api.routeTheme('th2', 'product');
    expect((await api.getTheme('th2')).status).toBe('Routed');
  });
  it('Pilot jump routes tuition and launches the planner with a customer invitation', async () => {
    await api.demoGoto(9);
    expect((await api.getTheme('th2')).status).toBe('Routed');
    expect((await api.listPilots()).find(p => p.id === 'p1')?.stage).toBe('Live');
    expect((await api.getDemoState()).invitation).toBe('p1');
  });
  it('Security runs ten red-team fixtures and retains auto-paused insurance and a working kill switch', async () => {
    await api.demoGoto(10);
    expect((await api.getDemoState()).attacks).toHaveLength(10);
    expect((await api.getDemoState()).monitors.find(m => m.productId === 'LIFE-INS')?.paused).toBe(true);
    await api.setAi(false);
    expect((await api.getDemoState()).aiOn).toBe(false);
  });
});
describe('presenter arrow controls', () => {
  it('advances and goes back within steps 1 through 10', () => {
    expect(adjacentPresenterStep(null, 1)).toBe(1);
    expect(adjacentPresenterStep(5, 1)).toBe(6);
    expect(adjacentPresenterStep(5, -1)).toBe(4);
    expect(adjacentPresenterStep(1, -1)).toBe(1);
    expect(adjacentPresenterStep(10, 1)).toBe(10);
  });
  it('ignores arrows in text fields and modified or repeating key presses', () => {
    const input = document.createElement('input');
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
    input.addEventListener('keydown', e => expect(isPresenterShortcut(e)).toBe(false));
    input.dispatchEvent(event);
    expect(isPresenterShortcut(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true }))).toBe(false);
    expect(isPresenterShortcut(new KeyboardEvent('keydown', { key: 'ArrowLeft', repeat: true }))).toBe(false);
    expect(isPresenterShortcut(new KeyboardEvent('keydown', { key: 'ArrowRight' }))).toBe(true);
  });
});