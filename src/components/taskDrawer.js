import { driveButton } from './drivePicker.js';
import { actions, can, dueLabel, esc, inputs, rerender, roleChip, statusPill, toast, ui } from '../ui.js';
import { icon } from './icons.js';
import { data } from '../data/index.js';
import { currentUser } from '../session.js';
import { addStandaloneTask, addTask, completeTask, deleteTask, reopenTask, startTask, updateTask } from '../services.js';
import { indexById, isBlocked, isFinished, isLive } from '../domain/tasks.js';
import { fmtLong, nextWorkday, today, workdaysBetween } from '../domain/dates.js';
import { ROLES } from '../domain/templates.js';
import { celebrate } from './effects.js';
import { blockerNote } from './blockerUi.js';
import { hasBlocker } from '../domain/blockers.js';
import { KINDS, cleanKind, kindOf } from '../domain/kinds.js';

/**
 * One drawer for every kind of task:
 *   { type: 'task', id }       open an existing task (project or standalone)
 *   { type: 'newtask', ms }    new task inside a project milestone
 *   { type: 'newsolo' }        new standalone task (no project)
 */
export function taskDrawer(state, me) {
  const m = ui.modal;
  if (!m || !['task', 'newtask', 'newsolo'].includes(m.type)) return '';
  const isNew = m.type !== 'task';
  const blank = { id: '', title: '', role: Object.keys(ROLES)[0], workDays: 1, assigneeId: m.type === 'newsolo' ? me.id : null, dependsOn: [], link: '', note: '', status: 'todo', milestoneId: m.ms || null, projectId: m.type === 'newsolo' ? null : 'x', start: today(), due: today(), createdBy: me.id };
  const task = isNew ? blank : state.tasks.find((t) => t.id === m.id);
  if (!task) return '';
  const solo = !task.projectId;
  const ms = state.milestones.find((x) => x.id === task.milestoneId);
  const project = state.projects.find((p) => p.id === task.projectId);
  const manager = can.manageProject(me, project);
  const full = isNew || manager;                       // may edit structure (name, role, duration, dependencies)
  const editable = isNew || can.editTask(me, task, project);    // may change status, link, notes
  const byId = indexById(state.tasks);

  // Dependencies (project tasks only). Anything downstream can't also be upstream: that would be a loop.
  const downstream = new Set();
  const walk = (id) => state.tasks.forEach((t) => { if (isLive(t) && (t.dependsOn || []).includes(id) && !downstream.has(t.id)) { downstream.add(t.id); walk(t.id); } });
  if (!isNew && !solo) walk(task.id);
  const siblings = solo ? [] : state.tasks.filter((t) => t.milestoneId === task.milestoneId && isLive(t) && t.id !== task.id && !downstream.has(t.id));
  const blocked = !isNew && isBlocked(task, byId);
  const following = !isNew && !solo ? state.tasks.filter((t) => isLive(t) && (t.dependsOn || []).includes(task.id)) : [];

  // Who can this task be handed to? Supervisors: anyone. Everyone else: themselves.
  const assignable = state.users.filter((u) => u.active && (manager || u.id === me.id || u.id === task.assigneeId));
  const creator = state.users.find((u) => u.id === task.createdBy);
  const canDelete = !isNew && (manager || (solo && task.createdBy === me.id));
  const lock = full ? '' : 'disabled';
  const lockSolo = editable ? '' : 'disabled';
  const eyebrow = solo ? (task.createdBy && task.createdBy !== task.assigneeId && creator ? `Task from ${esc(creator.name)}` : 'Standalone task') : esc(ms?.title || '');

  return `
  <div class="overlay" data-action="modal.close"></div>
  <aside class="drawer" role="dialog" aria-label="Task details">
    <header>
      <div><span class="muted small">${eyebrow}${project ? ` · ${esc(project.code || project.name)}` : ''}</span>
        <h2>${isNew ? (solo ? 'New task' : 'New project task') : esc(task.title)}</h2></div>
      <button class="icon-btn" data-action="modal.close" aria-label="Close">${icon('close')}</button>
    </header>

    ${!isNew ? `<div class="drawer-status">${statusPill(task)} ${dueLabel(task)}
      ${blocked ? `<p class="waiting">Waiting for ${(task.dependsOn || []).map((id) => byId.get(id)).filter((p) => p && !isFinished(p)).map((p) => `<b>${esc(p.title)}</b>`).join(', ')}</p>` : ''}
      ${hasBlocker(task) ? blockerNote(task, state.users, editable) : ''}
      ${editable ? `<div class="status-btns">
        ${!isFinished(task) && !task.blocker ? `<button class="btn btn-ghost" data-action="blocker.open" data-id="${task.id}">${icon('flag', 14)} Report a blocker</button>` : ''}
        ${task.status !== 'inprogress' && !isFinished(task) ? `<button class="btn btn-ghost" data-action="task.start" data-id="${task.id}">Start</button>` : ''}
        ${!isFinished(task) ? `<button class="btn btn-done" data-action="task.done" data-id="${task.id}">${icon('check', 16)} Mark done</button>` : `<button class="btn btn-ghost" data-action="task.reopen" data-id="${task.id}">Reopen</button>`}
        ${manager && !solo && !isFinished(task) ? `<button class="btn btn-ghost" data-action="task.skip" data-id="${task.id}">Skip</button>` : ''}
      </div>` : `<p class="muted small">Only the assignee or a supervisor can change this task.</p>`}
    </div>` : ''}

    <form class="drawer-form" data-form="task.save" data-id="${task.id}" data-ms="${task.milestoneId || ''}" data-solo="${solo ? '1' : ''}">
      <label>Task name <input name="title" value="${esc(task.title)}" required ${solo ? lockSolo : lock}></label>
      ${solo ? `
        <label>Assigned to <select name="assigneeId" ${manager || isNew ? '' : 'disabled'}>
          ${assignable.map((u) => `<option value="${u.id}" ${u.id === task.assigneeId ? 'selected' : ''}>${esc(u.name)}${u.id === me.id ? ' (me)' : ''}</option>`).join('')}
        </select></label>
        ${manager ? '' : `<p class="small muted">You can add tasks for yourself. Supervisors can assign tasks to anyone.</p>`}
        <div class="two">
          <label>Start <input name="start" type="date" value="${task.start || today()}" ${lockSolo}></label>
          <label>Due <input name="due" type="date" value="${task.due || today()}" ${lockSolo}></label>
        </div>` : `
        <div class="two">
          <label>Role <select name="role" ${lock}><option value="" ${!task.role ? 'selected' : ''}>N/A · not applicable</option>${Object.entries(ROLES).map(([k, r]) => `<option value="${k}" ${k === task.role ? 'selected' : ''}>${k} · ${esc(r.label)}</option>`).join('')}</select></label>
          <label>Target turnaround (workdays) <input name="workDays" type="number" min="0" max="60" value="${task.workDays}" ${lock}></label>
        </div>
        <label>Assigned to <select name="assigneeId" ${lock}>
          <option value="">Unassigned</option>
          ${state.users.filter((u) => u.active).sort((a, b) => (b.roleType === task.role) - (a.roleType === task.role)).map((u) => `<option value="${u.id}" ${u.id === task.assigneeId ? 'selected' : ''}>${esc(u.name)} (${esc(u.roleType)})</option>`).join('')}
        </select></label>
        ${!isNew ? `<div class="two">
          <label>Start no earlier than <input name="notBefore" type="date" value="${task.notBefore || ''}" ${full && !isFinished(task) ? '' : 'disabled'}></label>
          <label>Due date <input name="due" type="date" value="${task.due || ''}" ${full && !isFinished(task) ? '' : 'disabled'}></label>
        </div>
        ${full && !isFinished(task) ? '<p class="small muted">Changing the due date sets the task length to fit. Tasks after it move too, and the original target is kept so the timeline shows the slip.</p>' : ''}` : ''}
        <fieldset ${lock}><legend>Starts after (in this milestone)</legend>
          ${siblings.length ? siblings.map((s) => `<label class="check-row"><input type="checkbox" name="dep" value="${s.id}" ${(task.dependsOn || []).includes(s.id) ? 'checked' : ''}> ${esc(s.title)}</label>`).join('') : '<span class="muted small">No other tasks in this milestone.</span>'}
          ${(task.dependsOn || []).some((id) => !siblings.find((s) => s.id === id)) ? `<p class="muted small">Also waits for tasks in other milestones (kept as is).</p>` : ''}
        </fieldset>`}
      <fieldset class="kind-pick" ${lockSolo}><legend>Type</legend>
        <label class="kp ${kindOf(task) ? '' : 'on'}"><input type="radio" name="kind" value="" ${kindOf(task) ? '' : 'checked'}>Task</label>
        ${Object.entries(KINDS).map(([k, v]) => `<label class="kp ${kindOf(task) === k ? 'on' : ''} k-${k}" title="${esc(v.hint)}"><input type="radio" name="kind" value="${k}" ${kindOf(task) === k ? 'checked' : ''}>${esc(v.label)}</label>`).join('')}
      </fieldset>
      <label>Link to file (Google Drive, Canva, YouTube…) <input name="link" type="url" placeholder="https://drive.google.com/…" value="${esc(task.link)}" ${editable ? '' : 'disabled'}></label>
      ${driveButton(!editable)}
      ${task.driveTemplate ? `<p class="small muted">Start from template: <b>${esc(task.driveTemplate)}</b></p>` : ''}
      <label>Notes <textarea name="note" rows="3" ${editable ? '' : 'disabled'}>${esc(task.note)}</textarea></label>
      ${!isNew ? `<p class="small muted">Planned ${fmtLong(task.start)} → ${fmtLong(task.due)}${task.baseDue && task.baseDue !== task.due ? ` · original target ${fmtLong(task.baseDue)}` : ''}</p>` : ''}
      <div class="form-actions">
        ${editable ? `<button class="btn btn-primary" type="submit">${isNew ? 'Add task' : 'Done'}</button>` : ''}
        ${editable && !isNew ? '<span class="autosave muted small" id="autosave" aria-live="polite">Changes save automatically</span>' : ''}
        ${canDelete ? `<button class="btn btn-danger-ghost" type="button" data-action="task.delete" data-id="${task.id}">Move to Trash</button>` : ''}
      </div>
    </form>
    ${following.length ? `<div class="after-box"><b class="small">Finishing this notifies the owner of:</b><ul>${following.map((f) => `<li>${esc(f.title)} ${f.role ? roleChip(f.role) : ''} <span class="muted small">${esc(state.users.find((u) => u.id === f.assigneeId)?.name || 'Unassigned')}</span></li>`).join('')}</ul></div>` : ''}
  </aside>`;
}

const closeModal = async () => { await flushAutosave(); await Promise.all(ui.closers.map((f) => f())); ui.modal = null; rerender(); };

async function run(fn, id) {
  const result = await fn(id, currentUser());
  if (result?.finishedNow) {
    celebrate();
    const n = result.notifications.filter((x) => x.type === 'ready' || x.type === 'done').length;
    toast(n ? `Nice! ${n} ${n === 1 ? 'person was' : 'people were'} notified.` : 'Nice work!');
  }
  rerender();
}

Object.assign(actions, {
  'task.open': ({ id }) => { ui.modal = { type: 'task', id }; rerender(); },
  'task.new': () => { ui.modal = { type: 'newsolo' }; rerender(); },
  'modal.close': closeModal,
  'task.start': ({ id }, e) => { e.stopPropagation(); run(startTask, id); },
  'task.done': ({ id }, e) => { e.stopPropagation(); run(completeTask, id); },
  'task.reopen': ({ id }) => run(reopenTask, id),
  'task.skip': ({ id }) => run((i, me) => updateTask(i, { status: 'skip', completedDate: today() }, me), id),
  'task.add': ({ ms }) => { ui.modal = { type: 'newtask', ms }; rerender(); },
  'task.delete': async ({ id }) => {
    if (!confirm('Move this task to Trash? An admin can restore it.')) return;
    await deleteTask(id, currentUser());
    toast('Moved to Trash');
    closeModal();
  },
});

/** Write the drawer form to the task. Used by the Save button and by autosave. */
async function saveTaskForm(form) {
  const me = currentUser();
  const fd = new FormData(form);
  const state = data.getState();
  const id = form.dataset.id;
  const solo = form.dataset.solo === '1';
  const old = id ? state.tasks.find((t) => t.id === id) : null;

  if (solo) {
    const start = fd.get('start') || today();
    let due = fd.get('due') || start;
    if (due < start) due = start;
    const assigneeId = fd.get('assigneeId') || me.id;
    if (!id) {
      await addStandaloneTask({ title: fd.get('title'), assigneeId, start, due, link: fd.get('link') || '', note: fd.get('note') || '', kind: cleanKind(fd.get('kind')) }, me);
    } else {
      const kind = cleanKind(fd.get('kind'));
      await updateTask(id, {
        ...(cleanKind(old?.kind) === kind ? {} : { kind }),
        title: fd.get('title'), assigneeId, start, due, link: fd.get('link') || '', note: fd.get('note') || '',
        workDays: Math.max(workdaysBetween(start, due, state.settings.schedule), 1),
        role: state.users.find((u) => u.id === assigneeId)?.roleType || null,
      }, me);
    }
  } else {
    const siblingIds = state.tasks.filter((t) => t.milestoneId === form.dataset.ms && t.id !== id).map((t) => t.id);
    const keepOther = (old?.dependsOn || []).filter((d) => !siblingIds.includes(d));
    const patch = { link: fd.get('link') || '', note: fd.get('note') || '', kind: cleanKind(fd.get('kind')) };
    if (!old || can.manageProject(me, data.getState().projects.find((p) => p.id === old.projectId))) {
      Object.assign(patch, {
        title: fd.get('title'), role: fd.get('role'), workDays: Number(fd.get('workDays')),
        assigneeId: fd.get('assigneeId') || null, dependsOn: [...fd.getAll('dep'), ...keepOther],
      });
      if (old && !isFinished(old)) { // manager sets dates: "not before" feeds the scheduler; a new due date becomes the task length
        const sched = state.settings.schedule, nb = fd.get('notBefore') || null, dueIn = fd.get('due');
        patch.notBefore = nb;
        const startEff = nb && nb > old.start ? nextWorkday(nb, sched) : old.start;
        if (dueIn && dueIn !== old.due) patch.workDays = Math.max(workdaysBetween(startEff, dueIn, sched), 1);
      }
    }
    if (!id) await addTask(form.dataset.ms, patch, me);
    else { if (cleanKind(old?.kind) === patch.kind) delete patch.kind; await updateTask(id, patch, me); } // only write the type when it changed
  }
}

inputs['task.save'] = async (form) => {
  await flushAutosave();
  if (form.dataset.id) { await saveTaskForm(form); toast('Saved'); } else { await saveTaskForm(form); toast('Task added'); }
  ui.modal = null; rerender();
};

// ---- autosave for tasks that already exist (live projects): saves a moment after you stop, never redraws under you ----
let autosaveTimer = null, autosaveForm = null;
const setStatus = (text) => { const el = document.getElementById('autosave'); if (el) el.textContent = text; };
async function runAutosave() {
  const form = autosaveForm;
  autosaveTimer = null; autosaveForm = null;
  if (!form || !form.isConnected || !form.checkValidity()) return;
  setStatus('Saving…');
  ui.quiet = true;
  try { await saveTaskForm(form); setStatus('Saved ✓'); } catch { setStatus('Could not save. Try again.'); } finally { ui.quiet = false; }
}
async function flushAutosave() {
  if (!autosaveTimer) return;
  clearTimeout(autosaveTimer);
  await runAutosave();
}
const queueAutosave = (e) => {
  const form = e.target.closest?.('form[data-form="task.save"]');
  if (!form || !form.dataset.id || e.target.disabled) return;
  autosaveForm = form;
  setStatus('Editing…');
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(runAutosave, e.type === 'input' ? 900 : 250);
};
document.addEventListener('input', queueAutosave);
document.addEventListener('change', queueAutosave);
