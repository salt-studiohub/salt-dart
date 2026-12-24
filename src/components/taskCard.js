import { avatar, dueLabel, esc, kindChip, roleChip } from '../ui.js';
import { safeUrl } from '../domain/links.js';
import { icon } from './icons.js';
import { blockers, isBlocked } from '../domain/tasks.js';
import { shortName } from '../domain/names.js';
import { fmtShort, today } from '../domain/dates.js';
import { hasBlocker, needsPrompt } from '../domain/blockers.js';
import { blockerNote, overduePrompt } from './blockerUi.js';

/** Label for a standalone task: personal, or who handed it over. */
export function soloLabel(task, ctx) {
  if (!task.createdBy || task.createdBy === task.assigneeId) return 'Personal task';
  const by = ctx.users.find((u) => u.id === task.createdBy);
  return `Task from ${by ? shortName(by.name) : 'a supervisor'}`;
}

/** Card used on My Work. `ctx` = { byId, users, projects, milestones, me } */
export function taskCard(task, ctx) {
  const project = ctx.projects.find((c) => c.id === task.projectId);
  const ms = ctx.milestones.find((m) => m.id === task.milestoneId);
  const blocked = isBlocked(task, ctx.byId);
  const waits = blocked ? blockers(task, ctx.byId) : [];

  let waiting = '';
  if (blocked) {
    const first = waits[0];
    const who = ctx.users.find((u) => u.id === first.assigneeId);
    waiting = `<div class="waiting">${icon('clock', 14)}<span>Waiting for <b>${esc(first.title)}</b>${who ? ` · ${esc(shortName(who.name))}` : ''}${waits.length > 1 ? ` +${waits.length - 1} more` : ''}</span></div>`;
  }

  const buttons = blocked
    ? `<span class="muted small">Expected start ${fmtShort(task.start)}</span>`
    : task.status === 'inprogress'
      ? `<button class="btn btn-done" data-action="task.done" data-id="${task.id}">${icon('check', 16)} Mark done</button>`
      : `<button class="btn btn-ghost" data-action="task.start" data-id="${task.id}">Start</button>
         <button class="btn btn-done" data-action="task.done" data-id="${task.id}">${icon('check', 16)} Done</button>`;

  return `
  <article class="task-card ${blocked ? 'is-blocked' : ''}">
    <div class="tc-main" data-action="task.open" data-id="${task.id}" tabindex="0" role="button">
      <div class="tc-top">
        ${project
          ? `<span class="project-tag">${esc(project.code || project.name)}</span><span class="muted small">${esc(ms?.title)}</span>`
          : `<span class="project-tag solo">${esc(soloLabel(task, ctx))}</span>`}
      </div>
      <h4>${esc(task.title)}${kindChip(task)}</h4>
      ${waiting}
      <div class="tc-meta">${task.role ? roleChip(task.role) : ''} ${dueLabel(task)}
        ${safeUrl(task.link) ? `<a class="link small" href="${esc(safeUrl(task.link))}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Open file ↗</a>` : ''}
      </div>
    </div>
    ${hasBlocker(task) ? blockerNote(task, ctx.users, true) : needsPrompt(task, ctx.me?.id, today()) ? overduePrompt(task) : ''}
    <div class="tc-actions">${buttons}</div>
  </article>`;
}

export const miniAvatar = (users, id) => avatar(users.find((u) => u.id === id), 24);
