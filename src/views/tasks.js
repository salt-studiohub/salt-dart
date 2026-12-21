import { callName } from '../domain/names.js';
// Standalone tasks: work that belongs to no project. Anyone can add their own;
// supervisors (PM / admin) can hand tasks to anyone and see everyone's.

import { actions, avatar, can, dueLabel, esc, progressBar, rerender, ui } from '../ui.js';
import { icon } from '../components/icons.js';
import { soloLabel } from '../components/taskCard.js';
import { isFinished, isLive, isOverdue } from '../domain/tasks.js';
import { today } from '../domain/dates.js';

/** Supervisors only: everyone's standalone tasks (tasks that belong to no project). */
export function teamTasksPanel({ state, me }) {
  const t = today();
  const manager = can.manage(me);
  const solo = state.tasks.filter((x) => isLive(x) && !x.projectId);
  // Members see tasks they own or created; supervisors see all.
  const visible = solo.filter((x) => manager || x.assigneeId === me.id || x.createdBy === me.id);
  const person = manager ? ui.personFilter : 'all';
  const byPerson = visible.filter((x) => person === 'all' || x.assigneeId === person);
  const show = byPerson.filter((x) => (ui.taskFilter === 'open' ? !isFinished(x) : isFinished(x)));
  show.sort((a, b) => (a.due < b.due ? -1 : 1));

  const assignees = [...new Set(visible.map((x) => x.assigneeId))].map((id) => state.users.find((u) => u.id === id)).filter(Boolean);
  const ctx = { users: state.users };
  const openCount = byPerson.filter((x) => !isFinished(x)).length;
  const lateCount = byPerson.filter((x) => isOverdue(x, t)).length;
  const doneCount = byPerson.filter(isFinished).length;

  const row = (x) => {
    const u = state.users.find((p) => p.id === x.assigneeId);
    return `
    <li class="trow solo s-${x.status}" data-action="task.open" data-id="${x.id}" tabindex="0" role="button">
      <span class="check ${x.status}" aria-hidden="true">${x.status === 'done' ? icon('check', 14) : x.status === 'inprogress' ? icon('half', 14) : ''}</span>
      <span class="ttitle">${esc(x.title)}<small>${esc(soloLabel(x, ctx))}</small></span>
      <span class="tassignee">${avatar(u, 24)}<span class="small">${esc(u ? callName(u) : 'Unassigned')}</span></span>
      ${dueLabel(x)}
      ${!isFinished(x) ? `<button class="btn btn-done small-btn" data-action="task.done" data-id="${x.id}" aria-label="Mark done">${icon('check', 14)}</button>` : '<span></span>'}
    </li>`;
  };

  return `
  <div class="team-panel">
    <div class="stats left">
      <div class="stat"><b>${openCount}</b><span>Open</span></div>
      <div class="stat ${lateCount ? 'warn' : ''}"><b>${lateCount}</b><span>Overdue</span></div>
      <div class="stat good"><b>${doneCount}</b><span>Done</span></div>
    </div>

    <div class="filters" role="group" aria-label="Filters">
      <button class="filter ${ui.taskFilter === 'open' ? 'on' : ''}" data-action="tasks.filter" data-v="open">Open</button>
      <button class="filter ${ui.taskFilter === 'done' ? 'on' : ''}" data-action="tasks.filter" data-v="done">Done</button>
      ${manager && assignees.length > 1 ? `<span class="filter-sep"></span>
        <button class="filter ${person === 'all' ? 'on' : ''}" data-action="tasks.person" data-v="all">Everyone</button>
        ${assignees.map((u) => `<button class="filter ${person === u.id ? 'on' : ''}" data-action="tasks.person" data-v="${u.id}">${esc(u.name.split(' ')[0])}</button>`).join('')}` : ''}
    </div>

    <div class="card">
      ${show.length ? `<ul class="tlist solo-list">${show.map(row).join('')}</ul>`
        : `<div class="empty">${ui.taskFilter === 'open' ? 'No open tasks. Add one with “New task”.' : 'Nothing finished yet.'}</div>`}
    </div>
    <p class="muted small">${icon('tasks', 14)} Standalone tasks have no project and no dependencies. Pick the dates and the assignee is notified.</p>
  </div>`;
}

Object.assign(actions, {
  'tasks.filter': ({ v }) => { ui.taskFilter = v; rerender(); },
  'tasks.person': ({ v }) => { ui.personFilter = v; rerender(); },
});

export { progressBar };
