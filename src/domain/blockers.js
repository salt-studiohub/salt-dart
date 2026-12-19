// Blockers: an assignee says "I'm stuck, and here is why". Open until someone resolves it.
//   task.blocker    = { reason, waitingOnId|null, byId, at }   (absent or null = nothing reported)
//   task.snoozeUntil = 'YYYY-MM-DD'   "still working": the overdue prompt stays quiet until then
import { addDays } from './dates.js';
import { isFinished, isOverdue } from './tasks.js';
import { teamOf } from './team.js';

export const SNOOZE_DAYS = 2;

/** An open blocker on a task that is still live. */
export const hasBlocker = (task) => !!task?.blocker && !task.deleted && !isFinished(task);

/** Should My Work ask this person what is in the way? Only the assignee, only once a deadline has lapsed. */
export const needsPrompt = (task, meId, today) =>
  !!task && task.assigneeId === meId && isOverdue(task, today) && !task.blocker && !(task.snoozeUntil && task.snoozeUntil > today);

export const snoozeDate = (today) => addDays(today, SNOOZE_DAYS);

export function makeBlocker({ reason, waitingOnId }, actor, now = Date.now()) {
  const text = String(reason || '').trim().slice(0, 500);
  if (!text) return null;
  return { reason: text, waitingOnId: waitingOnId || null, byId: actor.id, at: now };
}

/** Who hears about a new blocker: the project's PMs (or, with none, every PM and admin), the person it waits on, and a standalone task's creator. */
export function blockerRecipients(task, project, users, blocker) {
  const active = users.filter((u) => u.active !== false);
  const ids = new Set();
  if (project) {
    teamOf(project).filter((m) => m.role === 'PM').forEach((m) => ids.add(m.userId));
    if (!ids.size) active.filter((u) => u.permission === 'admin' || u.permission === 'pm').forEach((u) => ids.add(u.id));
  } else if (task.createdBy) ids.add(task.createdBy);
  if (blocker?.waitingOnId) ids.add(blocker.waitingOnId);
  ids.delete(blocker?.byId);
  return [...ids].filter((id) => active.some((u) => u.id === id));
}

/** Whole days since it was reported. */
export const blockerAgeDays = (blocker, now = Date.now()) => Math.max(0, Math.floor((now - (blocker?.at || now)) / 864e5));

/** Open blockers across tasks, oldest first. */
export const openBlockers = (tasks) => tasks.filter(hasBlocker).sort((a, b) => a.blocker.at - b.blocker.at);
