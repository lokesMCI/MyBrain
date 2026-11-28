import type { DictKey } from './i18n';

export const presenterSteps = [
  { n: 1, label: 'pitchRequest', to: '/customer', view: 'request' },
  { n: 2, label: 'pitchBrief', to: '/rm/brief' },
  { n: 3, label: 'liveCall', to: '/rm/live' },
  { n: 4, label: 'wrapupTitle', to: '/rm/wrapup' },
  { n: 5, label: 'pitchApprove', to: '/rm/summary' },
  { n: 6, label: 'pitchConfirm', to: '/customer', view: 'confirm' },
  { n: 7, label: 'pitchNextDay', to: '/rm' },
  { n: 8, label: 'navInsights', to: '/insights' },
  { n: 9, label: 'pitchPilot', to: '/pilots' },
  { n: 10, label: 'navSecurity', to: '/security' },
] as const satisfies readonly { n: number; label: DictKey; to: string; view?: string }[];

export function adjacentPresenterStep(active: number | null, direction: -1 | 1): number {
  return Math.max(1, Math.min(10, (active ?? (direction === 1 ? 0 : 2)) + direction));
}

export function isPresenterShortcut(event: KeyboardEvent): boolean {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return false;
  const target = event.target;
  return !(target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [role="slider"], [role="combobox"]'));
}