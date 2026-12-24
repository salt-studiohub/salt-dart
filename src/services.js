// Service layer: glues pure domain logic to the data adapter.
// Views call these functions; they never talk to the adapter or compute schedules themselves.

import { data } from './data/index.js';
import { changeTask } from './domain/workflow.js';
import { instantiateProject, newId } from './domain/instantiate.js';
import { scheduleProject, applyPatches } from './domain/scheduling.js';
import { addDays, fmtShort, nextWorkday, today, workdaysBetween } from './domain/dates.js';
import { instantiateMilestone } from './domain/instantiate.js';
import { duplicateMilestone } from './domain/duplicate.js';
import { typeById, typeOfKind } from './domain/projectTypes.js';
import { canDeleteGroup, buildGroup, buildGroupMessage, buildMessage } from './domain/messages.js';
import { prefsOf } from './domain/emailPrefs.js';
import { cleanAvatar } from './domain/avatar.js';
import { cleanNickname } from './domain/names.js';
import { currentUser } from './session.js';
import { cleanTeam, roleMapOf, teamChanges, teamOf } from './domain/team.js';
import { isFinished, isLive } from './domain/tasks.js';
import { blockerRecipients, makeBlocker, snoozeDate } from './domain/blockers.js';
import { canEditTemplate, canShare, descendants, isPrivate, ownedBy, teamParents } from './domain/access.js';
import { BLANK_TEMPLATE, normalizeModuleTemplate, normalizeProjectTemplate, normalizeWorkflow, taskFields, usedBy, withTaskTemplates } from './domain/templates.js';

const logEntry = (actor, projectId, taskId, text) => ({ id: newId('a'), at: Date.now(), by: actor.id, projectId: projectId || null, taskId: taskId || null, text });

async function persist(result) {
  await data.batch({ tasks: result.tasks, notifications: result.notifications, activity: [result.activity] });
}

/** Update a task (status, assignee, link, dates...). Cascades dates and creates notifications. */
export async function updateTask(taskId, patch, actor) {
  const result = changeTask({ state: data.getState(), taskId, patch, actor, today: today(), idFn: newId });
  await persist(result);
  return result;
}

export const startTask = (id, actor) => updateTask(id, { status: 'inprogress', actualStart: today() }, actor);
export const completeTask = (id, actor) => {
  const open = data.getState().tasks.find((t) => t.id === id)?.blocker;
  return updateTask(id, { status: 'done', completedDate: today(), ...(open ? { blocker: null } : {}) }, actor);  // finishing clears an open blocker
};
export const reopenTask = (id, actor) => updateTask(id, { status: 'todo', completedDate: null, actualStart: null }, actor);

/** A task inside a project milestone. */
export async function addTask(milestoneId, task, actor) {
  const state = data.getState();
  const ms = state.milestones.find((m) => m.id === milestoneId);
  const siblings = state.tasks.filter((t) => t.milestoneId === milestoneId && !t.deleted);
  const t = {
    id: newId('t'), projectId: ms.projectId, milestoneId, status: 'todo', link: '', note: '',
    driveTemplate: '', dependsOn: [], workDays: 1, role: Object.keys(state.settings.roles)[0], assigneeId: null,
    order: siblings.length, start: null, due: null, baseStart: null, baseDue: null, createdBy: actor.id, ...task,
  };
  const all = [...state.tasks, t].filter((x) => x.projectId === ms.projectId);
  const patched = applyPatches(all, scheduleProject({ tasks: all, milestones: state.milestones.filter((m) => m.projectId === ms.projectId) }, state.settings.schedule, today()));
  const mine = patched.find((x) => x.id === t.id);
  mine.baseStart = mine.start;
  mine.baseDue = mine.due;
  await data.batch({ tasks: [mine], activity: [logEntry(actor, ms.projectId, t.id, `${actor.name} added “${t.title}”`)] });
}

/**
 * A task that belongs to no project: personal to-dos, or something a supervisor hands to a person.
 * Dates are set directly (no template, no cascade).
 */
export async function addStandaloneTask({ title, assigneeId, start, due, link = '', note = '', kind = '' }, actor) {
  const state = data.getState();
  const startDate = start || today();
  const dueDate = due && due >= startDate ? due : startDate;
  const assignee = state.users.find((u) => u.id === assigneeId);
  const t = {
    id: newId('t'), projectId: null, milestoneId: null, title, role: assignee?.roleType || null, assigneeId: assigneeId || actor.id,
    workDays: Math.max(workdaysBetween(startDate, dueDate, state.settings.schedule), 1), dependsOn: [], status: 'todo',
    order: 0, link, note, kind, driveTemplate: '', start: startDate, due: dueDate, baseStart: startDate, baseDue: dueDate, createdBy: actor.id,
  };
  const notifications = t.assigneeId !== actor.id
    ? [{ id: newId('n'), userId: t.assigneeId, type: 'assigned', taskId: t.id, projectId: null, text: `${actor.name} assigned you “${title}”, due ${fmtShort(dueDate)}.`, createdAt: Date.now(), read: false, emailed: false }]
    : [];
  await data.batch({ tasks: [t], notifications, activity: [logEntry(actor, null, t.id, `${actor.name} added “${title}”`)] });
  return t;
}

export async function deleteTask(taskId, actor) {
  const t = data.getState().tasks.find((x) => x.id === taskId);
  await data.remove('tasks', taskId, actor.id);
  // anything that waited for it no longer waits (it inherits what the deleted task waited for)
  const dependants = data.getState().tasks.filter((x) => (x.dependsOn || []).includes(taskId));
  if (dependants.length) await data.put('tasks', dependants.map((x) => ({ ...x, dependsOn: [...new Set(x.dependsOn.filter((d) => d !== taskId).concat(t.dependsOn || []))] })));
  await data.put('activity', [logEntry(actor, t.projectId, taskId, `${actor.name} moved “${t.title}” to Trash`)]);
}

export async function createProject({ name, code, startDate, templateId, counts, roleMap, type }, actor) {
  const state = data.getState();
  const projectTpl = templateId === 'blank' ? BLANK_TEMPLATE : state.projectTemplates.find((c) => c.id === templateId);
  const kind = typeById(type) || typeById(typeOfKind(projectTpl.kind));
  // Whoever starts a project can manage it: they join the team as PM (alongside any PM already chosen).
  const team = teamOf({ roleMap });
  if (!team.some((m) => m.role === 'PM' && m.userId === actor.id)) team.push({ role: 'PM', userId: actor.id });
  const project = { id: newId('p'), name, code, startDate, templateId, type: kind?.id || null, kind: kind?.label || projectTpl.kind || 'Other', roleMap: roleMapOf(team), team, teamIds: [...new Set(team.map((m) => m.userId))], createdBy: actor.id, status: 'active' };
  const built = instantiateProject({
    projectTpl, moduleTemplates: state.moduleTemplates, workflows: state.workflows, taskTemplates: state.taskTemplates, project, counts, roleMap: project.roleMap, schedule: state.settings.schedule,
  });
  const { tasks } = built;
  // Runs and materials have no module layer: milestones stand on their own.
  const milestones = kind && !kind.modules ? built.milestones.map(({ moduleId, moduleTitle, moduleOrder, ...m }) => m) : built.milestones;
  const people = [...new Set(tasks.map((t) => t.assigneeId).filter((id) => id && id !== actor.id))];
  const notifications = people.map((userId) => ({
    id: newId('n'), userId, type: 'assigned', projectId: project.id,
    text: `You were added to ${code || name}. Your first tasks start ${fmtShort(tasks.filter((t) => t.assigneeId === userId).map((t) => t.start).sort()[0])}.`,
    createdAt: Date.now(), read: false, emailed: false,
  }));
  await data.batch({
    projects: [project], milestones, tasks, notifications,
    activity: [logEntry(actor, project.id, null, `${actor.name} created ${code || name} from “${projectTpl.name}”`)],
  });
  return project;
}

/**
 * Add a milestone to a live project. With `moduleId` it joins that module (and sits right after its last milestone);
 * without it the milestone stands on its own at the end. Its title is stored as "Module · Milestone", as in template-made projects.
 */
export async function addMilestone(projectId, title, actor, { moduleId = null, workflowId = null } = {}) {
  const state = data.getState();
  const project = state.projects.find((p) => p.id === projectId);
  const all = state.milestones.filter((m) => m.projectId === projectId && !m.deleted);
  const name = String(title).trim();
  let order = Math.max(-1, ...all.map((m) => m.order)) + 1, mod = {};
  const sib = moduleId ? all.filter((m) => m.moduleId === moduleId) : [];
  if (sib.length) {
    const last = Math.max(...sib.map((m) => m.order));
    const next = Math.min(Infinity, ...all.filter((m) => m.order > last).map((m) => m.order));
    order = Number.isFinite(next) ? (last + next) / 2 : last + 1; // slot it in right after the module's last milestone
    mod = { moduleId, moduleTitle: sib[0].moduleTitle, moduleOrder: sib[0].moduleOrder };
  }
  const ms = { id: newId('ms'), projectId, title: mod.moduleTitle ? `${mod.moduleTitle} · ${name}` : name, goal: '', workflowId: null, group: 'custom', order, anchor: project.startDate, lag: 0, ...mod };
  const wf = workflowId && (state.allWorkflows || state.workflows).find((w) => w.id === workflowId);
  if (wf) { // copy the template's tasks in: this project owns them from now on
    const built = instantiateMilestone({ workflow: wf, taskTemplates: state.allTaskTemplates || state.taskTemplates || [], project, milestone: ms, roleMap: project.roleMap || {}, schedule: state.settings.schedule, startFrom: nextWorkday(today(), state.settings.schedule) });
    const people = [...new Set(built.tasks.map((t) => t.assigneeId).filter((u) => u && u !== actor.id))];
    await data.batch({
      milestones: [built.milestone], tasks: built.tasks,
      notifications: people.map((userId) => ({ id: newId('n'), userId, type: 'assigned', taskId: null, projectId, text: `${actor.name} added “${name}” to ${project.code || project.name} with ${built.tasks.filter((t) => t.assigneeId === userId).length} of your tasks.`, createdAt: Date.now(), read: false, emailed: false })),
      activity: [logEntry(actor, projectId, null, `${actor.name} added milestone “${name}” from the “${wf.name}” template`)],
    });
    return built.milestone;
  }
  await data.batch({ milestones: [ms], activity: [logEntry(actor, projectId, null, `${actor.name} added milestone “${name}”`)] });
  return ms;
}

/**
 * Duplicate a milestone with its tasks (domain/duplicate.js). The copy sits right after the original, every task starts fresh,
 * and people with tasks in it hear about it, as with a milestone added from a template.
 */
export async function duplicateMilestoneById(id, actor) {
  const s = data.getState();
  const m = s.milestones.find((x) => x.id === id && !x.deleted);
  if (!m) return null;
  const project = s.projects.find((p) => p.id === m.projectId);
  const schedule = s.settings.schedule;
  const built = duplicateMilestone({
    milestone: m,
    milestones: s.milestones.filter((x) => x.projectId === m.projectId),
    tasks: s.tasks.filter((t) => t.projectId === m.projectId),
    schedule, startFrom: nextWorkday(today(), schedule), todayStr: today(),
  });
  const people = [...new Set(built.tasks.map((t) => t.assigneeId).filter((u) => u && u !== actor.id))];
  await data.batch({
    milestones: [built.milestone], tasks: built.tasks,
    notifications: people.map((userId) => ({ id: newId('n'), userId, type: 'assigned', taskId: null, projectId: m.projectId, text: `${actor.name} added “${built.name}” to ${project.code || project.name} with ${built.tasks.filter((t) => t.assigneeId === userId).length} of your tasks.`, createdAt: Date.now(), read: false, emailed: false })),
    activity: [logEntry(actor, m.projectId, null, `${actor.name} duplicated “${m.title}” (${built.tasks.length} ${built.tasks.length === 1 ? 'task' : 'tasks'})`)],
  });
  return built;
}

/** A new module is a titled box with its first milestone inside it. */
export async function addModule(projectId, moduleName, firstMilestone, actor) {
  const state = data.getState();
  const all = state.milestones.filter((m) => m.projectId === projectId && !m.deleted);
  const project = state.projects.find((p) => p.id === projectId);
  const moduleId = newId('mod'), moduleTitle = String(moduleName).trim();
  const ms = {
    id: newId('ms'), projectId, title: `${moduleTitle} · ${String(firstMilestone || 'Getting started').trim()}`, goal: '', workflowId: null, group: 'custom',
    order: Math.max(-1, ...all.map((m) => m.order)) + 1, anchor: project.startDate, lag: 0,
    moduleId, moduleTitle, moduleOrder: Math.max(-1, ...all.map((m) => m.moduleOrder ?? -1)) + 1,
  };
  await data.batch({ milestones: [ms], activity: [logEntry(actor, projectId, null, `${actor.name} added module “${moduleTitle}”`)] });
  return ms;
}

/** Rename. `name` is the milestone's own name; inside a module the module's name is kept in front ("Module 1 · Video 1"). */
export async function renameMilestone(id, name, actor) {
  const m = data.getState().milestones.find((x) => x.id === id);
  const clean = String(name).trim();
  if (!clean) return;
  const title = m.moduleTitle ? `${m.moduleTitle} · ${clean}` : clean;
  await data.batch({ milestones: [{ ...m, title }], activity: actor ? [logEntry(actor, m.projectId, null, `${actor.name} renamed “${m.title}” to “${title}”`)] : [] });
}

/** Rename a module: every milestone inside it carries the module's name in its title, so they all update. */
export async function renameModule(projectId, moduleId, name, actor) {
  const s = data.getState();
  const clean = String(name).trim();
  const list = s.milestones.filter((m) => m.projectId === projectId && m.moduleId === moduleId && !m.deleted);
  if (!clean || !list.length) return;
  const old = list[0].moduleTitle;
  const next = list.map((m) => ({ ...m, moduleTitle: clean, title: m.title.startsWith(old) ? clean + m.title.slice(old.length) : `${clean} · ${m.title}` }));
  await data.batch({ milestones: next, activity: [logEntry(actor, projectId, null, `${actor.name} renamed module “${old}” to “${clean}”`)] });
}

/** Remove milestones (one, or a whole module's): they and their tasks go to Trash together (an admin can restore them as a set).
 *  Tasks elsewhere stop waiting for what was removed and the rest of the schedule is recomputed. */
export async function removeMilestones(ids, actor, label) {
  const s = data.getState();
  const gone = new Set(ids);
  const ms = s.milestones.filter((x) => gone.has(x.id) && !x.deleted);
  if (!ms.length) return 0;
  const projectId = ms[0].projectId;
  const mine = s.tasks.filter((t) => gone.has(t.milestoneId) && !t.deleted);
  const taskIds = new Set(mine.map((t) => t.id));
  const stamp = { at: Date.now(), by: actor.id };
  const inherit = new Map(mine.map((t) => [t.id, (t.dependsOn || []).filter((d) => !taskIds.has(d))]));
  const survivors = s.tasks.filter((t) => t.projectId === projectId && !t.deleted && !gone.has(t.milestoneId))
    .map((t) => ((t.dependsOn || []).some((d) => taskIds.has(d)) ? { ...t, dependsOn: [...new Set(t.dependsOn.flatMap((d) => (taskIds.has(d) ? inherit.get(d) : [d])))] } : t));
  const moved = applyPatches(survivors, scheduleProject({ tasks: survivors, milestones: s.milestones.filter((x) => x.projectId === projectId && !x.deleted && !gone.has(x.id)) }, s.settings.schedule, today()));
  const changed = moved.filter((t) => JSON.stringify(t) !== JSON.stringify(s.tasks.find((x) => x.id === t.id)));
  await data.batch({
    milestones: ms.map((m) => ({ ...m, deleted: stamp })),
    tasks: [...mine.map((t) => ({ ...t, deleted: stamp, deletedWith: t.milestoneId })), ...changed],
    activity: [logEntry(actor, projectId, null, `${actor.name} removed ${label || `milestone “${ms[0].title}”`} (${mine.length} ${mine.length === 1 ? 'task' : 'tasks'})`)],
  });
  return mine.length;
}
export const removeMilestone = (id, actor) => removeMilestones([id], actor);
/** Restoring a milestone from Trash brings back the tasks that went with it. */
export async function restoreMilestone(id) {
  const s = data.getState();
  const back = s.tasks.filter((t) => t.deletedWith === id).map(({ deleted, deletedWith, ...t }) => t);
  const m = s.milestones.find((x) => x.id === id);
  const { deleted, ...rest } = m;
  await data.batch({ milestones: [rest], tasks: back });
}

// ---------- templates ----------
const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '.');

/** Change who is on a project. Open tasks that belonged to the old arrangement move (see domain/team.js); people hear about it. */
export async function saveProjectTeam(projectId, team, actor) {
  const s = data.getState();
  const project = s.projects.find((p) => p.id === projectId);
  const oldTeam = teamOf(project), newTeam = cleanTeam(team);
  const open = s.tasks.filter((t) => t.projectId === projectId && isLive(t) && !isFinished(t));
  const moves = teamChanges(oldTeam, newTeam, open);
  const label = project.code || project.name;
  const per = {};
  moves.forEach((m) => { if (m.to && m.to !== actor.id) per[m.to] = (per[m.to] || 0) + 1; });
  const wasIn = new Set(oldTeam.map((m) => m.userId));
  const notifications = [
    ...Object.entries(per).map(([userId, n]) => ({ id: newId('n'), userId, type: 'assigned', taskId: null, projectId, text: `${actor.name} assigned you ${n} ${n === 1 ? 'task' : 'tasks'} in ${label}.`, createdAt: Date.now(), read: false, emailed: false })),
    ...[...new Set(newTeam.map((m) => m.userId))].filter((id) => !wasIn.has(id) && id !== actor.id && !per[id])
      .map((userId) => ({ id: newId('n'), userId, type: 'assigned', taskId: null, projectId, text: `${actor.name} added you to the ${label} team.`, createdAt: Date.now(), read: false, emailed: false })),
  ];
  await data.batch({
    projects: [{ ...project, team: newTeam, teamIds: [...new Set(newTeam.map((m) => m.userId))], roleMap: roleMapOf(newTeam) }],
    tasks: moves.map((m) => ({ ...m.task, assigneeId: m.to })),
    notifications,
    activity: [logEntry(actor, projectId, null, `updated the team${moves.length ? ` (${moves.length} ${moves.length === 1 ? 'task' : 'tasks'} reassigned)` : ''}`)],
  });
  return { moved: moves.length };
}

// ---------- templates: ownership, sharing, saving ----------
const ALL = { workflows: 'allWorkflows', moduleTemplates: 'allModuleTemplates', projectTemplates: 'allProjectTemplates', taskTemplates: 'allTaskTemplates' };
const me = () => currentUser();
/** New templates belong to their creator and start private. Existing ones keep their owner. */
function claim(kind, doc, visibility = 'private') {
  if (data.getState()[ALL[kind]].some((x) => x.id === doc.id)) return doc;
  return { ...doc, ownerId: me().id, visibility };
}

export async function saveWorkflow(w) {
  const doc = claim('workflows', normalizeWorkflow({ ...w, version: stamp() }));
  await saveTemplateTree({ workflows: [doc], visibility: doc.visibility || 'team' });
  return doc;
}
export async function saveProjectTemplate(p) {
  const doc = claim('projectTemplates', normalizeProjectTemplate({ ...p, version: stamp() }));
  await data.put('projectTemplates', [doc]);
  return doc;
}
export async function saveTaskTemplate(t) {
  await saveTemplateTree({ taskTemplates: [{ ...t, workDays: Math.max(0, Number(t.workDays) || 0), version: stamp() }] });
}
export async function saveModuleTemplate(m) {
  const doc = claim('moduleTemplates', normalizeModuleTemplate({ ...m, version: stamp() }));
  await data.put('moduleTemplates', [doc]);
  return doc;
}

/**
 * Save several boxes edited together on one screen. `visibility` is the root box's: new boxes start with it,
 * and when it is "team" any of your private boxes it uses are shared too (a team template can't depend on a private box).
 */
export async function saveTemplateTree({ workflows = [], modules = [], projects = [], taskTemplates = [], visibility = 'private' }) {
  const s = data.getState(), u = me();
  const known = new Map(s.allTaskTemplates.map((t) => [t.id, t]));
  const fields = (t) => JSON.stringify({ name: t.name, role: t.role || '', workDays: t.workDays, driveTemplate: t.driveTemplate || '' });
  // 1. every task has a task template: new ones are created, edited ones updated (or detached if they are not yours to change)
  const tt = new Map();
  const fixed = withTaskTemplates(workflows, [], () => newId('tt'));
  fixed.taskTemplates.forEach((t) => tt.set(t.id, { ...t, ownerId: u.id, visibility }));
  fixed.workflows.forEach((w) => w.tasks.forEach((t) => {
    if (tt.has(t.ref)) return;
    const cur = known.get(t.ref), f = taskFields(t);
    if (!cur) tt.set(t.ref, { id: t.ref, ...f, ownerId: u.id, visibility, version: stamp() });
    else if (fields(cur) !== fields(f)) {
      if (canEditTemplate(cur, u)) tt.set(t.ref, { ...cur, ...f, version: stamp() });
      else { const ref = newId('tt'); t.ref = ref; tt.set(ref, { id: ref, ...f, ownerId: u.id, visibility, version: stamp() }); }
    }
  }));
  taskTemplates.forEach((t) => {
    const cur = known.get(t.id);
    if (!cur) tt.set(t.id, { ...t, ownerId: u.id, visibility: t.visibility || 'private' });
    else if (canEditTemplate(cur, u)) tt.set(t.id, { ...cur, ...t });
  });
  if (visibility === 'team') fixed.workflows.forEach((w) => w.tasks.forEach((t) => {
    const c = tt.get(t.ref) || known.get(t.ref);
    if (c && isPrivate(c) && c.ownerId === u.id) tt.set(t.ref, { ...c, visibility: 'team' });
  }));
  const sync = (t) => { const n = tt.get(t.ref); return n ? { ...t, title: n.name, role: n.role, workDays: n.workDays, driveTemplate: n.driveTemplate || '' } : t; };
  // 2. milestones you can edit that use a changed task template are updated now; everyone else's resolve it when a project is created
  const saving = new Set(fixed.workflows.map((w) => w.id));
  const pushed = s.allWorkflows.filter((w) => !saving.has(w.id) && canEditTemplate(w, u) && w.tasks.some((t) => tt.has(t.ref)))
    .map((w) => ({ ...w, tasks: w.tasks.map(sync) }));
  fixed.workflows.forEach((w) => { w.tasks = w.tasks.map(sync); });
  const norm = (kind, doc, f) => claim(kind, f({ ...doc, version: stamp() }), visibility);
  await data.batch({
    taskTemplates: [...tt.values()],
    workflows: [...fixed.workflows.map((w) => norm('workflows', w, normalizeWorkflow)), ...pushed.map((w) => normalizeWorkflow({ ...w, version: stamp() }))],
    moduleTemplates: modules.map((m) => norm('moduleTemplates', m, normalizeModuleTemplate)),
    projectTemplates: projects.map((p) => norm('projectTemplates', p, normalizeProjectTemplate)),
  });
}

const PREFIX = { taskTemplates: 'tt', workflows: 'wf', moduleTemplates: 'mt', projectTemplates: 'pt' };
/** "Make my copy": always private and yours. A milestone copy gets its own task templates; modules and projects keep pointing at the same boxes. */
export async function duplicateTemplate(kind, id) {
  const src = data.getState()[kind].find((x) => x.id === id);
  const copy = { ...JSON.parse(JSON.stringify(src)), ...ownedBy(me(), 'private') };
  copy.id = newId(PREFIX[kind]);
  copy.name = `${src.name} (copy)`;
  copy.version = stamp();
  if (kind === 'workflows') {
    copy.tasks.forEach((t) => { delete t.ref; });
    const d = withTaskTemplates([copy], [], () => newId('tt'));
    await data.batch({ taskTemplates: d.taskTemplates.map((t) => ({ ...t, ...ownedBy(me(), 'private') })), workflows: d.workflows });
    return d.workflows[0];
  }
  await data.put(kind, [copy]);
  return copy;
}

/** Share with the team (the whole tree under it goes along) or make private again (not while a team template still uses it). */
export async function setVisibility(kind, id, visibility) {
  const s = data.getState(), u = me();
  const doc = s[ALL[kind]].find((x) => x.id === id);
  if (!doc || !canShare(doc, u)) return { ok: false, reason: 'Only the person who made a template can change who sees it.' };
  const ops = {};
  const put = (k, d) => { (ops[k] ||= []).push({ ...d, visibility }); };
  if (visibility === 'team') {
    put(kind, doc);
    descendants(kind, id, s).forEach((d) => { const x = s[ALL[d.kind]].find((y) => y.id === d.id); if (x && isPrivate(x) && x.ownerId === u.id) put(d.kind, x); });
  } else {
    const users = teamParents(kind, id, s);
    if (users.length) return { ok: false, reason: `Used by ${users.map((x) => x.name).join(', ')}. Make those private first.` };
    put(kind, doc);
  }
  await data.batch(ops);
  return { ok: true };
}

/** Soft delete. A box that another template still uses can't be deleted, and you can only delete what you may edit. */
export async function deleteTemplate(kind, id, actor) {
  const s = data.getState();
  const doc = s[kind].find((x) => x.id === id);
  if (!doc || !canEditTemplate(doc, actor)) return { ok: false, reason: 'You can only delete templates you made.' };
  const users = kind === 'taskTemplates' ? usedBy.task(id, s.workflows) : kind === 'workflows' ? usedBy.workflow(id, s.moduleTemplates) : kind === 'moduleTemplates' ? usedBy.module(id, s.projectTemplates) : [];
  if (users.length) return { ok: false, reason: `Used by: ${users.map((u) => u.name).join(', ')}. Remove it from those first.` };
  await data.remove(kind, id, actor.id);
  return { ok: true };
}

export async function saveRoles(roles) {
  await data.saveSettings({ ...data.getState().settings, roles });
}

// ---------- the rest ----------
export const markRead = async (ids) => {
  const list = data.getState().notifications.filter((n) => ids.includes(n.id) && !n.read).map((n) => ({ id: n.id, read: true }));
  if (list.length) await data.patch({ notifications: list });
};
export async function sendMessage(from, to, text, ref = null) {
  const built = buildMessage({ from, to, text, ref });
  if (!built) return null;
  await data.batch({ messages: [built.message], notifications: [built.notification] });
  return built.message;
}
/** Opening a conversation reads it: marks their messages to me, and the matching bell items, as read. */
export async function markThreadRead(meId, otherId) {
  const s = data.getState();
  const ms = s.messages.filter((m) => m.toId === meId && m.fromId === otherId && !m.read).map((m) => ({ id: m.id, read: true }));
  const ns = s.notifications.filter((n) => n.type === 'message' && n.userId === meId && n.fromId === otherId && !n.read).map((n) => ({ id: n.id, read: true }));
  if (ms.length || ns.length) await data.patch({ messages: ms, notifications: ns });
}
// ---------- group chats ----------
export async function createGroup({ name, memberIds }, creator) {
  const group = buildGroup({ name, memberIds, creator });
  if (!group) return null;
  await data.put('groups', [group]);
  return group;
}
export async function sendGroupMessage(from, group, text, ref = null) {
  const built = buildGroupMessage({ from, group, text, ref });
  if (!built) return null;
  await data.batch({ messages: [built.message], notifications: built.notifications });
  return built.message;
}
export async function markGroupRead(meId, groupId) {
  const s = data.getState();
  const ms = s.messages.filter((m) => m.groupId === groupId && m.fromId !== meId && !(m.readBy || []).includes(meId)).map((m) => ({ id: m.id, readBy: [...(m.readBy || []), meId] }));
  const ns = s.notifications.filter((n) => n.groupId === groupId && n.userId === meId && !n.read).map((n) => ({ id: n.id, read: true }));
  if (ms.length || ns.length) await data.patch({ messages: ms, notifications: ns });
}
/** Delete a group chat for everyone. Soft delete: it goes to Trash and an admin can restore it. */
export async function deleteGroup(groupId, actor) {
  const g = data.getState().groups.find((x) => x.id === groupId);
  if (!g || !canDeleteGroup(g, actor)) return false;
  await data.remove('groups', groupId, actor.id);
  return true;
}
/** Rename, add people, or leave. Anyone in the group can do this. */
export async function updateGroup(groupId, { name, memberIds }) {
  const g = data.getState().groups.find((x) => x.id === groupId);
  if (!g) return;
  await data.put('groups', [{ ...g, name: String(name ?? g.name).trim().slice(0, 60) || g.name, memberIds: [...new Set(memberIds ?? g.memberIds)] }]);
}

// ---------- email preferences (each person sets their own) ----------
export async function saveEmailPrefs(userId, patch) {
  const u = data.getState().users.find((x) => x.id === userId);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; // so the scheduled sender knows what "8:00" means for this person
  await data.put('users', [{ ...u, emailPrefs: { ...prefsOf(u), ...patch, tz } }]);
}
/** A person's own look: avatar (null goes back to initials) and nickname (empty clears it). Only these two fields are theirs to change. */
export async function saveProfile(userId, { avatar, nickname }) {
  const u = data.getState().users.find((x) => x.id === userId);
  const { avatar: _a, nickname: _n, ...rest } = u;
  const c = avatar ? cleanAvatar(avatar) : null, nick = cleanNickname(nickname);
  await data.put('users', [{ ...rest, ...(c ? { avatar: c } : {}), ...(nick ? { nickname: nick } : {}) }]);
}
export async function saveUser(user) { await data.put('users', [user]); }
export async function saveHealthRules(health) { await data.saveSettings({ ...data.getState().settings, health }); }
export async function saveSchedule(schedule) { await data.saveSettings({ ...data.getState().settings, schedule }); }
// ---------- backups (prototype: snapshots kept in this browser; production: nightly export to a private Git repo) ----------
const SNAP_INDEX = 'dart-snapshots', SNAP_MAX = 10;
const readIndex = () => { try { return JSON.parse(localStorage.getItem(SNAP_INDEX) || '[]'); } catch { return []; } };
export const listSnapshots = () => readIndex().sort((a, b) => b.at - a.at);
export const snapshotJson = (id) => localStorage.getItem(`dart-snap-${id}`);

/** Take a snapshot of everything now. Keeps the newest 10; if the browser runs out of room, the oldest go first. */
export async function createSnapshot(label = 'Manual') {
  const body = JSON.stringify(data.exportAll());
  const entry = { id: `s${Date.now().toString(36)}`, at: Date.now(), label, size: body.length };
  let index = listSnapshots();
  const write = () => localStorage.setItem(`dart-snap-${entry.id}`, body);
  for (;;) {
    try { write(); break; } catch {
      const oldest = index[index.length - 1];
      if (!oldest) throw new Error('This browser has no room left for a backup. Download one instead.');
      localStorage.removeItem(`dart-snap-${oldest.id}`); index = index.slice(0, -1);
    }
  }
  index = [entry, ...index];
  index.slice(SNAP_MAX).forEach((e) => localStorage.removeItem(`dart-snap-${e.id}`));
  localStorage.setItem(SNAP_INDEX, JSON.stringify(index.slice(0, SNAP_MAX)));
  await recordBackup();
  return entry;
}
/** Once a day, on first use: the prototype's stand-in for the nightly backup. */
export async function autoSnapshot() {
  const newest = listSnapshots()[0];
  if (!newest || Date.now() - newest.at > 20 * 3600 * 1000) await createSnapshot('Automatic');
}
export async function restoreSnapshot(id) {
  const body = snapshotJson(id);
  if (!body) throw new Error('That backup is no longer available.');
  await createSnapshot('Before restore'); // so a restore can itself be undone
  await data.importAll(JSON.parse(body));
}
export function deleteSnapshot(id) {
  localStorage.removeItem(`dart-snap-${id}`);
  localStorage.setItem(SNAP_INDEX, JSON.stringify(readIndex().filter((e) => e.id !== id)));
}

export async function recordBackup() { await data.saveMeta({ lastBackupAt: Date.now(), lastBackupOk: true }); }
export { addDays };


// ---------- blockers ----------

/** "I'm blocked": record why, and tell the project's PMs (and the person it waits on). */
export async function reportBlocker(taskId, { reason, waitingOnId }, actor) {
  const state = data.getState();
  const task = state.tasks.find((t) => t.id === taskId);
  const blocker = task && makeBlocker({ reason, waitingOnId }, actor);
  if (!blocker) return { ok: false, reason: 'Say what is in the way.' };
  const project = state.projects.find((p) => p.id === task.projectId);
  const where = project ? ` in ${project.code || project.name}` : '';
  const waiting = state.users.find((u) => u.id === blocker.waitingOnId);
  const text = `${actor.name} is blocked on “${task.title}”${where}: ${blocker.reason}${waiting ? ` (waiting on ${waiting.name})` : ''}`;
  const notifications = blockerRecipients(task, project, state.users, blocker).map((userId) => ({
    id: newId('n'), userId, type: 'blocker', taskId, projectId: task.projectId || null, text, createdAt: Date.now(), read: false, emailed: false,
  }));
  await data.batch({ tasks: [{ ...task, blocker, snoozeUntil: null }], notifications, activity: [logEntry(actor, task.projectId, taskId, `${actor.name} reported a blocker on “${task.title}”: ${blocker.reason}`)] });
  return { ok: true, notified: notifications.length };
}

/** Clear a blocker. The person who reported it hears about it if someone else cleared it. */
export async function resolveBlocker(taskId, actor) {
  const state = data.getState();
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task?.blocker) return { ok: false };
  const by = task.blocker.byId;
  const notifications = by && by !== actor.id
    ? [{ id: newId('n'), userId: by, type: 'blocker', taskId, projectId: task.projectId || null, text: `${actor.name} marked the blocker on “${task.title}” as resolved.`, createdAt: Date.now(), read: false, emailed: false }]
    : [];
  await data.batch({ tasks: [{ ...task, blocker: null }], notifications, activity: [logEntry(actor, task.projectId, taskId, `${actor.name} resolved the blocker on “${task.title}”`)] });
  return { ok: true };
}

/** "Still working": no overdue prompt on this task for a couple of days. */
export async function snoozeTask(taskId, actor) {
  const task = data.getState().tasks.find((t) => t.id === taskId);
  if (!task) return;
  await data.batch({ tasks: [{ ...task, snoozeUntil: snoozeDate(today()) }], activity: [logEntry(actor, task.projectId, taskId, `${actor.name} is still working on “${task.title}”`)] });
}
