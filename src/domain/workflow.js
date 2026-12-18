import { applyPatches, scheduleProject } from './scheduling.js';
import { indexById, isFinished, isReady } from './tasks.js';
import { fmtShort } from './dates.js';

/**
 * Pure "what happens when a task changes" logic.
 * Given the full state and a change, returns everything that must be written:
 *   { tasks: [changed tasks], notifications: [new notifications], activity: entry }
 * The service layer saves it through the data adapter. No I/O here, so it is easy to test.
 *
 * Standalone tasks (projectId === null) have no dependencies and no cascade; their dates
 * are whatever the person set. Everything else cascades through the project schedule.
 */
export function changeTask({ state, taskId, patch, actor, today, idFn, now = Date.now() }) {
  const old = state.tasks.find((t) => t.id === taskId);
  const standalone = !old.projectId;
  const projectTasks = standalone ? [old] : state.tasks.filter((t) => t.projectId === old.projectId);
  const projectMs = standalone ? [] : state.milestones.filter((m) => m.projectId === old.projectId);
  const project = standalone ? null : state.projects.find((c) => c.id === old.projectId);
  const where = project ? ` in ${project.code || project.name}` : '';

  // 1. apply the change
  let next = projectTasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t));

  // 2. cascade dates through everything downstream (projects only)
  if (!standalone) {
    next = applyPatches(next, scheduleProject({ tasks: next, milestones: projectMs }, state.settings.schedule, today));
  }

  // 3. work out who needs to hear about it
  const beforeById = indexById(projectTasks);
  const afterById = indexById(next);
  const notifications = [];
  const mk = (userId, type, task, text) =>
    userId && userId !== actor.id &&
    notifications.push({
      id: idFn('n'), userId, type, taskId: task.id, projectId: task.projectId || null,
      text, createdAt: now, read: false, emailed: false,
    });

  const finishedNow = isFinished(afterById.get(taskId)) && !isFinished(beforeById.get(taskId));
  for (const t of next) {
    if (t.deleted || isFinished(t)) continue;
    const was = beforeById.get(t.id);
    const justUnblocked = finishedNow && (t.dependsOn || []).includes(taskId) && isReady(t, afterById) && !isReady(was, beforeById);
    if (justUnblocked) {
      mk(t.assigneeId, 'ready', t,
        `Your turn: “${t.title}”${where} is ready. “${afterById.get(taskId).title}” was just completed. Due ${fmtShort(t.due)}.`);
    } else if (was && was.due !== t.due && t.id !== taskId) {
      mk(t.assigneeId, 'moved', t, `Due date moved: “${t.title}”${where} is now due ${fmtShort(t.due)} (was ${fmtShort(was.due)}).`);
    }
  }
  const after = afterById.get(taskId);
  if (patch.assigneeId && patch.assigneeId !== old.assigneeId) {
    mk(patch.assigneeId, 'assigned', after,
      standalone
        ? `${actor.name} assigned you “${after.title}”, due ${fmtShort(after.due)}.`
        : `You were assigned “${after.title}”${where}, due ${fmtShort(after.due)}.`);
  }
  // Whoever handed out a standalone task hears when it is done.
  if (standalone && finishedNow && old.createdBy && old.createdBy !== old.assigneeId) {
    mk(old.createdBy, 'done', after, `${actor.name} completed “${after.title}”.`);
  }

  // 4. only write tasks that actually changed
  const oldById = new Map(projectTasks.map((t) => [t.id, t]));
  const changed = next.filter((t) => JSON.stringify(t) !== JSON.stringify(oldById.get(t.id)));
  const verb = patch.status === 'done' ? 'completed' : patch.status === 'inprogress' ? 'started' : patch.status === 'skip' ? 'skipped' : 'updated';
  const activity = {
    id: idFn('a'), at: now, by: actor.id, projectId: old.projectId || null, taskId,
    text: `${actor.name} ${verb} “${old.title}”`,
  };
  return { tasks: changed, notifications, activity, finishedNow };
}
