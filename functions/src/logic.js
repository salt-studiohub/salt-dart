// The pure parts of the email system: who gets what, when, and what it says. No Firebase in here, so it is unit-tested
// from the app's own test run (tests/email-logic.test.js).
//
// Mirrors src/domain/emailPrefs.js (the app's settings screen). If one changes, change the other.

export const DEFAULT_PREFS = { mode: 'both', dailyTime: '08:00' };
export const prefsOf = (user) => ({ ...DEFAULT_PREFS, ...(user?.emailPrefs || {}) });

const IMMEDIATE = new Set(['assigned', 'ready', 'blocker']);

/** 'none' (chat), 'now' (email right away) or 'recap' (goes into the daily email). */
export function emailPlan(prefs, type) {
  if (type === 'message') return 'none';
  if (prefs.mode === 'instant') return 'now';
  if (prefs.mode === 'daily') return 'recap';
  return IMMEDIATE.has(type) ? 'now' : 'recap';
}

/** The date and time on the wall clock in a time zone. */
export function localParts(now, timeZone) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: p.weekday };
}

const HOURS_WINDOW = 3; // a recap is sent within three hours after the chosen time, never later in the day

/** Is it this person's recap time, and have they not had today's yet? Weekdays only. */
export function recapDue(prefs, now, timeZone, lastRecapOn) {
  const { ymd, minutes, weekday } = localParts(now, timeZone);
  if (weekday === 'Sat' || weekday === 'Sun') return false;
  if (lastRecapOn === ymd) return false;
  const [h, m] = String(prefs.dailyTime || '08:00').split(':').map(Number);
  const since = minutes - ((h || 0) * 60 + (m || 0));
  return since >= 0 && since < HOURS_WINDOW * 60;
}

const isFinished = (t) => t.status === 'done' || t.status === 'skip';
export const isLive = (t) => !t.deleted && !isFinished(t);

/** Tasks assigned to this person that are past due, and have not been snoozed or reported as blocked. */
export const overdueFor = (tasks, userId, ymd) =>
  tasks.filter((t) => isLive(t) && t.assigneeId === userId && t.due && t.due < ymd && !t.blocker && !(t.snoozeUntil && t.snoozeUntil > ymd))
    .sort((a, b) => a.due.localeCompare(b.due));
export const dueTodayFor = (tasks, userId, ymd) => tasks.filter((t) => isLive(t) && t.assigneeId === userId && t.due === ymd);

/** Open blockers a manager should know about: everything for admins and PMs, else the projects where they hold the PM role. */
export function blockersFor(user, tasks, projects) {
  const manages = (pid) => user.permission === 'admin' || user.permission === 'pm'
    || (projects.find((p) => p.id === pid)?.team || []).some((m) => m.role === 'PM' && m.userId === user.id);
  return tasks.filter((t) => isLive(t) && t.blocker && (t.projectId ? manages(t.projectId) : t.createdBy === user.id))
    .sort((a, b) => (a.blocker.at || 0) - (b.blocker.at || 0));
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';

const frame = (title, bodyHtml, appUrl) => `<!doctype html><html><body style="margin:0;background:#f3f7f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2d33">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="font-weight:700;font-size:15px;color:#1c8a8e;margin-bottom:12px">DART</div>
  <div style="background:#fff;border:1px solid #dbe6e7;border-radius:14px;padding:22px">
    <h1 style="font-size:19px;margin:0 0 12px">${esc(title)}</h1>${bodyHtml}
    <p style="margin:22px 0 0"><a href="${esc(appUrl)}" style="background:#25a4a8;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:99px;display:inline-block">Open DART</a></p>
  </div>
  <p style="font-size:12px;color:#6b7c82;margin:14px 4px 0">You get this because you are on a DART team. Change how often in DART: account menu, Email settings.</p>
</div></body></html>`;

/** One notification, sent as soon as it happens. */
export function notificationEmail(user, n, appUrl) {
  const subject = n.type === 'blocker' ? `Blocker: ${n.text.slice(0, 80)}` : n.text.slice(0, 90);
  return {
    subject,
    text: `Hi ${first(user.name)},\n\n${n.text}\n\nOpen DART: ${appUrl}\n`,
    html: frame(n.type === 'blocker' ? 'A blocker was reported' : 'Something needs you', `<p style="margin:0;line-height:1.5">${esc(n.text)}</p>`, appUrl),
  };
}

/** The daily recap. Returns null when there is nothing worth an email. */
export function recapEmail(user, { notifications, overdue, dueToday, blockers, ymd, appUrl, nameOf = () => '' }) {
  if (!notifications.length && !overdue.length && !dueToday.length && !blockers.length) return null;
  const li = (s) => `<li style="margin:0 0 6px;line-height:1.45">${s}</li>`;
  const sec = (title, items, note = '') => (items.length ? `<h2 style="font-size:14px;margin:18px 0 6px">${esc(title)}</h2>${note ? `<p style="margin:0 0 6px;font-size:13px;color:#6b7c82">${esc(note)}</p>` : ''}<ul style="margin:0;padding-left:18px">${items.join('')}</ul>` : '');
  const html = [
    sec('Overdue', overdue.map((t) => li(`<b>${esc(t.title)}</b> <span style="color:#d63a35">due ${short(t.due)}</span>`)), 'If something is in the way, open the task and choose "I am blocked" so your project manager knows.'),
    sec('Due today', dueToday.map((t) => li(`<b>${esc(t.title)}</b>`))),
    sec('Open blockers on your projects', blockers.map((t) => li(`<b>${esc(t.title)}</b>: ${esc(t.blocker.reason)}${nameOf(t.blocker.byId) ? ` <span style="color:#6b7c82">(${esc(nameOf(t.blocker.byId))})</span>` : ''}`))),
    sec('What happened', notifications.map((n) => li(esc(n.text)))),
  ].join('');
  const text = [
    `Hi ${first(user.name)}, here is your DART recap for ${short(ymd)}.`,
    overdue.length ? `\nOVERDUE\n${overdue.map((t) => `- ${t.title} (due ${short(t.due)})`).join('\n')}` : '',
    dueToday.length ? `\nDUE TODAY\n${dueToday.map((t) => `- ${t.title}`).join('\n')}` : '',
    blockers.length ? `\nOPEN BLOCKERS\n${blockers.map((t) => `- ${t.title}: ${t.blocker.reason}`).join('\n')}` : '',
    notifications.length ? `\nWHAT HAPPENED\n${notifications.map((n) => `- ${n.text}`).join('\n')}` : '',
    `\nOpen DART: ${appUrl}\n`,
  ].filter(Boolean).join('\n');
  const bits = [overdue.length && `${overdue.length} overdue`, dueToday.length && `${dueToday.length} due today`, blockers.length && `${blockers.length} blocked`].filter(Boolean);
  return { subject: `Your DART recap${bits.length ? `: ${bits.join(', ')}` : ''}`, text, html: frame(`Your recap for ${short(ymd)}`, html, appUrl) };
}
