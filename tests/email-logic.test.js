import test from 'node:test';
import assert from 'node:assert/strict';
import { blockersFor, dueTodayFor, emailPlan, localParts, notificationEmail, overdueFor, prefsOf, recapDue, recapEmail } from '../functions/src/logic.js';
import { emailPlan as appPlan, prefsOf as appPrefs } from '../src/domain/emailPrefs.js';

test('the server decides exactly like the settings screen does', () => {
  for (const mode of ['both', 'instant', 'daily']) {
    for (const type of ['assigned', 'ready', 'blocker', 'moved', 'done', 'message']) {
      assert.equal(emailPlan(prefsOf({ emailPrefs: { mode } }), type), appPlan(appPrefs({ emailPrefs: { mode } }), type), `${mode}/${type}`);
    }
  }
});

test('local time is read in the chosen zone', () => {
  const t = new Date('2026-01-05T00:30:00Z');             // Monday 00:30 UTC = 08:30 in Manila
  assert.deepEqual(localParts(t, 'Asia/Manila'), { ymd: '2026-01-05', minutes: 8 * 60 + 30, weekday: 'Mon' });
  assert.equal(localParts(t, 'UTC').minutes, 30);
});

test('recap goes out once, in the three hours after the chosen time, on weekdays', () => {
  const p = prefsOf({ emailPrefs: { dailyTime: '08:00' } });
  const at = (iso) => recapDue(p, new Date(iso), 'Asia/Manila', undefined);
  assert.equal(at('2026-01-04T23:50:00Z'), false);        // Mon 07:50 - too early
  assert.equal(at('2026-01-05T00:05:00Z'), true);         // Mon 08:05
  assert.equal(at('2026-01-05T02:30:00Z'), true);         // Mon 10:30 - still in the window (a missed tick)
  assert.equal(at('2026-01-05T04:00:00Z'), false);        // Mon 12:00 - too late
  assert.equal(recapDue(p, new Date('2026-01-05T00:05:00Z'), 'Asia/Manila', '2026-01-05'), false); // already sent today
  assert.equal(at('2026-01-10T00:05:00Z'), false);        // Saturday
});

const tasks = [
  { id: 'a', title: 'Late one', assigneeId: 'u1', status: 'todo', due: '2026-01-02' },
  { id: 'b', title: 'Late but blocked', assigneeId: 'u1', status: 'todo', due: '2026-01-02', blocker: { reason: 'x', byId: 'u1', at: 1 }, projectId: 'p1' },
  { id: 'c', title: 'Snoozed', assigneeId: 'u1', status: 'todo', due: '2026-01-02', snoozeUntil: '2026-01-06' },
  { id: 'd', title: 'Today', assigneeId: 'u1', status: 'inprogress', due: '2026-01-05' },
  { id: 'e', title: 'Done', assigneeId: 'u1', status: 'done', due: '2026-01-01' },
  { id: 'f', title: 'Not mine', assigneeId: 'u2', status: 'todo', due: '2026-01-01' },
];
test('overdue list skips blocked, snoozed, finished and other people\'s tasks', () => {
  assert.deepEqual(overdueFor(tasks, 'u1', '2026-01-05').map((t) => t.id), ['a']);
  assert.deepEqual(dueTodayFor(tasks, 'u1', '2026-01-05').map((t) => t.id), ['d']);
});

test('managers see blockers on projects they run, members see none', () => {
  const projects = [{ id: 'p1', team: [{ role: 'PM', userId: 'u9' }] }];
  assert.equal(blockersFor({ id: 'u9', permission: 'member' }, tasks, projects).length, 1);
  assert.equal(blockersFor({ id: 'u1', permission: 'member' }, tasks, projects).length, 0);
  assert.equal(blockersFor({ id: 'u3', permission: 'admin' }, tasks, projects).length, 1);
});

test('emails escape text from people and say nothing when there is nothing to say', () => {
  const user = { name: 'Ina Cruz' };
  const mail = notificationEmail(user, { type: 'blocker', text: '<script>alert(1)</script> blocked' }, 'https://x/');
  assert.ok(!mail.html.includes('<script>'));
  assert.ok(mail.html.includes('&lt;script&gt;'));
  assert.equal(recapEmail(user, { notifications: [], overdue: [], dueToday: [], blockers: [], ymd: '2026-01-05', appUrl: 'https://x/' }), null);
  const r = recapEmail(user, { notifications: [], overdue: [tasks[0]], dueToday: [tasks[3]], blockers: [], ymd: '2026-01-05', appUrl: 'https://x/' });
  assert.match(r.subject, /1 overdue, 1 due today/);
  assert.match(r.text, /Late one/);
});
