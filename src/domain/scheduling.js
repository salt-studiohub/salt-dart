import { addDays, addWorkdays, endDate, nextWorkday } from './dates.js';

/**
 * Recompute start/due for every task that is not finished.
 *
 * Rules
 *  - A task starts the workday after its latest predecessor ends.
 *    A finished predecessor ends on its completedDate; an unfinished one ends on
 *    max(its due date, today), so a late task pushes everything after it.
 *  - Tasks with no predecessor in their own milestone start at the milestone
 *    anchor (or after cross-milestone predecessors), plus the milestone's `lag`.
 *  - A task with `notBefore` (set by a project manager) never starts earlier than that date.
 *  - Started tasks keep their actual start date.
 *  - Finished/skipped tasks never move.
 *
 * Returns only the tasks whose dates changed, as patches: [{ id, start, due }].
 * Pure function: it does not touch the database.
 */
export function scheduleProject({ tasks, milestones }, schedule, todayStr) {
  const live = tasks.filter((t) => !t.deleted);
  const byId = new Map(live.map((t) => [t.id, t]));
  const msById = new Map(milestones.map((m) => [m.id, m]));

  // Topological order (cycle-safe: a back-edge is simply ignored)
  const order = [];
  const mark = new Map();
  const visit = (t) => {
    if (mark.has(t.id)) return;
    mark.set(t.id, 1);
    (t.dependsOn || []).forEach((id) => byId.has(id) && visit(byId.get(id)));
    order.push(t);
  };
  live.forEach(visit);

  const end = new Map(); // task id -> date the task is expected to finish
  const patches = [];

  for (const t of order) {
    const finished = t.status === 'done' || t.status === 'skip';
    if (finished) {
      end.set(t.id, t.completedDate || t.due);
      continue;
    }
    const ms = msById.get(t.milestoneId);
    const preds = (t.dependsOn || []).map((id) => byId.get(id)).filter(Boolean);

    let base = ms?.anchor || todayStr;
    for (const p of preds) {
      const e = end.get(p.id);
      if (e && addDays(e, 1) > base) base = addDays(e, 1);
    }
    if (t.notBefore && t.notBefore > base) base = t.notBefore;
    let start = nextWorkday(base, schedule);
    const hasLocalPred = preds.some((p) => p.milestoneId === t.milestoneId);
    if (!hasLocalPred && ms?.lag) start = addWorkdays(start, ms.lag, schedule);
    if (t.status === 'inprogress' && t.actualStart) start = t.actualStart;

    const due = endDate(start, t.workDays, schedule);
    end.set(t.id, due < todayStr ? todayStr : due);

    if (start !== t.start || due !== t.due) patches.push({ id: t.id, start, due });
  }
  return patches;
}

/** Apply patches to a task list (returns new array, original untouched). */
export function applyPatches(tasks, patches) {
  const m = new Map(patches.map((p) => [p.id, p]));
  return tasks.map((t) => (m.has(t.id) ? { ...t, ...m.get(t.id) } : t));
}
