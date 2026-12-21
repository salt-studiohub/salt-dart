// A person's open tasks as an iCalendar feed (RFC 5545), so Google Calendar, Apple Calendar or Outlook can subscribe.
// Pure: no Firebase in here, so it is unit-tested (tests/calendar.test.js).

const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines are limited to 75 bytes; longer ones continue on the next line after one space. */
export function fold(line) {
  const out = []; let cur = '', bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compact = (ymd) => ymd.replace(/-/g, '');
const addDay = (ymd) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const stamp = (now) => new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const ymdOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const STATUS = { todo: 'To do', inprogress: 'In progress' };

/** Open tasks assigned to the user, as all-day events spanning start to due. Finished, removed or undated tasks are left out. */
export function buildIcs({ user, tasks, projects = [], appUrl = '', now = Date.now() }) {
  const pById = Object.fromEntries(projects.map((p) => [p.id, p]));
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DART//Tasks//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(`DART · ${user.name || 'My tasks'}`)}`,
    'X-WR-CALDESC:Your open DART tasks. Updates itself; do not edit here.',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
  ];
  const mine = tasks.filter((t) => t.assigneeId === user.id && !t.deleted && t.status !== 'done' && t.status !== 'skip' && ymdOk(t.due))
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : String(a.id).localeCompare(String(b.id))));
  for (const t of mine) {
    const p = pById[t.projectId];
    if (t.projectId && p?.deleted) continue;
    const start = ymdOk(t.start) && t.start <= t.due ? t.start : t.due;
    const desc = [
      p ? `Project: ${p.name}` : 'Standalone task',
      `Due ${t.due}`, STATUS[t.status] ? `Status: ${STATUS[t.status]}` : '',
      t.link ? `File: ${t.link}` : '', t.blocker ? `Blocked: ${t.blocker.reason || 'reported'}` : '', appUrl ? `Open DART: ${appUrl}` : '',
    ].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:task-${t.id}@dart`, `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${compact(start)}`, `DTEND;VALUE=DATE:${compact(addDay(t.due))}`,
      `SUMMARY:${esc(`${p?.code ? `[${p.code}] ` : ''}${t.title}`)}`, `DESCRIPTION:${esc(desc)}`,
      ...(appUrl ? [`URL:${appUrl}`] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
