import test from 'node:test';
import assert from 'node:assert/strict';
import { blockerRecipients, hasBlocker, makeBlocker, needsPrompt, openBlockers, snoozeDate } from '../src/domain/blockers.js';

const users = [
  { id: 'u1', name: 'Ina', active: true, permission: 'member' }, { id: 'u2', name: 'Jo', active: true, permission: 'member' },
  { id: 'u3', name: 'Mara', active: true, permission: 'admin' }, { id: 'u4', name: 'Off', active: false, permission: 'pm' },
];
const project = { id: 'p', team: [{ role: 'PM', userId: 'u2' }, { role: 'LD', userId: 'u1' }] };
const late = { id: 't', assigneeId: 'u1', status: 'todo', due: '2026-01-01', projectId: 'p' };

test('only the assignee of an overdue task with nothing reported is prompted', () => {
  assert.equal(needsPrompt(late, 'u1', '2026-01-05'), true);
  assert.equal(needsPrompt(late, 'u2', '2026-01-05'), false);
  assert.equal(needsPrompt(late, 'u1', '2025-12-30'), false);                       // not overdue yet
  assert.equal(needsPrompt({ ...late, status: 'done' }, 'u1', '2026-01-05'), false);
  assert.equal(needsPrompt({ ...late, blocker: { reason: 'x' } }, 'u1', '2026-01-05'), false);
});

test('still working quiets the prompt for two days', () => {
  const s = snoozeDate('2026-01-05');
  assert.equal(s, '2026-01-07');
  assert.equal(needsPrompt({ ...late, snoozeUntil: s }, 'u1', '2026-01-06'), false);
  assert.equal(needsPrompt({ ...late, snoozeUntil: s }, 'u1', '2026-01-07'), true);
});

test('a blocker needs a reason, and is trimmed', () => {
  assert.equal(makeBlocker({ reason: '   ' }, users[0]), null);
  const b = makeBlocker({ reason: '  waiting on files  ', waitingOnId: 'u3' }, users[0], 5);
  assert.deepEqual(b, { reason: 'waiting on files', waitingOnId: 'u3', byId: 'u1', at: 5 });
});

test('recipients: project PMs and the person waited on, never the reporter or inactive people', () => {
  const b = makeBlocker({ reason: 'r', waitingOnId: 'u3' }, users[0]);
  assert.deepEqual(blockerRecipients(late, project, users, b).sort(), ['u2', 'u3']);
  const noPm = { id: 'p2', team: [{ role: 'LD', userId: 'u1' }] };
  assert.deepEqual(blockerRecipients(late, noPm, users, makeBlocker({ reason: 'r' }, users[0])), ['u3']); // falls back to admins/PMs
  assert.deepEqual(blockerRecipients({ ...late, projectId: null, createdBy: 'u2' }, null, users, makeBlocker({ reason: 'r' }, users[0])), ['u2']);
});

test('open blockers list skips finished tasks, oldest first', () => {
  const a = { ...late, id: 'a', blocker: { at: 20 } }, b = { ...late, id: 'b', blocker: { at: 10 } }, c = { ...late, id: 'c', status: 'done', blocker: { at: 1 } };
  assert.equal(hasBlocker(c), false);
  assert.deepEqual(openBlockers([a, b, c]).map((t) => t.id), ['b', 'a']);
});
