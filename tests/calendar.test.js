import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, fold } from '../functions/src/ics.js';

const user = { id: 'u1', name: 'Mara, the Admin' };
const projects = [{ id: 'p1', name: 'Foundations', code: 'EDUC 201' }, { id: 'p2', name: 'Gone', deleted: true }];
const tasks = [
  { id: 't1', assigneeId: 'u1', projectId: 'p1', title: 'Script; draft', start: '2026-03-02', due: '2026-03-05', status: 'inprogress', link: 'https://drive.google.com/x' },
  { id: 't2', assigneeId: 'u1', projectId: null, title: 'Solo task', due: '2026-03-09', status: 'todo' },
  { id: 't3', assigneeId: 'u1', projectId: 'p1', title: 'Done', due: '2026-03-01', status: 'done' },
  { id: 't4', assigneeId: 'u2', projectId: 'p1', title: 'Someone else', due: '2026-03-01', status: 'todo' },
  { id: 't5', assigneeId: 'u1', projectId: 'p1', title: 'Removed', due: '2026-03-01', status: 'todo', deleted: { at: 1 } },
  { id: 't6', assigneeId: 'u1', projectId: 'p1', title: 'No date', status: 'todo' },
  { id: 't7', assigneeId: 'u1', projectId: 'p2', title: 'In removed project', due: '2026-03-04', status: 'todo' },
];

test('only my open, dated, live tasks become events', () => {
  const ics = buildIcs({ user, tasks, projects, appUrl: 'https://x.test/', now: Date.UTC(2026, 2, 1) });
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.match(ics, /UID:task-t1@dart/); assert.match(ics, /UID:task-t2@dart/);
  for (const id of ['t3', 't4', 't5', 't6', 't7']) assert.doesNotMatch(ics, new RegExp(`UID:task-${id}@`));
});

test('all-day span runs start to due, the end date being exclusive', () => {
  const ics = buildIcs({ user, tasks, projects });
  assert.match(ics, /DTSTART;VALUE=DATE:20260302\r\nDTEND;VALUE=DATE:20260306/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260309\r\nDTEND;VALUE=DATE:20260310/); // no start: a single day
});

test('text is escaped, tagged with the project code, and lines are CRLF', () => {
  const ics = buildIcs({ user, tasks, projects });
  assert.match(ics, /SUMMARY:\[EDUC 201\] Script\\; draft/);
  assert.match(ics, /X-WR-CALNAME:DART · Mara\\, the Admin/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n')); assert.doesNotMatch(ics.replace(/\r\n/g, ''), /\n/);
});

test('long lines fold at 75 bytes without splitting a character', () => {
  const folded = fold(`SUMMARY:${'é'.repeat(80)}`).split('\r\n');
  assert.ok(folded.length > 1);
  folded.forEach((l) => assert.ok(Buffer.byteLength(l) <= 75));
  assert.equal(folded.map((l, i) => (i ? l.slice(1) : l)).join(''), `SUMMARY:${'é'.repeat(80)}`);
});
