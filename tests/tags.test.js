import test from 'node:test';
import assert from 'node:assert/strict';
import { goHref, makeRef, resolveRef, sanitizeRef, searchRefs } from '../src/domain/tags.js';
import { buildGroupMessage, buildMessage } from '../src/domain/messages.js';

const state = {
  projects: [{ id: 'p1', name: 'Foundations of Learning', code: 'EDUC 201', kind: 'Course' }, { id: 'p2', name: 'Gone', deleted: true }],
  milestones: [{ id: 'm1', projectId: 'p1', title: 'Video 1', moduleTitle: 'Module 1' }],
  tasks: [{ id: 't1', projectId: 'p1', milestoneId: 'm1', title: 'Script draft' }, { id: 't2', projectId: null, title: 'Buy coffee' }, { id: 't3', projectId: 'p1', title: 'Old', deleted: true }],
};

test('refs carry a readable label and know where they live', () => {
  assert.deepEqual(makeRef(state, 'project', 'p1'), { type: 'project', id: 'p1', projectId: 'p1', label: 'Foundations of Learning' });
  assert.equal(makeRef(state, 'milestone', 'm1').label, 'EDUC 201 › Module 1 · Video 1');
  assert.equal(makeRef(state, 'task', 't1').label, 'EDUC 201 › Script draft');
  assert.equal(makeRef(state, 'task', 't2').projectId, null);
});

test('removed or unknown items do not resolve', () => {
  assert.equal(makeRef(state, 'project', 'p2'), null);
  assert.equal(makeRef(state, 'task', 't3'), null);
  assert.equal(makeRef(state, 'task', 'nope'), null);
  assert.equal(resolveRef(state, { type: 'task', id: 't3' }), null);
  assert.equal(makeRef(state, 'bogus', 'p1'), null);
});

test('only well-formed refs are stored on a message', () => {
  assert.equal(sanitizeRef({ type: 'script', id: 'x' }), null);
  assert.equal(sanitizeRef({ type: 'task' }), null);
  assert.deepEqual(sanitizeRef({ type: 'task', id: 't1', projectId: 'p1', label: 'x'.repeat(300), evil: 1 }), { type: 'task', id: 't1', projectId: 'p1', label: 'x'.repeat(120) });
  const a = { id: 'a', name: 'Ana Cruz' }, b = { id: 'b', name: 'Ben Lim' };
  assert.equal(buildMessage({ from: a, to: b, text: 'hi', ref: makeRef(state, 'task', 't1') }).message.ref.id, 't1');
  assert.equal('ref' in buildMessage({ from: a, to: b, text: 'hi' }).message, false);
  assert.equal('ref' in buildMessage({ from: a, to: b, text: 'hi', ref: { type: 'x', id: '1' } }).message, false);
  const g = { id: 'g', name: 'Team', memberIds: ['a', 'b'] };
  assert.equal(buildGroupMessage({ from: a, group: g, text: 'hi', ref: makeRef(state, 'project', 'p1') }).message.ref.type, 'project');
});

test('links go through /go/ and survive odd ids', () => {
  assert.equal(goHref({ type: 'task', id: 't1' }), '#/go/task/t1');
  assert.equal(goHref({ type: 'task', id: 'a/b' }), '#/go/task/a%2Fb');
});

test('picker: courses first, then milestones and tasks that match', () => {
  assert.deepEqual(searchRefs(state, '').map((r) => r.id), ['p1']);
  assert.deepEqual(searchRefs(state, 'video').map((r) => [r.type, r.id]), [['milestone', 'm1']]);
  assert.deepEqual(searchRefs(state, 'script').map((r) => r.id), ['t1']);
  assert.deepEqual(searchRefs(state, 'educ').map((r) => r.id), ['p1']);
  assert.deepEqual(searchRefs(state, 'old'), []);                         // removed task
  assert.equal(searchRefs(state, 'coffee')[0].sub, 'Standalone task');
});
