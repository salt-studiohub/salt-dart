// Duplicate a milestone of a live project: the milestone and its tasks are copied, ready to be worked again.
// Pure function (no database): the caller saves the result.
import { newId } from './instantiate.js';
import { applyPatches, scheduleProject } from './scheduling.js';

/** A milestone's own name: inside a module the title is stored as "Module · Milestone". */
export function ownName(m) {
  return m.moduleTitle && m.title.startsWith(m.moduleTitle) ? m.title.slice(m.moduleTitle.length).replace(/^[\s·:\-–—]+/, '') || m.title : m.title;
}

/** "Video 1" -> "Video 1 (copy)", then "Video 1 (copy 2)" ... so every title in the project stays distinct. */
export function copyName(m, existingTitles) {
  const base = ownName(m).replace(/\s*\(copy(?: \d+)?\)$/, '');
  const full = (n) => (m.moduleTitle ? `${m.moduleTitle} · ${n}` : n);
  const taken = new Set(existingTitles);
  let name = `${base} (copy)`;
  for (let i = 2; taken.has(full(name)); i++) name = `${base} (copy ${i})`;
  return { name, title: full(name) };
}

/**
 * @param milestone   the milestone to copy
 * @param milestones  every milestone of the project (deleted ones are ignored)
 * @param tasks       every task of the project (used to schedule the copy after anything it still waits for)
 * @returns { milestone, tasks } the new milestone and its new tasks (nothing else is touched)
 *
 * What the copy keeps: names, roles, people, workdays, the order, and which tasks wait for which inside the milestone.
 * What it starts fresh: every task is "to do" with no progress, note or link, and it is scheduled from `startFrom`.
 * A task that waited for something outside the milestone (an earlier milestone, say) still waits for it.
 */
export function duplicateMilestone({ milestone, milestones, tasks, schedule, startFrom, todayStr = startFrom, idFn = newId }) {
  const live = milestones.filter((x) => x.projectId === milestone.projectId && !x.deleted);
  const later = live.filter((x) => x.order > milestone.order).map((x) => x.order);
  const order = later.length ? (milestone.order + Math.min(...later)) / 2 : milestone.order + 1; // right after the original
  const { name, title } = copyName(milestone, live.map((x) => x.title));

  const { deleted, deletedWith, ...rest } = milestone;
  const copy = { ...rest, id: idFn('ms'), title, order, anchor: startFrom, lag: 0 };

  const src = tasks.filter((t) => t.milestoneId === milestone.id && !t.deleted).sort((a, b) => a.order - b.order);
  const ids = new Map(src.map((t) => [t.id, idFn('t')]));
  const fresh = src.map((t) => ({
    id: ids.get(t.id), projectId: t.projectId, milestoneId: copy.id, title: t.title, role: t.role,
    assigneeId: t.assigneeId ?? null, workDays: t.workDays, order: t.order,
    dependsOn: (t.dependsOn || []).map((d) => ids.get(d) ?? d),
    status: 'todo', link: '', driveTemplate: t.driveTemplate || '', note: '',
    start: null, due: null, baseStart: null, baseDue: null,
  }));

  // schedule with the whole project in view so outside dependencies count, but keep only the new tasks' dates
  const newIds = new Set(fresh.map((t) => t.id));
  const patches = scheduleProject({ tasks: [...tasks.filter((t) => !t.deleted), ...fresh], milestones: [...live, copy] }, schedule, todayStr)
    .filter((p) => newIds.has(p.id));
  const scheduled = applyPatches(fresh, patches);
  scheduled.forEach((t) => { t.baseStart = t.start; t.baseDue = t.due; });
  return { milestone: copy, tasks: scheduled, name };
}
