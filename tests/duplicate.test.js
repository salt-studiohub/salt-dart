import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateMilestone, copyName, ownName } from '../src/domain/duplicate.js';

const schedule = { workweek: [1, 2, 3, 4, 5], holidays: [] };
const ms = (id, order, title, extra = {}) => ({ id, projectId: 'p', title, order, anchor: '2026-12-21', lag: 0, ...extra });
const task = (id, milestoneId, order, extra = {}) => ({ id, projectId: 'p', milestoneId, title: id, role: 'LD', assigneeId: 'u1', workDays: 2, order, dependsOn: [], status: 'todo', link: '', note: '', ...extra });
let n = 0; const idFn = (p) => `${p}_new${++n}`;

const milestones = [ms('m1', 0, 'Kickoff'), ms('m2', 1, 'Module 1 · Video 1', { moduleId: 'mod1', moduleTitle: 'Module 1', moduleOrder: 0 }), ms('m3', 2, 'Wrap up')];
const tasks = [
  task('k1', 'm1', 0, { status: 'done', completedDate: '2026-12-22', start: '2026-12-21', due: '2026-12-22' }),
  task('a', 'm2', 0, { dependsOn: ['k1'], status: 'inprogress', actualStart: '2026-12-23', link: 'https://x.test/a', note: 'hi', assigneeId: 'u2' }),
  task('b', 'm2', 1, { dependsOn: ['a'], status: 'done', completedDate: '2026-12-24' }),
  task('c', 'm2', 2, { dependsOn: ['a', 'b'], workDays: 3 }),
  task('gone', 'm2', 3, { deleted: { at: 1 } }),
];

test('copy is named, placed right after the original, and keeps its module', () => {
  const r = duplicateMilestone({ milestone: milestones[1], milestones, tasks, schedule, startFrom: '2026-12-28', idFn });
  assert.equal(r.milestone.title, 'Module 1 · Video 1 (copy)');
  assert.equal(r.milestone.moduleId, 'mod1');
  assert.ok(r.milestone.order > 1 && r.milestone.order < 2, 'between the original and the next milestone');
  assert.notEqual(r.milestone.id, 'm2');
  assert.equal(r.milestone.anchor, '2026-12-28');
});

test('tasks start fresh but keep roles, people, workdays and inner dependencies', () => {
  const r = duplicateMilestone({ milestone: milestones[1], milestones, tasks, schedule, startFrom: '2026-12-28', idFn });
  assert.equal(r.tasks.length, 3, 'deleted tasks are not copied');
  assert.ok(r.tasks.every((t) => t.status === 'todo' && !t.link && !t.note && !t.completedDate && !t.actualStart));
  assert.ok(r.tasks.every((t) => t.milestoneId === r.milestone.id && !['a', 'b', 'c'].includes(t.id)));
  const [a, b, c] = r.tasks;
  assert.equal(a.assigneeId, 'u2');
  assert.equal(c.workDays, 3);
  assert.deepEqual(a.dependsOn, ['k1'], 'still waits for the earlier milestone');
  assert.deepEqual(b.dependsOn, [a.id], 'inner dependency points at the copy');
  assert.deepEqual(c.dependsOn, [a.id, b.id]);
});

test('the copy is scheduled and the originals are untouched', () => {
  const before = JSON.stringify(tasks);
  const r = duplicateMilestone({ milestone: milestones[1], milestones, tasks, schedule, startFrom: '2026-12-28', todayStr: '2026-12-28', idFn });
  assert.ok(r.tasks.every((t) => t.start && t.due && t.baseStart === t.start && t.baseDue === t.due));
  assert.ok(r.tasks[1].start > r.tasks[0].due, 'b starts after a');
  assert.ok(r.tasks[0].start >= '2026-12-28');
  assert.equal(JSON.stringify(tasks), before);
});

test('copy names stay unique: (copy), (copy 2), ...', () => {
  const m = milestones[1];
  assert.equal(copyName(m, ['Module 1 · Video 1']).name, 'Video 1 (copy)');
  assert.equal(copyName(m, ['Module 1 · Video 1 (copy)']).name, 'Video 1 (copy 2)');
  assert.equal(copyName({ ...m, title: 'Module 1 · Video 1 (copy)' }, ['Module 1 · Video 1', 'Module 1 · Video 1 (copy)']).name, 'Video 1 (copy 2)');
  assert.equal(ownName(milestones[0]), 'Kickoff');
});

test('duplicating the last milestone puts the copy after it; a milestone with no tasks copies cleanly', () => {
  const r = duplicateMilestone({ milestone: milestones[2], milestones, tasks, schedule, startFrom: '2026-12-28', idFn });
  assert.equal(r.milestone.order, 3);
  assert.equal(r.milestone.title, 'Wrap up (copy)');
  assert.deepEqual(r.tasks, []);
});
