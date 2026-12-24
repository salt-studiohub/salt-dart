import { actions, avatar, dueLabel, esc, healthPill, progressBar, rerender, roleChip, ui } from '../ui.js';
import { icon } from '../components/icons.js';
import { healthRules, projectHealth, turnaroundByRole, workloadByPerson } from '../domain/progress.js';
import { isLive, isOverdue, isFinished } from '../domain/tasks.js';
import { addDays, fmtShort, today } from '../domain/dates.js';
import { ROLES } from '../domain/templates.js';
import { blockerAgeDays, openBlockers } from '../domain/blockers.js';

export function portfolioView({ state }) {
  const t = today();
  const projects = state.projects.filter(isLive);
  const all = state.tasks.filter(isLive);
  const rows = projects.map((c) => ({ c, h: projectHealth(all.filter((x) => x.projectId === c.id), t, healthRules(state.settings)) }));
  const active = rows.filter((r) => r.h.status !== 'complete');
  const onTrack = active.filter((r) => r.h.status === 'on-track' || r.h.status === 'not-started').length;
  const overdue = all.filter((x) => isOverdue(x, t));
  const doneWeek = all.filter((x) => x.status === 'done' && x.completedDate >= addDays(t, -7)).length;
  const workload = workloadByPerson(all, t).sort((a, b) => b.open - a.open);
  const maxOpen = Math.max(1, ...workload.map((w) => w.open));
  const turn = turnaroundByRole(all, state.settings.schedule);

  const flag = (h) => (['at-risk', 'behind'].includes(h.status) ? healthPill(h) : h.status === 'complete' ? '<span class="muted small">Complete</span>' : h.status === 'not-started' ? '<span class="muted small">Not started</span>' : '');
  const userOf = (id) => state.users.find((u) => u.id === id);
  const late = overdue.sort((a, b) => (a.due < b.due ? -1 : 1));
  const shown = ui.showAllLate ? late : late.slice(0, 5);
  const blocked = openBlockers(all);
  const blockedBy = blocked.reduce((m, x) => ({ ...m, [x.projectId]: (m[x.projectId] || 0) + 1 }), {});
  const needAttn = active.filter((r) => ['at-risk', 'behind'].includes(r.h.status)).length;

  return `
  <section class="page narrow-ish wide-list">
    <header class="page-head"><div><h1>Portfolio</h1>
      <p class="lead">${active.length} active ${active.length === 1 ? 'project' : 'projects'}${needAttn ? `, <b class="late">${needAttn} need attention</b>` : ', all on track'}.
        <span class="muted">${overdue.length} overdue tasks · ${blocked.length} reported ${blocked.length === 1 ? 'blocker' : 'blockers'} · ${doneWeek} done this week</span></p></div></header>

    <h2 class="sect">Projects</h2>
    <div class="plist card">${rows.map(({ c, h }) => `
      <a class="prow" href="#/project/${c.id}">
        <div class="pmain"><span class="pname">${esc(c.name)}</span><span class="psub">${esc([c.code, c.kind].filter(Boolean).join(' · '))}</span></div>
        <div class="pprog">${progressBar(h.pct, 'thin')}<span class="muted small">${h.pct}%</span></div>
        <div class="pflag">${flag(h)}${h.overdue ? `<span class="due late">${h.overdue} overdue</span>` : ''}${blockedBy[c.id] ? `<span class="due late">${blockedBy[c.id]} blocked</span>` : ''}</div>
        <span class="muted small pdate">Target ${fmtShort(h.baselineEnd)}${h.slip > 0 ? `<br><b class="late">Forecast ${fmtShort(h.forecastEnd)}</b>` : ''}</span>
        <span></span>
      </a>`).join('')}</div>

    <h2 class="sect">Blockers <span class="count">${blocked.length}</span></h2>
    ${blocked.length ? `<ul class="mlist card blk-list">${blocked.map((x) => {
      const c = state.projects.find((p) => p.id === x.projectId), who = userOf(x.blocker.byId), on = userOf(x.blocker.waitingOnId), age = blockerAgeDays(x.blocker);
      return `<li class="mrow"><div class="mmain" data-action="task.open" data-id="${x.id}" tabindex="0" role="button"><span class="mtitle">${esc(x.title)}</span>
        <span class="blk-reason">${esc(x.blocker.reason)}</span>
        <span class="msub"><span class="project-tag ${c ? '' : 'solo'}">${esc(c?.code || 'Task')}</span><span class="muted small">${avatar(who, 18)} ${esc(who?.name || '?')}${on ? ` · waiting on ${esc(on.name)}` : ''}</span></span></div>
        <span class="due ${age >= 3 ? 'late' : ''}">${age ? `${age}d open` : 'today'}</span>
        <button class="btn btn-ghost small-btn" data-action="blocker.resolve" data-id="${x.id}">Resolved</button></li>`; }).join('')}</ul>`
      : `<div class="card muted">No reported blockers. People can report one from any task, and are asked when a deadline passes.</div>`}

    ${late.length ? `<h2 class="sect">Overdue <span class="count">${late.length}</span></h2>
    <ul class="mlist card">${shown.map((x) => { const u = userOf(x.assigneeId); const c = state.projects.find((p) => p.id === x.projectId); return `
      <li class="mrow"><div class="mmain" data-action="task.open" data-id="${x.id}" tabindex="0" role="button"><span class="mtitle">${esc(x.title)}</span>
        <span class="msub"><span class="project-tag ${c ? '' : 'solo'}">${esc(c?.code || 'Task')}</span><span class="muted small">${avatar(u, 18)} ${esc(u?.name || 'Unassigned')}</span></span></div>${dueLabel(x)}</li>`; }).join('')}</ul>
    ${late.length > 5 ? `<button class="btn btn-ghost small-btn" data-action="late.toggle">${ui.showAllLate ? 'Show fewer' : `Show all ${late.length}`}</button>` : ''}` : ''}

    <details class="fold" ${ui.foldWorkload ? 'open' : ''}>
      <summary data-action="fold.workload">Workload by person</summary>
      <div class="card"><p class="muted small">Open tasks. The colored part is overdue.</p>
        ${workload.map((w) => { const u = userOf(w.userId); return `<div class="wl-row">${avatar(u, 26)}<span class="wl-name">${esc(u?.name || '?')}</span>
          <div class="wl-bar"><i style="width:${(w.open / maxOpen) * 100}%"><u style="width:${w.open ? (w.overdue / w.open) * 100 : 0}%"></u></i></div>
          <span class="small">${w.open}${w.overdue ? ` <b class="late">(${w.overdue} late)</b>` : ''}</span></div>`; }).join('')}</div>
    </details>

    <details class="fold" ${ui.foldTurn ? 'open' : ''}>
      <summary data-action="fold.turn">Turnaround: target vs actual</summary>
      <div class="card"><p class="muted small">Finished tasks by role. "On time" judges each person on their own turnaround, not on delays upstream.</p>
        <table class="table compact"><thead><tr><th>Role</th><th>Done</th><th>On time</th><th>Avg target</th><th>Avg actual</th></tr></thead>
        <tbody>${turn.map((r) => `<tr><td>${roleChip(r.role)} <span class="small muted">${esc(ROLES[r.role]?.label || '')}</span></td><td>${r.done}</td>
          <td class="${r.onTimePct < 60 ? 'late' : r.onTimePct >= 80 ? 'good-text' : ''}">${r.onTimePct}%</td><td>${r.avgTarget}d</td><td>${r.avgActual}d</td></tr>`).join('')}</tbody></table></div>
    </details>

    <p class="muted small cost-note">${icon('lock', 14)} Budget vs actual cost is planned for the next phase, for PMs and admins only.</p>
  </section>`;
}

Object.assign(actions, {
  'fold.workload': () => { ui.foldWorkload = !ui.foldWorkload; rerender(); },
  'fold.turn': () => { ui.foldTurn = !ui.foldTurn; rerender(); },
  'late.toggle': () => { ui.showAllLate = !ui.showAllLate; rerender(); },
});

export { isFinished };
