// How a person wants to be emailed. Chat messages are never emailed.
//   both    (default)  one recap a day at their time, plus an email right away when a task is assigned to them, becomes ready or is reported blocked
//   instant            an email for every notification, right away
//   daily              the daily recap only

export const DEFAULT_PREFS = { mode: 'both', dailyTime: '08:00' };
export const MODES = [
  { id: 'both', title: 'Daily recap + new-task alerts', tag: 'Recommended', desc: 'One email a day at the time you choose, plus an email right away when a task is assigned to you or becomes ready for you.' },
  { id: 'instant', title: 'Every notification, right away', desc: 'An email for each one: assignments, tasks ready for you, schedule changes and completions.' },
  { id: 'daily', title: 'Daily recap only', desc: 'One email a day at the time you choose. Nothing in between.' },
];

export const prefsOf = (user) => ({ ...DEFAULT_PREFS, ...(user?.emailPrefs || {}) });

/** Types that count as "a new task for you": these are emailed at once in the default mode. */
const NEW_TASK = new Set(['assigned', 'ready', 'blocker']);

/** 'none' (chat), 'now' (emailed right away) or 'recap' (goes into the daily email). */
export function emailPlan(prefs, type) {
  if (type === 'message') return 'none';
  if (prefs.mode === 'instant') return 'now';
  if (prefs.mode === 'daily') return 'recap';
  return NEW_TASK.has(type) ? 'now' : 'recap';
}

/** "08:00" -> "8:00 AM" */
export function clock(hhmm) {
  const [h, m] = String(hhmm || '08:00').split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
