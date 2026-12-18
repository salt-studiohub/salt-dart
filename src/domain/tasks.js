// Task state helpers. `status` is one of: todo | inprogress | done | skip

export const STATUS = {
  todo: 'To do',
  inprogress: 'In progress',
  done: 'Done',
  skip: 'Skipped',
};

export const isFinished = (t) => t.status === 'done' || t.status === 'skip';
export const isLive = (t) => !t.deleted;

export function predecessors(task, byId) {
  return (task.dependsOn || []).map((id) => byId.get(id)).filter(Boolean);
}

/** Waiting on someone else. */
export function isBlocked(task, byId) {
  return !isFinished(task) && predecessors(task, byId).some((p) => !isFinished(p));
}

/** Not finished and nothing in its way. */
export function isReady(task, byId) {
  return !isFinished(task) && !isBlocked(task, byId);
}

export const isOverdue = (task, todayStr) => !isFinished(task) && !!task.due && task.due < todayStr;

export function indexById(tasks) {
  return new Map(tasks.filter(isLive).map((t) => [t.id, t]));
}

/** The unfinished predecessors that are holding a task up. */
export function blockers(task, byId) {
  return predecessors(task, byId).filter((p) => !isFinished(p));
}
