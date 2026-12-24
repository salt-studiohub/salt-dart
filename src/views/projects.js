import { actions, avatar, can, changes, esc, inputs, healthPill, progressBar, progressText, roleChip, dueLabel, kindChip, rerender, ui } from '../ui.js';
import { icon } from '../components/icons.js';
import { usesModules } from '../domain/projectTypes.js';
import { healthRules, projectHealth, milestoneProgress } from '../domain/progress.js';
import { indexById, isBlocked, isFinished, isLive, isOverdue } from '../domain/tasks.js';
import { isReviewWork } from '../domain/kinds.js';
import { diffDays, fmtShort, today } from '../domain/dates.js';
import { addMilestone, addModule, duplicateMilestoneById, removeMilestones, renameMilestone, renameModule, saveProjectTeam } from '../services.js';
import { hasBlocker } from '../domain/blockers.js';
import { shortName } from '../domain/names.js';
import { teamChanges, teamOf, cleanTeam } from '../domain/team.js';
import { toast } from '../ui.js';
import { currentUser } from '../session.js';
import { data } from '../data/index.js';
import { ROLES } from '../domain/templates.js';

export function projectsView({ state, me }) {
  const t = today();
  const all = state.projects.filter(isLive);
  const kinds = ['All', ...new Set(all.map((p) => p.kind || 'Other'))];
  if (!kinds.includes(ui.kindFilter)) ui.kindFilter = 'All';
  // Quiet by default: a status chip only appears when something needs attention.
  const flag = (h) => (['at-risk', 'behind'].includes(h.status) ? healthPill(h) : h.status === 'complete' ? `<span class="muted small">Complete</span>` : h.status === 'not-started' ? `<span class="muted small">Not started</span>` : '');
  const rows = all.filter((p) => ui.kindFilter === 'All' || (p.kind || 'Other') === ui.kindFilter).map((c) => {
    const tasks = state.tasks.filter((x) => x.projectId === c.id && isLive(x));
    const h = projectHealth(tasks, t, healthRules(state.settings));
    const team = [...new Set(teamOf(c).map((m) => m.userId))].slice(0, 4).map((id) => avatar(state.users.find((u) => u.id === id), 24)).join('');
    return `
    <a class="prow" href="#/project/${c.id}">
      <div class="pmain"><span class="pname">${esc(c.name)}</span><span class="psub">${esc([c.code, c.kind].filter(Boolean).join(' · '))}</span></div>
      <div class="pprog">${progressBar(h.pct, 'thin')}<span class="muted small">${h.pct}%</span></div>
      <div class="pflag">${flag(h)}${h.overdue ? `<span class="due late">${h.overdue} overdue</span>` : ''}</div>
      <span class="muted small pdate">${fmtShort(h.baselineEnd)}${h.slip > 0 ? ` <b class="late">+${h.slip}d</b>` : ''}</span>
      <div class="avatars pteam">${team}</div>
    </a>`;
  });
  return `
  <section class="page narrow-ish wide-list">
    <header class="page-head"><div><h1>Projects</h1><p class="lead">Courses, events, trainings and anything else your team runs.</p></div>
      <a class="btn btn-primary" href="#/new-project">${icon('plus', 16)} New project</a></header>
    ${kinds.length > 2 ? `<div class="filters" role="group" aria-label="Filter by type">${kinds.map((k) => `<button class="filter ${k === ui.kindFilter ? 'on' : ''}" data-action="kind.filter" data-kind="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : ''}
    ${rows.length ? `<div class="plist card">${rows.join('')}</div>` : '<div class="empty">No projects yet.</div>'}
  </section>`;
}

/** Bars per milestone on a shared time axis: where the work is, where the plan was, where today is. */
function timeline(tasks, milestones) {
  const t = today();
  const rows = milestones.map((m) => {
    const ts = tasks.filter((x) => x.milestoneId === m.id && isLive(x));
    if (!ts.length) return null;
    const s = ts.map((x) => x.start).sort()[0];
    const e = ts.map((x) => x.due).sort().pop();
    const bs = ts.map((x) => x.baseStart).sort()[0];
    const be = ts.map((x) => x.baseDue).sort().pop();
    return { m, s, e, bs, be, pct: milestoneProgress(tasks, m.id).pct };
  }).filter(Boolean);
  if (!rows.length) return '';
  const min = rows.map((r) => r.bs < r.s ? r.bs : r.s).sort()[0];
  const max = rows.map((r) => r.be > r.e ? r.be : r.e).sort().pop();
  const span = Math.max(diffDays(max, min), 1);
  const pos = (d) => `${(Math.max(0, Math.min(span, diffDays(d, min))) / span) * 100}%`;
  const width = (a, b) => `${(Math.max(1, diffDays(b, a) + 1) / span) * 100}%`;
  // Axis: a labelled tick on the 1st of each month (or each Monday for short projects), so every bar can be read against real dates.
  const ticks = [];
  const iso = (d) => d.toISOString().slice(0, 10);
  const d0 = new Date(`${min}T00:00:00Z`);
  if (span > 70) {
    for (let d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)); diffDays(iso(d), min) < span - 4; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
      ticks.push({ at: iso(d), label: d.toLocaleString('en', { month: 'short', timeZone: 'UTC' }) + (d.getUTCMonth() === 0 ? ` ${d.getUTCFullYear()}` : '') });
    }
  } else {
    for (let d = new Date(d0.getTime() + ((8 - (d0.getUTCDay() || 7)) % 7) * 864e5); diffDays(iso(d), min) < span - 2; d = new Date(d.getTime() + 7 * 864e5)) ticks.push({ at: iso(d), label: fmtShort(iso(d)) });
  }
  const frac = (d) => (Math.max(0, Math.min(span, diffDays(d, min))) / span).toFixed(4);
  return `
  <details class="card timeline">
    <summary><b>Timeline</b>
      <span class="tl-range"><b>${fmtShort(min)}</b> <span aria-hidden="true">→</span> <b>${fmtShort(max)}</b></span>
      <span class="tl-legend"><i class="sw plan"></i>original plan <i class="sw bar"></i>progress <i class="sw full"></i>done</span></summary>
    <div class="tl-rows">
      <div class="tl-axis"><span></span><div class="tl-ticks">${ticks.map((k) => `<span style="--x:${frac(k.at)}">${esc(k.label)}</span>`).join('')}</div><span class="tl-dh">Dates</span></div>
      <div class="tl-grid" aria-hidden="true">${ticks.map((k) => `<i style="--x:${frac(k.at)}"></i>`).join('')}</div>
      ${rows.map((r) => `
      <div class="tl-row"><span class="tl-label" title="${esc(r.m.title)}">${esc(r.m.title)}</span>
        <div class="tl-track">
          <i class="tl-plan" style="left:${pos(r.bs)};width:${width(r.bs, r.be)}"></i>
          <i class="tl-bar ${r.pct === 100 ? 'full' : ''}" style="left:${pos(r.s)};width:${width(r.s, r.e)}"><u style="width:${r.pct}%"></u></i>
        </div>
        <span class="tl-dates">${fmtShort(r.s)} – <b class="${r.e > r.be && r.pct < 100 ? 'late' : ''}">${fmtShort(r.e)}</b></span></div>`).join('')}
      <div class="tl-today" style="--t:${frac(t)}"><span>Today · ${fmtShort(t)}</span></div>
    </div>
  </details>`;
}

export function projectView({ state, me, route }) {
  const project = state.projects.find((c) => c.id === route.id && !c.deleted);
  if (!project) return `<section class="page"><div class="empty">Project not found. <a href="#/projects">Back to projects</a></div></section>`;
  const t = today();
  const tasks = state.tasks.filter((x) => x.projectId === project.id && isLive(x));
  const mss = state.milestones.filter((m) => m.projectId === project.id && !m.deleted).sort((a, b) => a.order - b.order);
  const byId = indexById(state.tasks);
  const h = projectHealth(tasks, t, healthRules(state.settings));
  const HEALTH_LABELS = { 'on-track': 'On track', 'at-risk': 'At risk', behind: 'Behind', complete: 'Complete', 'not-started': 'Not started' };
  const nReported = tasks.filter(hasBlocker).length;
  const planned = tasks.length ? Math.round((tasks.filter((x) => x.baseDue && x.baseDue <= t).length / tasks.length) * 100) : 0;

  const members = teamOf(project);
  const people = members.map((m) => ({ m, u: state.users.find((x) => x.id === m.userId) }));
  const team = `<details class="addmenu team-pop"><summary class="team-sum" aria-label="Team: ${people.length} people">
      <span class="stack">${people.slice(0, 5).map(({ u }) => avatar(u, 30)).join('')}${people.length > 5 ? `<span class="stack-more">+${people.length - 5}</span>` : ''}</span>
      <span class="team-n">${people.length} ${people.length === 1 ? 'person' : 'people'}</span></summary>
    <div class="menu"><div class="muted small mh">Team</div>
      ${people.map(({ m, u }) => `<div class="team-line">${avatar(u, 24)}<span>${esc(u?.name || '—')}</span>${roleChip(m.role)}</div>`).join('')}
      ${can.manageProject(currentUser(), project) ? `<button type="button" class="mi-new" data-action="team.open" data-id="${project.id}">${icon('pencil', 14)} Edit team</button>` : ''}
    </div></details>`;

  // Filters: narrow every milestone to the tasks you care about.
  const filterKey = ui.pdFilterFor === project.id ? ui.pdFilter || 'all' : 'all';
  const open = tasks.filter((x) => !isFinished(x));
  const matchers = {
    all: () => true,
    mine: (x) => x.assigneeId === me.id && !isFinished(x),
    overdue: (x) => isOverdue(x, t),
    review: (x) => isReviewWork(x),
    blocked: (x) => !isFinished(x) && (isBlocked(x, byId) || hasBlocker(x)),
  };
  const match = matchers[filterKey];
  const filtering = filterKey !== 'all';
  const filterBar = `<div class="pfilters" role="group" aria-label="Filter tasks">${[['all', 'All'], ['mine', 'Mine'], ['overdue', 'Overdue'], ['blocked', 'Blocked'], ['review', 'Reviews']].map(([k, l]) => {
    const n = k === 'all' ? tasks.length : tasks.filter(matchers[k]).length;
    return `<button type="button" class="${filterKey === k ? 'on' : ''} ${k === 'overdue' && n ? 'is-bad' : ''}" data-action="pd.filter" data-f="${k}" data-p="${project.id}" aria-pressed="${filterKey === k}">${l} <span>${n}</span></button>`;
  }).join('')}</div>`;

  const nextUp = open.filter((x) => !isBlocked(x, byId)).sort((a, b) => (a.due || '').localeCompare(b.due || '')).slice(0, 5);
  const nextHtml = !filtering && nextUp.length ? `<section class="card nextup"><h3>Next up${(() => { const late = open.filter((x) => isOverdue(x, t)); if (late.length < 3) return ''; const oldest = Math.max(...late.map((x) => diffDays(t, x.due))); return `<span class="nu-late">${late.length} overdue · oldest ${oldest}d</span>`; })()}</h3><ul class="plain-list">${nextUp.map((x) => {
    const u = state.users.find((p) => p.id === x.assigneeId);
    const ms = mss.find((m) => m.id === x.milestoneId);
    return `<li class="nu-row" data-action="task.open" data-id="${x.id}" tabindex="0" role="button">
      <span class="nu-main"><b>${esc(x.title)}${kindChip(x)}</b><small>${esc(ms ? (ms.moduleTitle && ms.title.startsWith(ms.moduleTitle) ? ms.title : [ms.moduleTitle, ms.title].filter(Boolean).join(' · ')) : '')}</small></span>
      <span class="nu-who">${avatar(u, 22)}<span class="small">${esc(u ? shortName(u.name) : 'Unassigned')}</span></span>${dueLabel(x)}</li>`;
  }).join('')}</ul></section>` : '';

  const taskRow = (x) => {
    const u = state.users.find((p) => p.id === x.assigneeId);
    const blocked = isBlocked(x, byId);
    const deps = blocked ? (x.dependsOn || []).map((id) => byId.get(id)).filter((d) => d && !isFinished(d)) : [];
    return `
    <li class="trow s-${x.status} ${blocked ? 'is-blocked' : ''}" data-action="task.open" data-id="${x.id}" tabindex="0" role="button">
      <span class="check ${x.status}" aria-hidden="true">${x.status === 'done' ? icon('check', 14) : x.status === 'inprogress' ? icon('half', 14) : x.status === 'skip' ? icon('minus', 14) : ''}</span>
      <span class="ttitle">${esc(x.title)}${kindChip(x)}${hasBlocker(x) ? `<small class="waiting-on is-flag">${icon('flag', 12)} Blocked: ${esc(x.blocker.reason)}</small>` : ''}${deps.length ? `<small class="waiting-on">${icon('clock', 12)} Waiting on ${esc(deps[0].title)}${deps.length > 1 ? ` +${deps.length - 1}` : ''}</small>` : ''}</span>
      <span class="tassignee">${avatar(u, 24)}<span class="small">${esc(u ? shortName(u.name) : 'Unassigned')}</span></span>
      ${dueLabel(x)}
    </li>`;
  };

  const msDone = (m) => { const ts = tasks.filter((x) => x.milestoneId === m.id); return ts.length > 0 && ts.every(isFinished); };
  // Inside a module box, drop the module's name from a milestone's title: "Module 1 · Video 1" reads "Video 1".
  const shortTitle = (m) => {
    const rest = m.moduleTitle && m.title.startsWith(m.moduleTitle) ? m.title.slice(m.moduleTitle.length).replace(/^[\s·:\-–—]+/, '') : '';
    return rest ? rest[0].toUpperCase() + rest.slice(1) : m.title;
  };
  const msCard = (m, inModule = false) => {
    const all = tasks.filter((x) => x.milestoneId === m.id).sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.order - b.order);
    const ts = all.filter(match);
    if (filtering && !ts.length) return '';
    const p = milestoneProgress(tasks, m.id);
    const active = ts.some((x) => !isFinished(x) && !isBlocked(x, byId));
    return `
    <details class="card ms" data-ms="${m.id}" ${active || filtering ? 'open' : ''}>
      <summary>
        <span class="ms-title">${esc(inModule ? shortTitle(m) : m.title)}</span>
        <span class="ms-mini" title="${p.finished} of ${p.total} done"><i style="width:${p.pct}%"></i></span><span class="ms-count">${p.finished}/${p.total}</span>
        <span class="ms-meta">${progressText(p.finished, p.total, all.filter((x) => isOverdue(x, t)).length)}</span>
        ${can.manageProject(me, project) ? `<button class="icon-btn" title="Duplicate milestone" aria-label="Duplicate milestone ${esc(m.title)}" data-action="ms.duplicate" data-id="${m.id}">${icon('copy', 16)}</button><button class="icon-btn" title="Edit or remove milestone" aria-label="Edit milestone" data-action="ms.edit" data-id="${m.id}">${icon('pencil', 16)}</button>` : ''}
      </summary>
      <ul class="tlist">${ts.map(taskRow).join('')}</ul>
      ${can.contribute(me, project) ? `<button class="btn btn-ghost small-btn" data-action="task.add" data-ms="${m.id}">${icon('plus', 14)} Add task</button>` : ''}
    </details>`;
  };
  // Group milestones into their module. A module with several milestones gets a heading; a lone milestone stands alone.
  const units = [];
  mss.forEach((m) => {
    const last = units[units.length - 1];
    if (m.moduleId && last && last.moduleId === m.moduleId) last.list.push(m);
    else units.push({ moduleId: m.moduleId, title: m.moduleTitle, list: [m] });
  });
  const unitDone = (u) => u.list.every(msDone);
  const unitHtml = (u) => {
    if (!u.moduleId || !u.title) return u.list.map((m) => msCard(m)).join('');
    if (filtering && !u.list.some((m) => tasks.some((x) => x.milestoneId === m.id && match(x)))) return '';
    const ts = tasks.filter((x) => u.list.some((m) => m.id === x.milestoneId));
    const fin = ts.filter(isFinished).length;
    const shut = (ui.shutMods || []).includes(u.moduleId);
    return `<details class="modbox" ${shut ? '' : 'open'}><summary class="modhead" data-action="mod.toggle" data-module="${u.moduleId}" aria-expanded="${!shut}"><h3>${esc(u.title)}</h3>${can.manageProject(me, project) ? `<button class="icon-btn" title="Edit or remove module" aria-label="Edit module" data-action="mod.edit" data-id="${project.id}" data-module="${u.moduleId}">${icon('pencil', 15)}</button>` : ''}${can.contribute(me, project) ? `<button class="btn btn-ghost small-btn" data-action="add.open" data-kind="milestone" data-id="${project.id}" data-module="${u.moduleId}">${icon('plus', 14)} Milestone</button>` : ''}<span class="ms-meta">${progressText(fin, ts.length, ts.filter((x) => isOverdue(x, t)).length)}</span></summary>${u.list.map((m) => msCard(m, true)).join('')}</details>`;
  };
  const finished = units.filter(unitDone);
  const hasModules = units.some((u) => u.moduleId && u.title);
  const finishedCount = hasModules ? finished.filter((u) => u.moduleId).length : finished.reduce((a, u) => a + u.list.length, 0);
  const finishedWord = hasModules ? 'module' : 'milestone';
  const msHtml = filtering ? units.map(unitHtml).join('') : units.filter((u) => !unitDone(u)).map(unitHtml).join('')
    + (!filtering && finished.length ? `<details class="fold" ${ui.foldDoneMs ? 'open' : ''}><summary data-action="fold.doneMs">${icon('check', 15)} ${finishedCount} finished ${finishedWord}${finishedCount === 1 ? '' : 's'}</summary>${finished.map(unitHtml).join('')}</details>` : '');

  return `
  <section class="page narrow-ish">
    <div class="pmini" id="pmini" role="button" tabindex="0" data-action="pd.top" aria-label="${esc(project.name)}: ${h.pct}% done, ${HEALTH_LABELS[h.status]}. Back to top">
      <div class="pmini-in"><b class="pmini-name">${esc(project.name)}</b>
        <span class="pmini-meta">${h.pct}%${h.overdue ? ` · <em>${h.overdue} overdue</em>` : ''}</span>
        <span class="health h-${h.status}">${HEALTH_LABELS[h.status]}</span></div>
      <i class="pmini-bar"><u style="width:${h.pct}%"></u></i>
    </div>
    <a class="back" href="#/projects">${icon('arrow-left', 16)} All projects</a>
    <header class="project-head">
      <p class="eyebrow">${esc([project.code, project.kind].filter(Boolean).join(' · '))}</p>
      <h1>${esc(project.name)}</h1>
      <div class="pstats">
        <div class="pstat"><b>${h.pct}%</b><span>done · ${h.finished} of ${h.total} tasks</span></div>
        <div class="pstat ${h.overdue ? 'is-bad' : ''}"><b>${h.overdue}</b><span>overdue</span></div>
        ${nReported ? `<div class="pstat is-bad"><b>${nReported}</b><span>reported blocker${nReported === 1 ? '' : 's'}</span></div>` : ''}
        <div class="pstat ${h.slip > 0 ? 'is-warn' : ''}"><b>${fmtShort(h.forecastEnd)}</b><span>forecast finish · ${h.slip > 0 ? `${h.slip}d past the ${fmtShort(h.baselineEnd)} target` : `target ${fmtShort(h.baselineEnd)}`}</span></div>
        <span class="health big h-${h.status}">${HEALTH_LABELS[h.status]}</span>
      </div>
      <div class="pbar-wrap">${progressBar(h.pct)}${planned > 0 && planned < 100 ? `<i class="bar-today" style="left:${planned}%" title="Planned by today: ${planned}%"></i>` : ''}</div>
      <div class="team">${team}</div>
    </header>
    ${nextHtml}
    ${timeline(tasks, mss)}
    ${filterBar}
    ${hasModules && units.filter((u) => u.moduleId && !unitDone(u)).length > 1 ? `<div class="expand-all"><button class="link" data-action="mod.all" data-v="close">Collapse all modules</button><span class="muted">·</span><button class="link" data-action="mod.all" data-v="open">Expand all</button></div>` : ''}
    ${msHtml || `<div class="empty">Nothing here yet.${can.contribute(me, project) ? ' Use “Add” to create the first module or milestone.' : ''}</div>`}
    ${can.contribute(me, project) ? `<details class="addmenu"><summary class="btn btn-ghost">${icon('plus', 16)} Add</summary>
      <div class="menu up">
        <div class="muted small mh">Add to this project</div>
        ${usesModules(project, state.milestones) ? `<button type="button" data-action="add.open" data-kind="module" data-id="${project.id}"><b>Module</b><span class="muted small"> · a group of milestones</span></button>` : ''}
        <button type="button" data-action="add.open" data-kind="milestone" data-id="${project.id}"><b>Milestone</b><span class="muted small"> · ${usesModules(project, state.milestones) ? 'inside a module' : 'a step with tasks'}</span></button>
        <button type="button" data-action="add.open" data-kind="task" data-id="${project.id}"><b>Task</b><span class="muted small"> · into a milestone</span></button>
      </div></details>` : ''}
  </section>`;
}

/** Show the compact header once the full one has scrolled up under the top bar. */
function syncMini() {
  const m = document.getElementById('pmini'), head = document.querySelector('.project-head');
  if (!m || !head) return;
  const bar = document.querySelector('.topbar');
  const top = bar ? bar.getBoundingClientRect().bottom : 0;
  m.style.top = `${Math.max(0, top)}px`;
  m.classList.toggle('show', head.getBoundingClientRect().bottom < top + 6);
}
let miniQueued = false;
const queueMini = () => { if (miniQueued) return; miniQueued = true; requestAnimationFrame(() => { miniQueued = false; syncMini(); }); };
window.addEventListener('scroll', queueMini, { passive: true });
window.addEventListener('resize', queueMini);
new MutationObserver(queueMini).observe(document.body, { childList: true, subtree: true }); // after every redraw

Object.assign(actions, {
  'pd.top': () => window.scrollTo({ top: 0, behavior: 'smooth' }),
  'pd.filter': ({ f, p }) => { ui.pdFilter = f; ui.pdFilterFor = p; rerender(); },
  'fold.doneMs': () => { ui.foldDoneMs = !ui.foldDoneMs; rerender(); },
  'kind.filter': ({ kind }) => { ui.kindFilter = kind; rerender(); },
  'ms.rename': async ({ id }, e) => {
    e.preventDefault();
    e.stopPropagation();
    const m = data.getState().milestones.find((x) => x.id === id);
    const title = prompt('Rename milestone', m.title);
    if (title && title.trim()) { await renameMilestone(id, title.trim()); rerender(); }
  },
});

export { ROLES };


// ---------- editing the team of an existing project ----------
export function teamModal(state) {
  const m = ui.modal;
  if (m?.type !== 'team') return '';
  const project = state.projects.find((p) => p.id === m.id);
  const rows = ui.teamDraft || [];
  const users = state.users.filter((u) => u.active);
  const open = state.tasks.filter((t) => t.projectId === project.id && isLive(t) && !isFinished(t));
  const moves = teamChanges(teamOf(project), cleanTeam(rows), open);
  const name = (id) => state.users.find((u) => u.id === id)?.name || 'nobody';
  const to = {};
  moves.forEach((x) => { const k = x.to ? name(x.to) : 'Unassigned'; to[k] = (to[k] || 0) + 1; });
  return `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog team-dialog" role="dialog" aria-label="Edit team">
    <h2>Team for ${esc(project.name)}</h2>
    <p class="muted small">Roles are set per project: anyone can be PM here and LD on another project. The PM role lets a person manage this project (team, milestones, tasks). Tasks go to the first person listed for their role, unless you change a task by hand.</p>
    <div class="team-rows">${rows.map((r, i) => {
      const first = rows.findIndex((x) => x.role === r.role) === i;
      return `<div class="team-row">
        <select data-change="team.person" data-i="${i}" aria-label="Person">${r.userId ? '' : '<option value="" selected disabled>Choose person…</option>'}${[...users].sort((a, b) => (b.roleType === r.role) - (a.roleType === r.role)).map((u) => `<option value="${u.id}" ${u.id === r.userId ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
        <select data-change="team.role" data-i="${i}" aria-label="Role">${Object.keys(ROLES).map((k) => `<option value="${k}" ${k === r.role ? 'selected' : ''}>${k}</option>`).join('')}</select>
        ${first ? '<span class="vis is-team static">default</span>' : `<button type="button" class="linkish" data-action="team.default" data-i="${i}">make default</button>`}
        <button type="button" class="icon-btn" data-action="team.rm" data-i="${i}" aria-label="Remove ${esc(name(r.userId))} from ${esc(r.role)}">${icon('close', 15)}</button>
      </div>`;
    }).join('') || '<p class="muted">Nobody yet.</p>'}</div>
    <button type="button" class="add" data-action="team.add">${icon('plus', 13)} person</button>
    ${moves.length ? `<p class="team-effect"><b>${moves.length} open ${moves.length === 1 ? 'task' : 'tasks'}</b> will move: ${Object.entries(to).map(([k, n]) => `${n} to ${esc(k)}`).join(', ')}. Everyone affected is notified.</p>` : ''}
    <div class="form-actions"><button class="btn btn-primary" data-action="team.done">Done</button>
      <span class="autosave muted small" aria-live="polite">${esc(ui.teamStatus || 'Changes save automatically')}</span></div>
  </div>`;
}

// Autosave: a moment after the last change the team is written (open tasks move as the dialog says). Then the dialog refreshes.
let teamTimer = null;
async function saveTeamNow() {
  clearTimeout(teamTimer); teamTimer = null;
  const m = ui.modal;
  if (m?.type !== 'team' || !ui.teamDraft) return;
  ui.quiet = true;
  try {
    const res = await saveProjectTeam(m.id, ui.teamDraft, currentUser());
    ui.teamStatus = res.moved ? `Saved ✓ · ${res.moved} ${res.moved === 1 ? 'task' : 'tasks'} reassigned` : 'Saved ✓';
  } finally { ui.quiet = false; }
  rerender();
}
const changed = () => { ui.teamStatus = 'Saving…'; rerender(); clearTimeout(teamTimer); teamTimer = setTimeout(saveTeamNow, 700); };
ui.closers.push(async () => { if (teamTimer) await saveTeamNow(); });
Object.assign(changes, {
  'team.person': (el) => {
    const row = ui.teamDraft[Number(el.dataset.i)];
    if (!row.userId) { const u = data.getState().users.find((x) => x.id === el.value); if (u && ROLES[u.roleType]) row.role = u.roleType; } // a new row takes the person's own role
    row.userId = el.value; changed();
  },
  'team.role': (el) => { ui.teamDraft[Number(el.dataset.i)].role = el.value; changed(); },
});
Object.assign(actions, {
  'team.open': ({ id }) => {
    ui.teamDraft = teamOf(data.getState().projects.find((p) => p.id === id)).map((m) => ({ ...m }));
    ui.teamStatus = '';
    ui.modal = { type: 'team', id };
    rerender();
  },
  'team.add': () => {
    ui.teamDraft.push({ userId: '', role: Object.keys(ROLES)[0] }); // not saved until a person is chosen
    ui.teamStatus = ''; rerender();
  },
  'team.rm': ({ i }) => { ui.teamDraft.splice(Number(i), 1); changed(); },
  'team.default': ({ i }) => {
    const rows = ui.teamDraft, [r] = rows.splice(Number(i), 1);
    rows.splice(rows.findIndex((x) => x.role === r.role), 0, r);
    changed();
  },
  'team.done': async () => { if (teamTimer) await saveTeamNow(); ui.modal = null; ui.teamDraft = null; rerender(); },
});


// ---------- add a module, milestone or task to a live project ----------
export function addDialog(state) {
  const m = ui.modal;
  if (m?.type !== 'projadd') return '';
  const project = state.projects.find((p) => p.id === m.id);
  if (!project) return '';
  const mss = state.milestones.filter((x) => x.projectId === project.id && !x.deleted).sort((a, b) => a.order - b.order);
  const mods = [...new Map(mss.filter((x) => x.moduleId).map((x) => [x.moduleId, x.moduleTitle])).entries()];
  const msShort = (x) => (x.moduleTitle && x.title.startsWith(x.moduleTitle) ? x.title.slice(x.moduleTitle.length).replace(/^[\s·:\-–—]+/, '') || x.title : x.title);
  const own = (x) => (x.moduleTitle && x.title.startsWith(x.moduleTitle) ? x.title.slice(x.moduleTitle.length).replace(/^[\s·:\-–—]+/, '') || x.title : x.title);
  if (m.kind === 'msedit') {
    const x = state.milestones.find((q) => q.id === m.ms);
    if (!x) return '';
    const n = state.tasks.filter((t) => t.milestoneId === x.id && !t.deleted).length;
    return `<div class="overlay" data-action="modal.close"></div>
    <div class="dialog" role="dialog" aria-label="Edit milestone"><h2>Edit milestone</h2>
      <form data-form="proj.edit" data-kind="msedit" data-id="${project.id}" data-ms="${x.id}">
        <label>Name <input name="name" value="${esc(own(x))}" maxlength="80" required autofocus></label>
        ${x.moduleTitle ? `<p class="muted small">In ${esc(x.moduleTitle)}.</p>` : ''}
        ${m.confirm ? `<div class="confirm-box"><b>Remove “${esc(own(x))}”?</b><p class="small">Its ${n} ${n === 1 ? 'task' : 'tasks'} go to Trash with it, and anything elsewhere that waited for them stops waiting. An admin can restore it.</p>
          <div class="form-actions"><button type="button" class="btn btn-danger" data-action="proj.remove" data-id="${project.id}" data-ms="${x.id}">Yes, remove</button><button type="button" class="btn btn-ghost" data-action="msedit.back">Keep it</button></div></div>`
        : `<div class="form-actions"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-ghost" type="button" data-action="modal.close">Cancel</button>
          <button class="btn btn-ghost" type="button" data-action="ms.duplicate" data-id="${x.id}">${icon('copy', 14)} Duplicate</button>
          <button class="btn btn-danger-ghost" type="button" data-action="msedit.ask">Remove milestone</button></div>`}
      </form></div>`;
  }
  if (m.kind === 'modedit') {
    const list = mss.filter((x) => x.moduleId === m.module);
    if (!list.length) return '';
    const n = state.tasks.filter((t) => !t.deleted && list.some((x) => x.id === t.milestoneId)).length;
    return `<div class="overlay" data-action="modal.close"></div>
    <div class="dialog" role="dialog" aria-label="Edit module"><h2>Edit module</h2>
      <form data-form="proj.edit" data-kind="modedit" data-id="${project.id}" data-module="${m.module}">
        <label>Module name <input name="name" value="${esc(list[0].moduleTitle)}" maxlength="80" required autofocus></label>
        <p class="muted small">${list.length} ${list.length === 1 ? 'milestone' : 'milestones'} · ${n} ${n === 1 ? 'task' : 'tasks'}. Renaming updates the milestones inside it.</p>
        ${m.confirm ? `<div class="confirm-box"><b>Remove “${esc(list[0].moduleTitle)}”?</b><p class="small">All ${list.length} ${list.length === 1 ? 'milestone' : 'milestones'} and ${n} ${n === 1 ? 'task' : 'tasks'} in it go to Trash, and anything elsewhere that waited for them stops waiting. An admin can restore them.</p>
          <div class="form-actions"><button type="button" class="btn btn-danger" data-action="proj.remove" data-id="${project.id}" data-module="${m.module}">Yes, remove the module</button><button type="button" class="btn btn-ghost" data-action="msedit.back">Keep it</button></div></div>`
        : `<div class="form-actions"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-ghost" type="button" data-action="modal.close">Cancel</button>
          <button class="btn btn-danger-ghost" type="button" data-action="msedit.ask">Remove module</button></div>`}
      </form></div>`;
  }
  const shell = (title, body) => `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog" role="dialog" aria-label="${title}"><h2>${title}</h2>
    <form data-form="proj.add" data-kind="${m.kind}" data-id="${project.id}">${body}
      <div class="form-actions"><button class="btn btn-primary" type="submit">${m.kind === 'task' ? 'Continue' : 'Add'}</button>
        <button class="btn btn-ghost" type="button" data-action="modal.close">Cancel</button></div></form></div>`;
  if (m.kind === 'module') return shell('New module', `
    <label>Module name <input name="name" placeholder="e.g. Module 7" maxlength="80" required autofocus></label>
    <label>First milestone <input name="first" placeholder="e.g. Video 1" maxlength="80"></label>
    <p class="muted small">A module is a box that groups milestones. You can add more milestones to it afterwards.</p>`);
  if (m.kind === 'milestone') return shell('New milestone', `
    <label>Start from <select name="workflowId" id="ms-tpl"><option value="">Blank milestone (add tasks yourself)</option>${(state.workflows || []).filter((w) => !w.deleted).map((w) => `<option value="${w.id}" data-name="${esc(w.name)}">${esc(w.name)} · ${w.tasks.length} ${w.tasks.length === 1 ? 'task' : 'tasks'}</option>`).join('')}</select></label>
    <p class="muted small" id="ms-tpl-hint" hidden>The template's tasks are copied in and assigned by this project's team, starting from the next workday. Editing the template later won't change them.</p>
    <label>Milestone name <input name="name" id="ms-name" placeholder="e.g. Video 4" maxlength="80" required autofocus></label>
    ${!usesModules(project, state.milestones) ? '' : mods.length ? `<label>Goes in module <select name="moduleId" required>${mods.map(([id, t]) => `<option value="${id}" ${id === m.module ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : '<p class="small warn-text">This course has no modules yet. Add a module first; milestones live inside modules.</p>'}`);
  return shell('New task', mss.length ? `
    <label>Add it to which milestone? <select name="ms" required>${mss.map((x) => `<option value="${x.id}" ${x.id === m.ms ? 'selected' : ''}>${esc(x.moduleTitle ? `${x.moduleTitle} › ${msShort(x)}` : x.title)}</option>`).join('')}</select></label>
    <p class="muted small">Next you will set its name, role, length and who it starts after.</p>` : '<p class="muted">Add a milestone first. Tasks live inside milestones.</p>');
}

Object.assign(actions, {
  'mod.toggle': ({ module }, e) => {
    e?.preventDefault();
    const shut = new Set(ui.shutMods || []);
    shut.has(module) ? shut.delete(module) : shut.add(module);
    ui.shutMods = [...shut]; rerender();
  },
  'mod.all': ({ v }) => {
    ui.shutMods = v === 'close' ? data.getState().milestones.filter((m) => m.moduleId).map((m) => m.moduleId) : [];
    rerender();
  },
  'ms.duplicate': async ({ id }, e) => {
    e?.preventDefault(); e?.stopPropagation(); // the button sits inside the card's <summary>: don't also fold the card
    const btn = e?.target?.closest('button'); if (btn?.disabled) return; if (btn) btn.disabled = true; // one click = one copy
    try {
      const built = await duplicateMilestoneById(id, currentUser());
      ui.modal = null;
      toast(built ? `Duplicated as “${built.name.charAt(0).toUpperCase() + built.name.slice(1)}” · ${built.tasks.length} ${built.tasks.length === 1 ? 'task' : 'tasks'}` : 'That milestone is gone.');
    } catch (err) { console.error('Duplicate failed:', err); toast('Could not duplicate the milestone. Please try again.'); }
    rerender();
  },
  'ms.edit': ({ id }, e) => { e?.preventDefault(); e?.stopPropagation(); const x = data.getState().milestones.find((q) => q.id === id); ui.modal = { type: 'projadd', kind: 'msedit', id: x.projectId, ms: id }; rerender(); },
  'mod.edit': ({ id, module }, e) => { e?.preventDefault(); e?.stopPropagation(); ui.modal = { type: 'projadd', kind: 'modedit', id, module }; rerender(); },
  'msedit.ask': () => { ui.modal = { ...ui.modal, confirm: true }; rerender(); },
  'msedit.back': () => { ui.modal = { ...ui.modal, confirm: false }; rerender(); },
  'proj.remove': async ({ id, ms, module }) => {
    const me = currentUser(), s = data.getState();
    const ids = module ? s.milestones.filter((x) => x.projectId === id && x.moduleId === module && !x.deleted).map((x) => x.id) : [ms];
    const label = module ? `module “${s.milestones.find((x) => x.moduleId === module)?.moduleTitle}”` : undefined;
    const n = await removeMilestones(ids, me, label);
    ui.modal = null; toast(`${module ? 'Module' : 'Milestone'} removed${n ? ` · ${n} ${n === 1 ? 'task' : 'tasks'} in Trash` : ''}`); rerender();
  },
  'add.open': ({ kind, id, module, ms }, e) => {
    e?.preventDefault(); e?.stopPropagation();
    document.querySelectorAll('details.addmenu[open]').forEach((d) => d.removeAttribute('open'));
    ui.modal = { type: 'projadd', kind, id, module: module || '', ms: ms || '' }; rerender();
  },
});
inputs['proj.add'] = async (form) => {
  const me = currentUser(), fd = new FormData(form), id = form.dataset.id, kind = form.dataset.kind;
  if (kind === 'milestone' && usesModules(data.getState().projects.find((p) => p.id === id), data.getState().milestones) && !fd.get('moduleId')) return toast('Add a module first. Milestones in a course live inside modules.');
  if (kind === 'module') { await addModule(id, fd.get('name'), fd.get('first'), me); toast('Module added'); }
  else if (kind === 'milestone') { await addMilestone(id, fd.get('name'), me, { moduleId: fd.get('moduleId') || null, workflowId: fd.get('workflowId') || null }); toast('Milestone added'); }
  else { ui.modal = { type: 'newtask', ms: fd.get('ms') }; return rerender(); }
  ui.modal = null; rerender();
};

inputs['proj.edit'] = async (form) => {
  const me = currentUser(), name = new FormData(form).get('name');
  if (form.dataset.kind === 'msedit') await renameMilestone(form.dataset.ms, name, me);
  else await renameModule(form.dataset.id, form.dataset.module, name, me);
  ui.modal = null; toast('Saved'); rerender();
};
// Picking a template fills in the milestone name (unless you have typed your own).
document.addEventListener('change', (e) => {
  if (e.target.id !== 'ms-tpl') return;
  const name = document.getElementById('ms-name'), opt = e.target.selectedOptions[0];
  if (!name.value.trim() || name.dataset.auto === name.value) { name.value = opt.dataset.name || ''; name.dataset.auto = name.value; }
  document.getElementById('ms-tpl-hint').hidden = !e.target.value;
});
