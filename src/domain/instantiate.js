import { resolveTaskRefs } from './templates.js';
import { scheduleProject, applyPatches } from './scheduling.js';

let counter = 0;
export const newId = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/**
 * Turn a project template into real milestones and tasks.
 * Modules repeat, milestones inside a module repeat, and everything is COPIED here: the project owns its
 * milestones and tasks from now on, so later template edits never change a running project.
 *
 * @param projectTpl      a project template (items = modules)
 * @param moduleTemplates the module templates (items = milestones)
 * @param workflows       the milestone templates (tasks)
 * @param project         { id, startDate, ... }
 * @param counts          { [moduleItemId]: n, [moduleItemId/milestoneItemId]: n } repeat counts
 * @param roleMap         { LD: userId, ... } default assignee per role
 */
export function instantiateProject({ projectTpl, moduleTemplates = [], workflows: rawWorkflows, taskTemplates = [], project, counts = {}, roleMap = {}, schedule, idFn = newId }) {
  const workflows = resolveTaskRefs(rawWorkflows, taskTemplates);
  const milestones = [];
  const tasks = [];
  const groups = {}; // project item id -> [milestone ids of all its module instances]
  const terminals = {}; // milestone id -> [task ids nothing depends on]
  const roots = {}; // milestone id -> [task ids with no dependencies]
  const fill = (title, n, m) => String(title).replace('{n}', n).replace('{m}', m);

  for (const item of projectTpl.items) {
    const mod = moduleTemplates.find((x) => x.id === item.module);
    if (!mod) throw new Error(`Unknown module ${item.module}`);
    const modCount = item.repeat ? counts[item.id] ?? item.repeat.default : 1;
    groups[item.id] = [];

    for (let m = 1; m <= modCount; m++) {
      const moduleId = idFn('mod');
      const moduleTitle = fill(item.title, m, m);
      const modLag = (m - 1) * (item.stagger || 0);
      const inModule = {}; // module item id -> [milestone ids in this module instance]

      for (const mItem of mod.items) {
        const wf = workflows.find((w) => w.id === mItem.workflow);
        if (!wf) throw new Error(`Unknown milestone template ${mItem.workflow}`);
        const msCount = mItem.repeat ? counts[`${item.id}/${mItem.id}`] ?? mItem.repeat.default : 1;
        inModule[mItem.id] = [];

        for (let n = 1; n <= msCount; n++) {
          const ms = {
            id: idFn('ms'), projectId: project.id,
            title: fill(mItem.title, n, m), goal: wf.goal, workflowId: wf.id, workflowVersion: wf.version,
            group: item.id, moduleId, moduleTitle, moduleOrder: m,
            order: milestones.length, anchor: project.startDate, lag: modLag + (n - 1) * (mItem.stagger || 0),
          };
          milestones.push(ms);
          groups[item.id].push(ms.id);
          inModule[mItem.id].push(ms.id);

          const keyToId = Object.fromEntries(wf.tasks.map((t) => [t.key, idFn('t')]));
          const dependedOn = new Set(wf.tasks.flatMap((t) => t.dependsOn));
          terminals[ms.id] = wf.tasks.filter((t) => !dependedOn.has(t.key)).map((t) => keyToId[t.key]);
          roots[ms.id] = wf.tasks.filter((t) => t.dependsOn.length === 0).map((t) => keyToId[t.key]);
          wf.tasks.forEach((t, idx) => {
            tasks.push({
              id: keyToId[t.key], projectId: project.id, milestoneId: ms.id, title: t.title, role: t.role,
              assigneeId: roleMap[t.role] || null, workDays: t.workDays, dependsOn: t.dependsOn.map((k) => keyToId[k]),
              status: 'todo', order: idx, link: '', driveTemplate: t.driveTemplate || '', note: '',
              start: null, due: null, baseStart: null, baseDue: null,
            });
          });
        }
      }

      // Inside the module: a milestone waits for the milestones it is "after".
      for (const mItem of mod.items) {
        if (!mItem.after?.length) continue;
        const upstream = mItem.after.flatMap((a) => inModule[a] || []).flatMap((id) => terminals[id]);
        for (const msId of inModule[mItem.id]) {
          for (const rootId of roots[msId]) {
            const t = tasks.find((x) => x.id === rootId);
            t.dependsOn = [...new Set([...t.dependsOn, ...upstream])];
          }
        }
      }
    }
  }

  // Between modules: the first tasks of a module wait for the last tasks of the modules it is "after".
  for (const item of projectTpl.items) {
    if (!item.after?.length) continue;
    const upstream = item.after.flatMap((g) => groups[g] || []).flatMap((msId) => terminals[msId]);
    for (const msId of groups[item.id]) {
      for (const rootId of roots[msId]) {
        const t = tasks.find((x) => x.id === rootId);
        t.dependsOn = [...new Set([...t.dependsOn, ...upstream])];
      }
    }
  }

  // Initial schedule becomes the baseline (the plan we compare against later).
  const patched = applyPatches(tasks, scheduleProject({ tasks, milestones }, schedule, project.startDate));
  patched.forEach((t) => {
    t.baseStart = t.start;
    t.baseDue = t.due;
  });
  return { milestones, tasks: patched };
}

/**
 * Add ONE milestone, copied from a milestone template, to a project that is already running.
 * Tasks are assigned by the project's role map and scheduled from `startFrom`; the result is their baseline.
 * Existing tasks are untouched (nothing in the new milestone waits for them).
 */
export function instantiateMilestone({ workflow, taskTemplates = [], project, milestone, roleMap = {}, schedule, startFrom, idFn = newId }) {
  const [wf] = resolveTaskRefs([workflow], taskTemplates);
  const ms = { ...milestone, goal: wf.goal || '', workflowId: wf.id, workflowVersion: wf.version, anchor: startFrom };
  const keyToId = Object.fromEntries(wf.tasks.map((t) => [t.key, idFn('t')]));
  const tasks = wf.tasks.map((t, idx) => ({
    id: keyToId[t.key], projectId: project.id, milestoneId: ms.id, title: t.title, role: t.role,
    assigneeId: roleMap[t.role] || null, workDays: t.workDays, dependsOn: t.dependsOn.map((k) => keyToId[k]),
    status: 'todo', order: idx, link: '', driveTemplate: t.driveTemplate || '', note: '', start: null, due: null, baseStart: null, baseDue: null,
  }));
  const patched = applyPatches(tasks, scheduleProject({ tasks, milestones: [ms] }, schedule, startFrom));
  patched.forEach((t) => { t.baseStart = t.start; t.baseDue = t.due; });
  return { milestone: ms, tasks: patched };
}
