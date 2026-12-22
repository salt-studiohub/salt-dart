import { installBanner } from '../components/pwa.js';
import { callName } from '../domain/names.js';
import { actions, dueLabel, esc, progressBar, rerender, roleChip, ui } from '../ui.js';
import { safeUrl } from '../domain/links.js';
import { fmtLong } from '../domain/dates.js';
import { icon } from '../components/icons.js';
import { teamTasksPanel } from './tasks.js';
import { can } from '../ui.js';
import { soloLabel } from '../components/taskCard.js';
import { hasBlocker, needsPrompt } from '../domain/blockers.js';
import { blockerNote, overduePrompt } from '../components/blockerUi.js';
import { blockers, indexById, isBlocked, isFinished, isOverdue } from '../domain/tasks.js';
import { addDays, fmt, fmtShort, isWorkday, parse, today } from '../domain/dates.js';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const workView = () => ui.workView || localStorage.getItem('dart-work-view') || 'list';
const monthOf = (t) => ui.calMonth || t.slice(0, 7);

/** Month grid (desktop) and a day-by-day agenda (phones). Tasks sit on their due date. */
function calendar({ state, mine, byId, t }) {
  const month = monthOf(t);
  const first = `${month}-01`, fd = parse(first);
  const label = fd.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const lead = (fd.getDay() + 6) % 7; // Monday first
  const days = new Date(fd.getFullYear(), fd.getMonth() + 1, 0).getDate();
  const rows = Math.ceil((lead + days) / 7);
  const start = addDays(first, -lead);
  const sch = state.settings.schedule;
  const by = {};
  mine.forEach((x) => { if (x.due) (by[x.due] ||= []).push(x); });
  const kindOf = (x) => (isFinished(x) ? 'done' : isOverdue(x, t) ? 'late' : isBlocked(x, byId) ? 'wait' : x.status === 'inprogress' ? 'prog' : 'open');
  const proj = (x) => state.projects.find((c) => c.id === x.projectId);
  const chip = (x) => `<button class="cchip c-${kindOf(x)}" data-action="task.open" data-id="${x.id}" title="${esc(x.title)}${proj(x) ? ` · ${esc(proj(x).code || proj(x).name)}` : ''}">${esc(x.title)}</button>`;
  const off = (d) => !isWorkday(d, sch);
  const cells = Array.from({ length: rows * 7 }, (_, i) => {
    const d = addDays(start, i), list = (by[d] || []).sort((a, b) => (isFinished(a) - isFinished(b)));
    const inMonth = d.slice(0, 7) === month, open = ui.calDay === d;
    return `<div class="ccell ${inMonth ? '' : 'out'} ${d === t ? 'is-today' : ''} ${off(d) ? 'is-off' : ''}">
      <span class="cnum">${Number(d.slice(8))}</span>
      ${list.slice(0, open ? 99 : 3).map(chip).join('')}
      ${list.length > 3 && !open ? `<button class="cmore" data-action="cal.day" data-d="${d}">+${list.length - 3} more</button>` : ''}
      ${open && list.length > 3 ? `<button class="cmore" data-action="cal.day" data-d="">Show less</button>` : ''}
    </div>`;
  }).join('');
  const agendaDays = Object.keys(by).filter((d) => d.slice(0, 7) === month).sort();
  const total = agendaDays.reduce((n, d) => n + by[d].length, 0);
  return `
  <div class="cal">
    <div class="cal-head"><div class="cal-nav">
      <button class="icon-btn" data-action="cal.nav" data-v="-1" aria-label="Previous month">${icon('chevron-left', 18)}</button>
      <h2>${label}</h2>
      <button class="icon-btn" data-action="cal.nav" data-v="1" aria-label="Next month">${icon('chevron-right', 18)}</button>
      <button class="btn btn-ghost small-btn" data-action="cal.nav" data-v="0">Today</button></div>
      <div class="cal-legend"><span><i class="c-open"></i>To do</span><span><i class="c-prog"></i>In progress</span><span><i class="c-late"></i>Overdue</span><span><i class="c-wait"></i>Waiting</span><span><i class="c-done"></i>Done</span></div></div>
    <div class="cal-grid" role="grid" aria-label="${label}">
      ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n) => `<div class="cdow" role="columnheader">${n}</div>`).join('')}${cells}
    </div>
    <div class="cal-agenda">${agendaDays.map((d) => `
      <section class="ag-day ${d === t ? 'is-today' : ''}"><h3>${fmtShort(d)}${d === t ? ' · Today' : ''}</h3>${by[d].map(chip).join('')}</section>`).join('') || '<p class="muted">Nothing due this month.</p>'}</div>
    <p class="muted small cal-foot">${total} ${total === 1 ? 'task' : 'tasks'} due in ${label}. Tasks show on their due date. Shaded days are days off.</p>
  </div>`;
}

export function myWorkView({ state, me }) {
  const t = today();
  const byId = indexById(state.tasks);
  const ctx = { byId, users: state.users, projects: state.projects, milestones: state.milestones, me };
  const mine = state.tasks.filter((x) => !x.deleted && x.assigneeId === me.id);
  const open = mine.filter((x) => !isFinished(x));

  const yourTurn = open.filter((x) => !isBlocked(x, byId)).sort((a, b) => (a.due < b.due ? -1 : 1));
  const waiting = open.filter((x) => isBlocked(x, byId)).sort((a, b) => (a.start < b.start ? -1 : 1));
  const overdue = yourTurn.filter((x) => isOverdue(x, t)).length;
  const weekAgo = addDays(t, -7);
  const doneWeek = mine.filter((x) => x.status === 'done' && x.completedDate >= weekAgo);
  const recent = mine.filter((x) => x.status === 'done').sort((a, b) => (a.completedDate < b.completedDate ? 1 : -1)).slice(0, 4);

  const headline = yourTurn.length === 0
    ? `You're all caught up. Nothing needs you right now.`
    : `${yourTurn.length} ${yourTurn.length === 1 ? 'task needs' : 'tasks need'} you${overdue ? `, ${overdue} overdue` : ''}.`;

  const projectOf = (x) => state.projects.find((c) => c.id === x.projectId);
  const tag = (x) => { const c = projectOf(x); return c ? `<span class="project-tag">${esc(c.code || c.name)}</span>` : `<span class="project-tag solo">${esc(soloLabel(x, ctx))}</span>`; };

  // One compact row per task. Quiet by default; the one button is the thing you do next.
  const row = (x, { blocked = false } = {}) => {
    const first = blocked ? blockers(x, byId)[0] : null;
    const sub = blocked && first ? `Waiting for ${esc(first.title)}` : esc(state.milestones.find((m) => m.id === x.milestoneId)?.title || '');
    return `
    <li class="mrow ${blocked ? 'is-blocked' : ''}">
      <button class="mcheck" ${blocked ? 'disabled' : `data-action="task.done" data-id="${x.id}"`} aria-label="${blocked ? 'Waiting' : `Mark done: ${esc(x.title)}`}">${blocked ? icon('clock', 14) : ''}</button>
      <div class="mmain" data-action="task.open" data-id="${x.id}" tabindex="0" role="button">
        <span class="mtitle">${esc(x.title)}</span>
        <span class="msub">${tag(x)}${sub ? `<span class="muted small">${sub}</span>` : ''}</span>
        ${hasBlocker(x) ? `<span class="waiting-on is-flag">${icon('flag', 12)} Blocked: ${esc(x.blocker.reason)}</span>` : ''}
      </div>
      ${blocked ? `<span class="muted small">Starts ${fmtShort(x.start)}</span>` : dueLabel(x)}
    </li>${!blocked && needsPrompt(x, me.id, t) ? `<li class="mrow-ask">${overduePrompt(x)}</li>` : ''}`;
  };

  const manager = can.manage(me);
  const scope = manager ? ui.workScope : 'mine';
  const [next, ...rest] = yourTurn;
  const hero = next ? `
    <article class="focus">
      <div class="focus-main" data-action="task.open" data-id="${next.id}" tabindex="0" role="button">
        <p class="eyebrow">Up next</p>
        <div class="tc-top">${tag(next)}<span class="muted small">${esc(state.milestones.find((m) => m.id === next.milestoneId)?.title || '')}</span></div>
        <h2>${esc(next.title)}</h2>
        <div class="tc-meta">${next.role ? roleChip(next.role) : ''} ${dueLabel(next)}
          ${safeUrl(next.link) ? `<a class="link small" href="${esc(safeUrl(next.link))}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Open file ↗</a>` : ''}</div>
      </div>
      ${hasBlocker(next) ? `<div class="focus-ask">${blockerNote(next, state.users, true)}</div>` : needsPrompt(next, me.id, t) ? `<div class="focus-ask">${overduePrompt(next)}</div>` : ''}
      <div class="tc-actions">
        ${next.status === 'inprogress' ? '' : `<button class="btn btn-ghost" data-action="task.start" data-id="${next.id}">Start</button>`}
        <button class="btn btn-done" data-action="task.done" data-id="${next.id}">${icon('check', 16)} Mark done</button>
      </div>
    </article>` : `<div class="focus calm"><h2>Nothing needs you right now</h2><p class="muted">Enjoy the quiet, or add a task of your own.</p></div>`;

  const summary = [`${doneWeek.length} done this week`, waiting.length ? `${waiting.length} coming up` : ''].filter(Boolean).join(' · ');

  const view = workView();
  const cal = view === 'calendar' && scope !== 'team';
  const toggle = scope === 'team' ? '' : `<div class="seg" role="group" aria-label="Layout">
      <button class="filter ${view === 'list' ? 'on' : ''}" data-action="work.view" data-v="list">${icon('list', 14)} List</button>
      <button class="filter ${view === 'calendar' ? 'on' : ''}" data-action="work.view" data-v="calendar">${icon('calendar', 14)} Calendar</button></div>`;
  return `
  <section class="page narrow-ish ${cal ? 'cal-wide' : ''}">
    <header class="page-head">
      <div>
        <p class="eyebrow">${fmtLong(t)}</p>
        <h1>${greeting()}, ${esc(callName(me))}</h1>
        <p class="lead">${headline} <span class="muted">${summary}</span></p>
      </div>
      <div class="head-actions"><button class="btn btn-ghost" data-action="calfeed.open" title="See your tasks in Google Calendar">${icon('calendar', 16)} Add to Google Calendar</button>
      <button class="btn btn-primary" data-action="task.new">${icon('plus', 16)} New task</button></div>
    </header>

    ${installBanner()}
    <div class="work-bar">
      ${manager ? `<div class="filters" role="group" aria-label="View">
        <button class="filter ${scope === 'mine' ? 'on' : ''}" data-action="work.scope" data-v="mine">Mine</button>
        <button class="filter ${scope === 'team' ? 'on' : ''}" data-action="work.scope" data-v="team">Team tasks</button></div>` : '<span></span>'}
      ${toggle}
    </div>

    ${scope === 'team' ? teamTasksPanel({ state, me }) : cal ? calendar({ state, mine, byId, t }) : `
    ${hero}
    ${rest.length ? `<h2 class="sect">Then <span class="count">${rest.length}</span></h2>
    <ul class="mlist card">${rest.map((x) => row(x)).join('')}</ul>` : ''}

    ${waiting.length ? `<details class="fold" ${ui.foldWaiting ? 'open' : ''}>
      <summary data-action="fold.waiting">Coming up, waiting on others <span class="count">${waiting.length}</span></summary>
      <ul class="mlist card">${waiting.slice(0, 8).map((x) => row(x, { blocked: true })).join('')}</ul>
      ${waiting.length > 8 ? `<p class="muted small">+ ${waiting.length - 8} more later.</p>` : ''}
    </details>` : ''}

    ${recent.length ? `<details class="fold" ${ui.foldRecent ? 'open' : ''}>
      <summary data-action="fold.recent">Recently finished</summary>
      <ul class="recent">${recent.map((x) => `<li>${icon('check', 15)} ${esc(x.title)} <span class="muted small">· ${esc(projectOf(x)?.code || 'Task')} · ${fmtShort(x.completedDate)}</span></li>`).join('')}</ul>
    </details>` : ''}`}
  </section>`;
}

Object.assign(actions, {
  'work.view': ({ v }) => { ui.workView = v; localStorage.setItem('dart-work-view', v); rerender(); },
  'cal.nav': ({ v }) => {
    const [y, m] = monthOf(today()).split('-').map(Number);
    const d = Number(v) === 0 ? new Date() : new Date(y, m - 1 + Number(v), 1);
    ui.calMonth = fmt(d).slice(0, 7); ui.calDay = ''; rerender();
  },
  'cal.day': ({ d }) => { ui.calDay = d; rerender(); },
  'work.scope': ({ v }) => { ui.workScope = v; rerender(); },
  'fold.waiting': () => { ui.foldWaiting = !ui.foldWaiting; rerender(); },
  'fold.recent': () => { ui.foldRecent = !ui.foldRecent; rerender(); },
});

export { progressBar };
