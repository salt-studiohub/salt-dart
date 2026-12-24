// Shared UI state and small rendering helpers used by every view.

import { ROLES } from './domain/templates.js';
import { KINDS, kindOf } from './domain/kinds.js';
import { isProjectPM, teamOf } from './domain/team.js';
import { STATUS, isFinished, isOverdue } from './domain/tasks.js';
import { diffDays, fmtShort, today } from './domain/dates.js';
import { avatarSrc } from './domain/avatar.js';

/** Views register click handlers here: actions['task.done'] = (dataset, event) => ... */
export const actions = {};
/** Form submit handlers: inputs['task.save'] = (formElement) => ... */
export const inputs = {};
/** Change handlers for single controls: <select data-change="user.role"> */
export const changes = {};

export const ui = {
  modal: null, // { type: 'task', id } | { type: 'deactivate', id } | { type: 'email', id } ...
  bellOpen: false,
  meOpen: false, // the account menu (avatar), which is how phones sign out
  closers: [], // functions run (and awaited) before a dialog closes, e.g. to flush an autosave
  quiet: false, // true while an autosave writes: the screen is not redrawn under the person typing
  themeOpen: false,
  kindFilter: 'All',
  workScope: 'mine',
  draft: null,
  taskFilter: 'open',
  personFilter: 'all',
  toast: null,
  sound: localStorage.getItem('dart-sound') !== 'off',
};

let renderFn = () => {};
export const setRender = (fn) => (renderFn = fn);
export const rerender = () => renderFn();

export function toast(text) {
  ui.toast = { text, id: Date.now() };
  rerender();
  const id = ui.toast.id;
  setTimeout(() => {
    if (ui.toast?.id === id) {
      ui.toast = null;
      rerender();
    }
  }, 2600);
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const initials = (name) =>
  name.replace(/^(Dr|Mr|Ms|Mrs)\.?\s+/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

const PALETTE = ['#2a43c2', '#d1306b', '#a87000', '#0e7c6b', '#7a3fa0', '#c2461a', '#3a6b2a', '#1a1814'];
export const colorFor = (id) => PALETTE[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];

export function avatar(user, size = 28) {
  if (!user) return `<span class="avatar avatar-empty" style="--s:${size}px" title="Unassigned">?</span>`;
  const pic = avatarSrc(user.avatar); // a drawn avatar, if they made one
  if (pic) return `<span class="avatar has-pic" style="--s:${size}px" title="${esc(user.name)}"><img src="${pic}" alt="${esc(user.name)}" draggable="false"></span>`;
  return `<span class="avatar" style="--s:${size}px;background:${colorFor(user.id)}" title="${esc(user.name)}">${esc(initials(user.name))}</span>`;
}

export function kindChip(task) {
  const k = kindOf(task);
  return k ? `<span class="kind-chip k-${k}">${esc(KINDS[k].short || KINDS[k].label)}</span>` : '';
}

export function roleChip(role) {
  const r = ROLES[role];
  return `<span class="chip" style="--c:${r?.color || '#64748b'}" title="${esc(r?.label || role)}">${esc(role)}</span>`;
}

export function dueLabel(task) {
  if (task.status === 'done') return `<span class="due done">Done ${fmtShort(task.completedDate)}</span>`;
  if (task.status === 'skip') return `<span class="due">Skipped</span>`;
  const t = today();
  if (isOverdue(task, t)) {
    const n = diffDays(t, task.due);
    return `<span class="due late">Overdue ${n}d · ${fmtShort(task.due)}</span>`;
  }
  if (task.due === t) return `<span class="due soon">Due today</span>`;
  if (diffDays(task.due, t) <= 2) return `<span class="due soon">Due ${fmtShort(task.due)}</span>`;
  return `<span class="due">Due ${fmtShort(task.due)}</span>`;
}

export const statusPill = (task) =>
  `<span class="pill s-${task.status}">${STATUS[task.status]}</span>`;

export function progressBar(pct, cls = '') {
  return `<div class="bar ${cls}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>`;
}

/** Quiet progress for modules and milestones: nothing by default, a check when finished, a red chip only when something is late. The count is a tooltip. */
export function progressText(finished, total, overdue = 0) {
  const tip = `${finished} of ${total} done`;
  if (total > 0 && finished === total) return `<span class="pcount is-done" title="${tip}"><svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-label="All done" role="img"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>`;
  return overdue ? `<span class="pcount" title="${tip}"><span class="od-chip">${overdue} overdue</span></span>` : `<span class="pcount" title="${tip}"></span>`;
}

export function healthPill(health) {
  const labels = { 'on-track': 'On track', 'at-risk': 'At risk', behind: 'Behind', complete: 'Complete', 'not-started': 'Not started' };
  return `<span class="health h-${health.status}">${labels[health.status]}</span>`;
}

export const timeAgo = (ts) => {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};

export const can = {
  admin: (me) => me.permission === 'admin',
  manage: (me) => me.permission === 'admin' || me.permission === 'pm',
  /** Managing one project: admins and PMs everywhere, plus anyone holding the PM role on that project's team. */
  manageProject: (me, project) => me.permission === 'admin' || me.permission === 'pm' || isProjectPM(project, me.id),
  /** Adding modules, milestones and tasks to a project: its managers and everyone on its team. */
  contribute: (me, project) => me.permission === 'admin' || me.permission === 'pm' || !!project && (isProjectPM(project, me.id) || teamOf(project).some((m) => m.userId === me.id)),
  editTask: (me, task, project) => me.permission === 'admin' || me.permission === 'pm' || task.assigneeId === me.id || (!task.projectId && task.createdBy === me.id) || isProjectPM(project, me.id),
};

export { isFinished };
