import test from 'node:test';
import assert from 'node:assert/strict';
import { addWorkdays, endDate, nextWorkday } from '../src/domain/dates.js';
import { instantiateProject } from '../src/domain/instantiate.js';
import { scheduleProject, applyPatches } from '../src/domain/scheduling.js';
import { MODULE_TEMPLATES, PROJECT_TEMPLATES, WORKFLOWS } from '../src/domain/templates.js';
import { changeTask } from '../src/domain/workflow.js';
import { buildSeed } from '../src/data/seed.js';
import { withTaskTemplates, usedBy, normalizeWorkflow, normalizeProjectTemplate, rolesInTemplate } from '../src/domain/templates.js';
import { projectHealth } from '../src/domain/progress.js';

const schedule = { workweek: [1, 2, 3, 4, 5], holidays: ['2026-12-25'] };

test('workdays skip weekends and holidays', () => {
  assert.equal(nextWorkday('2026-12-19', schedule), '2026-12-21'); // Sat -> Mon
  assert.equal(addWorkdays('2026-12-24', 1, schedule), '2026-12-28'); // Fri 25 holiday, then weekend
  assert.equal(endDate('2026-12-21', 3, schedule), '2026-12-23');
  assert.equal(endDate('2026-12-21', 0, schedule), '2026-12-21'); // 0 days counts as 1
});

function makeProject(counts = { modules: 2 }) {
  let i = 0;
  const project = { id: 'c', startDate: '2026-12-21' };
  const tpl = PROJECT_TEMPLATES.find((c) => c.id === 'pt-standard');
  const out = instantiateProject({ projectTpl: tpl, moduleTemplates: MODULE_TEMPLATES, workflows: WORKFLOWS, project, counts, roleMap: { LD: 'u1', MM: 'u2' }, schedule, idFn: (p) => `${p}${i++}` });
  return { project, ...out };
}

test('template instantiation builds real dependencies and a baseline', () => {
  const { milestones, tasks } = makeProject();
  assert.equal(milestones.length, 1 + 1 + 2 * 2 + 1); // blueprint, shell, 2 modules x (canvas build + video), turnover
  assert.ok(milestones.filter((m) => m.moduleTitle === 'Module 2').length === 2, 'milestones know which module they belong to')
  assert.ok(tasks.every((t) => t.baseDue && t.baseStart));
  const prod = tasks.find((t) => t.title === 'Production');
  const deps = prod.dependsOn.map((id) => tasks.find((t) => t.id === id).title);
  assert.deepEqual(deps.sort(), ['Pre-production discussion and set-up', 'Prod logistics: snacks and meals']);
  // roles map to assignees
  assert.equal(prod.assigneeId, 'u2');
  // videos only start after the blueprint's last approvals
  const script = tasks.find((t) => t.title === 'Script draft');
  const blueprintEnd = tasks.filter((t) => t.title.startsWith('Blueprint') || t.title.startsWith('Section E')).map((t) => t.due).sort().pop();
  assert.ok(script.start > blueprintEnd);
});

test('completing a task late cascades dates and notifies the next owner', () => {
  const { milestones, tasks, project } = makeProject({ modules: 1 });
  const state = {
    projects: [{ ...project, code: 'T1', name: 'Test' }], milestones, tasks,
    settings: { schedule },
  };
  const pre = tasks.find((t) => t.title.startsWith('Pre-production'));
  const logi = tasks.find((t) => t.title === 'Prod logistics: snacks and meals');
  const prod = tasks.find((t) => t.title === 'Production');
  // Pre-production finishes 5 days late; logistics already done
  let ids = 0;
  const actor = { id: 'u9', name: 'Tester' };
  const done = (taskId, date) => changeTask({ state, taskId, patch: { status: 'done', completedDate: date }, actor, today: date, idFn: () => `x${ids++}` });

  let r = done(logi.id, logi.baseDue);
  state.tasks = state.tasks.map((t) => r.tasks.find((c) => c.id === t.id) || t);
  assert.equal(r.notifications.filter((n) => n.type === 'ready').length, 0, 'production still waits for pre-production');

  const lateDate = addWorkdays(pre.baseDue, 5, schedule);
  r = done(pre.id, lateDate);
  state.tasks = state.tasks.map((t) => r.tasks.find((c) => c.id === t.id) || t);
  const ready = r.notifications.find((n) => n.type === 'ready' && n.taskId === prod.id);
  assert.ok(ready, 'production owner is told it is their turn');
  assert.equal(ready.userId, 'u2');
  const newProd = state.tasks.find((t) => t.id === prod.id);
  assert.equal(newProd.start, addWorkdays(lateDate, 1, schedule));
  assert.ok(newProd.due > prod.baseDue, 'due date slipped');
  const health = projectHealth(state.tasks, lateDate);
  assert.ok(health.slip > 0);
});

test('an overdue unfinished task pushes its successors out', () => {
  const { milestones, tasks } = makeProject({ modules: 1 });
  const first = tasks.find((t) => t.title === 'Blueprint (A–D) draft');
  const much = '2027-03-01';
  const patches = scheduleProject({ tasks, milestones }, schedule, much);
  const after = applyPatches(tasks, patches);
  const sme = after.find((t) => t.title === 'Blueprint (A–D) SME approval');
  assert.ok(sme.start > much, 'successor starts after "today" because the draft is still open');
  assert.ok(first.baseDue < much);
});

test('seed data is internally consistent', () => {
  const s = buildSeed();
  assert.equal(s.projects.length, 5);
  const ids = new Set(s.tasks.map((t) => t.id));
  for (const t of s.tasks) for (const d of t.dependsOn) assert.ok(ids.has(d), 'dependency exists');
  assert.ok(s.tasks.some((t) => t.status === 'done'));
  assert.ok(s.tasks.some((t) => t.status === 'inprogress'));
});

test('seed has course developments, runs and standalone tasks', () => {
  const s = buildSeed();
  assert.deepEqual([...new Set(s.projects.map((p) => p.kind))].sort(), ['Course / Training Run', 'Course Development']);
  const solo = s.tasks.filter((t) => !t.projectId);
  assert.ok(solo.length >= 3);
  assert.ok(solo.every((t) => t.milestoneId === null && t.dependsOn.length === 0 && t.due));
});

test('standalone tasks: completing one notifies whoever assigned it, and nothing cascades', () => {
  const s = buildSeed();
  const task = s.tasks.find((t) => t.id === 's1'); // Jo assigned it to Ina
  const actor = s.users.find((u) => u.id === 'ina');
  let i = 0;
  const r = changeTask({ state: s, taskId: task.id, patch: { status: 'done', completedDate: '2026-12-18' }, actor, today: '2026-12-18', idFn: () => `z${i++}` });
  assert.equal(r.tasks.length, 1, 'only the task itself changes');
  const n = r.notifications.find((x) => x.type === 'done');
  assert.equal(n.userId, 'jo');
  assert.equal(n.projectId, null);
});

test('reassigning a standalone task notifies the new owner', () => {
  const s = buildSeed();
  const actor = s.users.find((u) => u.id === 'mara');
  const r = changeTask({ state: s, taskId: 's5', patch: { assigneeId: 'kai' }, actor, today: '2026-12-18', idFn: (p) => p + Math.random() });
  assert.ok(r.notifications.some((n) => n.type === 'assigned' && n.userId === 'kai'));
});

test('template normalisation makes loops impossible and drops dangling links', () => {
  const w = normalizeWorkflow({ id: 'w', name: 'x', tasks: [
    { key: 'a', title: 'A', role: 'LD', workDays: 1, dependsOn: ['b', 'ghost'] },
    { key: 'b', title: 'B', role: 'LD', workDays: '2', dependsOn: ['a'] },
  ] });
  assert.deepEqual(w.tasks[0].dependsOn, [], 'cannot wait for a task listed below it');
  assert.deepEqual(w.tasks[1].dependsOn, ['a']);
  assert.equal(w.tasks[1].workDays, 2);
  const p = normalizeProjectTemplate({ id: 'p', items: [{ id: 'x', after: ['y'] }, { id: 'y', after: ['x'] }] });
  assert.deepEqual(p.items[0].after, []);
});

test('a template built from scratch (three levels) can be instantiated, and counts repeat at each level', () => {
  const wf = { id: 'wf-x', name: 'Mini', goal: '', version: '1', tasks: [
    { key: 'a', title: 'Plan', role: 'PM', workDays: 2, dependsOn: [] },
    { key: 'b', title: 'Do', role: 'LD', workDays: 3, dependsOn: ['a'] } ] };
  const mod = { id: 'mt-x', name: 'Session', items: [{ id: 'm1', workflow: 'wf-x', title: 'Session {m} part {n}', repeat: { label: 'Parts', default: 1, max: 5 }, stagger: 1 }] };
  const tpl = { id: 'pt-x', kind: 'Workshop', name: 'Workshop', items: [{ id: 'one', module: 'mt-x', title: 'Session {n}', repeat: { label: 'Sessions', default: 2, max: 5 }, stagger: 1 }] };
  const out = instantiateProject({ projectTpl: tpl, moduleTemplates: [mod], workflows: [wf], project: { id: 'p', startDate: '2026-12-21' }, counts: { one: 3, 'one/m1': 2 }, roleMap: { PM: 'u1' }, schedule });
  assert.equal(out.milestones.length, 3 * 2);
  assert.equal(out.tasks.length, 3 * 2 * 2);
  assert.ok(out.milestones.some((m) => m.title === 'Session 2 part 1'));
  assert.deepEqual(rolesInTemplate(tpl, [mod], [wf]).sort(), ['LD', 'PM']);
});

import { buildMessage, threadBetween, unreadFor } from '../src/domain/messages.js';
test('messages: thread, unread, and a bell notification for the recipient', () => {
  const ina = { id: 'ina', name: 'Ina Cruz' }, jo = { id: 'jo', name: 'Jo Reyes' };
  const { message, notification } = buildMessage({ from: ina, to: jo, text: '  🎉 Congrats!  ' });
  assert.equal(message.text, '🎉 Congrats!');
  assert.equal(notification.userId, 'jo');
  assert.equal(notification.type, 'message');
  assert.equal(buildMessage({ from: ina, to: jo, text: '   ' }), null);
  const all = [message, { ...message, id: 'x', fromId: 'jo', toId: 'ina', createdAt: message.createdAt + 1, read: true }, { ...message, id: 'y', toId: 'rico' }];
  assert.equal(threadBetween(all, 'ina', 'jo').length, 2);
  assert.equal(unreadFor(all, 'jo').length, 1);
});

test('every task gets a task template; reuse is tracked', () => {
  const wf = (id) => ({ id, name: id, tasks: [{ key: 'a', title: 'Plan', role: 'PM', workDays: 2, dependsOn: [] }] });
  const first = withTaskTemplates([wf('w1')]);
  assert.equal(first.taskTemplates.length, 1);
  const ref = first.workflows[0].tasks[0].ref;
  assert.equal(first.taskTemplates[0].name, 'Plan');
  const w2 = { ...wf('w2'), tasks: [{ ...wf('w2').tasks[0], ref }] };
  const both = withTaskTemplates([...first.workflows, w2], first.taskTemplates);
  assert.equal(both.taskTemplates.length, 1, 'a task with a ref does not create another template');
  assert.equal(usedBy.task(ref, both.workflows).length, 2);
});

import { canSee, canEditTemplate, canShare, descendants, teamParents } from '../src/domain/access.js';
test('templates: private vs team, who may edit, what sharing carries along', () => {
  const ina = { id: 'ina', permission: 'member' }, kai = { id: 'kai', permission: 'member' }, mara = { id: 'mara', permission: 'pm' };
  const priv = { id: 'a', ownerId: 'ina', visibility: 'private' };
  const team = { id: 'b', ownerId: 'ina', visibility: 'team' };
  const starter = { id: 'c' }; // no owner: a team box that managers maintain
  assert.ok(canSee(priv, ina) && !canSee(priv, kai) && !canSee(priv, mara));
  assert.ok(canSee(team, kai) && canSee(starter, kai));
  assert.ok(canEditTemplate(priv, ina) && !canEditTemplate(team, kai) && canEditTemplate(team, mara) && !canEditTemplate(priv, mara));
  assert.ok(canEditTemplate(starter, mara) && !canEditTemplate(starter, ina));
  assert.ok(canShare(priv, ina) && !canShare(team, mara) && !canShare(starter, mara));
  const state = {
    taskTemplates: [{ id: 't1' }], workflows: [{ id: 'w1', visibility: 'team', tasks: [{ key: 'k', ref: 't1' }] }],
    moduleTemplates: [{ id: 'm1', visibility: 'team', items: [{ id: 'i', workflow: 'w1' }] }], projectTemplates: [{ id: 'p1', items: [{ id: 'i', module: 'm1' }] }],
  };
  assert.deepEqual(descendants('projectTemplates', 'p1', state).map((d) => d.id).sort(), ['m1', 't1', 'w1']);
  assert.deepEqual(teamParents('workflows', 'w1', state).map((m) => m.id), ['m1']);
});

import { buildGroup, buildGroupMessage, unreadInGroup, unreadGroupsFor } from '../src/domain/messages.js';
import { emailPlan, prefsOf, clock } from '../src/domain/emailPrefs.js';
test('group chat: members, per-person unread, notifications to everyone else', () => {
  const ina = { id: 'ina', name: 'Ina Cruz' };
  assert.equal(buildGroup({ name: '  ', memberIds: ['jo'], creator: ina }), null, 'needs a name');
  assert.equal(buildGroup({ name: 'Solo', memberIds: [], creator: ina }), null, 'needs someone else');
  const g = buildGroup({ name: 'LD team', memberIds: ['jo', 'kai', 'jo'], creator: ina });
  assert.deepEqual(g.memberIds, ['ina', 'jo', 'kai']);
  const { message, notifications } = buildGroupMessage({ from: ina, group: g, text: 'Hello all' });
  assert.deepEqual(notifications.map((n) => n.userId).sort(), ['jo', 'kai']);
  assert.equal(unreadInGroup([message], g.id, 'ina').length, 0, 'your own message is never unread');
  assert.equal(unreadInGroup([message], g.id, 'jo').length, 1);
  assert.equal(unreadGroupsFor([message], [g], 'kai'), 1);
  assert.equal(unreadGroupsFor([{ ...message, readBy: ['ina', 'kai'] }], [g], 'kai'), 0);
});
test('email preferences: default is recap + new-task alerts; chat is never emailed', () => {
  assert.equal(prefsOf({}).mode, 'both');
  assert.equal(prefsOf({}).dailyTime, '08:00');
  const both = prefsOf({}), instant = { mode: 'instant' }, daily = { mode: 'daily' };
  assert.equal(emailPlan(both, 'assigned'), 'now');
  assert.equal(emailPlan(both, 'ready'), 'now');
  assert.equal(emailPlan(both, 'moved'), 'recap');
  assert.equal(emailPlan(both, 'done'), 'recap');
  assert.equal(emailPlan(instant, 'moved'), 'now');
  assert.equal(emailPlan(daily, 'assigned'), 'recap');
  assert.equal(emailPlan(instant, 'message'), 'none');
  assert.equal(clock('08:00'), '8:00 AM');
  assert.equal(clock('17:30'), '5:30 PM');
  assert.equal(clock('00:05'), '12:05 AM');
});

import { projectHealth as ph, healthRules } from '../src/domain/progress.js';
test('health thresholds are configurable and default to the standard rules', () => {
  const mk = (baseDue, due, status = 'todo') => ({ id: Math.random(), projectId: 'p', status, baseStart: '2026-01-05', baseDue, due, assigneeId: 'a' });
  const today = '2026-02-01';
  const slip3 = [mk('2026-02-10', '2026-02-13')];       // 3 days late forecast, nothing overdue yet
  assert.equal(ph(slip3, today).status, 'at-risk', 'standard: any slip is at risk');
  assert.equal(ph(slip3, today, healthRules({ health: { atRiskDays: 5 } })).status, 'on-track', 'tolerate up to 5 days');
  const slip8 = [mk('2026-02-10', '2026-02-18')];
  assert.equal(ph(slip8, today).status, 'behind');
  assert.equal(ph(slip8, today, healthRules({ health: { behindDays: 10, atRiskDays: 2 } })).status, 'at-risk');
  const overdue = [mk('2026-01-20', '2026-01-20'), mk('2026-01-22', '2026-01-22')];
  assert.equal(ph(overdue, today).status, 'at-risk', 'standard: one overdue task is at risk');
  assert.equal(ph(overdue, today, healthRules({ health: { atRiskOverdue: 3 } })).status, 'on-track', '2 overdue is under a limit of 3');
  assert.equal(ph(overdue, today, healthRules({ health: { atRiskOverdue: 0 } })).status, 'on-track', '0 means ignore overdue tasks');
  assert.equal(ph(overdue, today, healthRules({ health: { behindOverdue: 2 } })).status, 'behind', 'two overdue tasks counts as behind when set');
});

import { isProjectPM } from '../src/domain/team.js';
test('PM role on a project grants management of that project only', () => {
  const a = { id: 'a', team: [{ role: 'LD', userId: 'kai' }, { role: 'PM', userId: 'ina' }] };
  const b = { id: 'b', team: [{ role: 'PM', userId: 'kai' }] };
  assert.equal(isProjectPM(a, 'ina'), true);
  assert.equal(isProjectPM(a, 'kai'), false, 'LD on this project');
  assert.equal(isProjectPM(b, 'kai'), true, 'PM on another');
  assert.equal(isProjectPM(null, 'kai'), false);
  assert.equal(isProjectPM({ id: 'c', roleMap: { PM: 'kai' } }, 'kai'), true, 'older projects use roleMap');
});

test('"start no earlier than" holds a task back and its followers move with it', () => {
  const sch = { workweek: [1, 2, 3, 4, 5], holidays: [] };
  const ms = [{ id: 'm', anchor: '2026-03-02', lag: 0 }];
  const t = (id, dep, extra = {}) => ({ id, milestoneId: 'm', status: 'todo', workDays: 2, dependsOn: dep, start: '', due: '', ...extra });
  const base = scheduleProject({ tasks: [t('a', []), t('b', ['a'])], milestones: ms }, sch, '2026-03-02');
  assert.deepEqual(base.map((p) => [p.id, p.start]), [['a', '2026-03-02'], ['b', '2026-03-04']]);
  const held = scheduleProject({ tasks: [t('a', [], { notBefore: '2026-03-09' }), t('b', ['a'])], milestones: ms }, sch, '2026-03-02');
  assert.deepEqual(held.map((p) => [p.id, p.start]), [['a', '2026-03-09'], ['b', '2026-03-11']]);
});

import { instantiateMilestone } from '../src/domain/instantiate.js';
test('a milestone template can be copied into a running project', () => {
  const sch = { workweek: [1, 2, 3, 4, 5], holidays: [] };
  const workflow = { id: 'wf', name: 'Video', goal: 'g', version: '1', tasks: [
    { key: 'a', title: 'Script', role: 'LD', workDays: 2, dependsOn: [], driveTemplate: '' },
    { key: 'b', title: 'Record', role: 'MM', workDays: 3, dependsOn: ['a'], driveTemplate: '' } ] };
  const out = instantiateMilestone({ workflow, project: { id: 'p' }, milestone: { id: 'ms1', projectId: 'p', title: 'Video 7' }, roleMap: { LD: 'ina' }, schedule: sch, startFrom: '2026-03-02' });
  assert.equal(out.tasks.length, 2);
  assert.equal(out.tasks[0].assigneeId, 'ina'); assert.equal(out.tasks[1].assigneeId, null);
  assert.equal(out.tasks[1].dependsOn[0], out.tasks[0].id);
  assert.equal(out.tasks[0].start, '2026-03-02'); assert.equal(out.tasks[1].start, '2026-03-04');
  assert.equal(out.tasks[1].baseDue, out.tasks[1].due, 'baseline = initial plan');
  assert.equal(out.milestone.workflowId, 'wf');
});

import { typeOfKind, typeOfProject, usesModules } from '../src/domain/projectTypes.js';
test('project types: only Course Development has modules; older kinds map across', () => {
  assert.equal(typeOfKind('Course Development'), 'course-dev');
  assert.equal(typeOfKind('Course'), 'course-dev');
  assert.equal(typeOfKind('Event'), 'course-run');
  assert.equal(typeOfKind('Materials Development'), 'materials');
  assert.equal(typeOfKind('Other'), null);
  assert.equal(usesModules({ id: 'a', type: 'materials' }, []), false);
  assert.equal(usesModules({ id: 'b', kind: 'Course' }, []), true);
  assert.equal(usesModules({ id: 'c', kind: 'Other' }, [{ projectId: 'c', moduleId: 'm', moduleTitle: 'M1' }]), true, 'shape decides when there is no type');
  assert.equal(typeOfProject({ id: 'd', kind: 'Other' }, []), 'course-run');
});
