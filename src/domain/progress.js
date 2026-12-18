import { diffDays, workdaysBetween } from './dates.js';
import { isFinished, isLive, isOverdue } from './tasks.js';

export function projectProgress(tasks) {
  const live = tasks.filter(isLive);
  const finished = live.filter(isFinished).length;
  return { total: live.length, finished, pct: live.length ? Math.round((finished / live.length) * 100) : 0 };
}

export function milestoneProgress(tasks, milestoneId) {
  return projectProgress(tasks.filter((t) => t.milestoneId === milestoneId));
}

const maxOf = (arr) => arr.reduce((a, b) => (a && a > b ? a : b), '');
const minOf = (arr) => arr.reduce((a, b) => (a && a < b ? a : b), '');

/**
 * Target vs forecast for a project.
 *  - baseline finish: the plan when the project was created
 *  - forecast finish: where the schedule lands today (cascade included)
 */
/**
 * What counts as "at risk" and "behind" is an admin setting (Admin > Project health).
 *  slip = days the forecast finish sits after the original plan; overdue = open tasks past their due date.
 *  A project is flagged when slip is MORE than the day limit, or the overdue count reaches the task limit (0 = ignore overdue tasks).
 */
export const DEFAULT_HEALTH = { atRiskDays: 0, atRiskOverdue: 1, behindDays: 5, behindOverdue: 0 };
export const healthRules = (settings) => ({ ...DEFAULT_HEALTH, ...(settings?.health || {}) });

export function projectHealth(tasks, todayStr, rules = DEFAULT_HEALTH) {
  const live = tasks.filter(isLive);
  const prog = projectProgress(live);
  const baselineEnd = maxOf(live.map((t) => t.baseDue).filter(Boolean));
  const forecastEnd = maxOf(live.map((t) => (isFinished(t) ? t.completedDate || t.due : t.due)).filter(Boolean));
  const slip = baselineEnd && forecastEnd ? diffDays(forecastEnd, baselineEnd) : 0;
  const overdue = live.filter((t) => isOverdue(t, todayStr)).length;
  const start = minOf(live.map((t) => t.baseStart).filter(Boolean));

  let status = 'on-track';
  if (prog.total && prog.finished === prog.total) status = 'complete';
  else if (!live.some((t) => t.status !== 'todo') && start > todayStr) status = 'not-started';
  else if (slip > rules.behindDays || (rules.behindOverdue > 0 && overdue >= rules.behindOverdue)) status = 'behind';
  else if (slip > rules.atRiskDays || (rules.atRiskOverdue > 0 && overdue >= rules.atRiskOverdue)) status = 'at-risk';

  return { ...prog, baselineEnd, forecastEnd, slip, overdue, status };
}

export const HEALTH_LABEL = {
  'on-track': 'On track',
  'at-risk': 'At risk',
  behind: 'Behind',
  complete: 'Complete',
  'not-started': 'Not started',
};

/**
 * Turnaround target vs actual for finished tasks.
 * "On time" = completed on or before the task's baseline due date.
 */
export function turnaroundByRole(tasks, schedule) {
  const rows = {};
  for (const t of tasks.filter(isLive)) {
    if (t.status !== 'done' || !t.completedDate || !t.baseDue || !t.role) continue;
    const r = (rows[t.role] ||= { role: t.role, done: 0, onTime: 0, lateDays: 0, targetDays: 0, actualDays: 0 });
    // Judge each person on their own turnaround (start to done vs the target),
    // not on dates that slipped because someone upstream was late.
    const target = Math.max(t.workDays, 1);
    const actual = Math.max(workdaysBetween(t.actualStart || t.start, t.completedDate, schedule), 1);
    r.done++;
    if (actual <= target) r.onTime++;
    else r.lateDays += actual - target;
    r.targetDays += target;
    r.actualDays += actual;
  }
  return Object.values(rows).map((r) => ({
    ...r,
    onTimePct: Math.round((r.onTime / r.done) * 100),
    avgTarget: +(r.targetDays / r.done).toFixed(1),
    avgActual: +(r.actualDays / r.done).toFixed(1),
  }));
}

export function workloadByPerson(tasks, todayStr) {
  const rows = {};
  for (const t of tasks.filter(isLive)) {
    if (isFinished(t) || !t.assigneeId) continue;
    const r = (rows[t.assigneeId] ||= { userId: t.assigneeId, open: 0, overdue: 0, inProgress: 0 });
    r.open++;
    if (t.status === 'inprogress') r.inProgress++;
    if (isOverdue(t, todayStr)) r.overdue++;
  }
  return Object.values(rows);
}
