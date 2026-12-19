import { actions, esc, inputs, rerender, toast, ui } from '../ui.js';
import { icon } from './icons.js';
import { currentUser } from '../session.js';
import { reportBlocker, resolveBlocker, snoozeTask } from '../services.js';
import { blockerAgeDays } from '../domain/blockers.js';

/** The open blocker on a task: why, who it waits on, how long, and a Resolved button for people who may clear it. */
export function blockerNote(task, users, canResolve) {
  const b = task.blocker;
  if (!b) return '';
  const by = users.find((u) => u.id === b.byId), on = users.find((u) => u.id === b.waitingOnId);
  const age = blockerAgeDays(b);
  return `<div class="blocker-note" role="note">
    <span class="bn-ic">${icon('flag', 15)}</span>
    <div class="bn-main"><b>Blocked${age ? ` · ${age}d` : ''}</b><span>${esc(b.reason)}</span>
      <small>${by ? `Reported by ${esc(by.name)}` : ''}${on ? ` · waiting on ${esc(on.name)}` : ''}</small></div>
    ${canResolve ? `<button type="button" class="btn btn-ghost small-btn" data-action="blocker.resolve" data-id="${task.id}">Resolved</button>` : ''}
  </div>`;
}

/** Asked on My Work once a deadline has lapsed. */
export const overduePrompt = (task) => `<div class="tc-ask"><span>Overdue. What is in the way?</span>
  <button type="button" class="btn btn-ghost small-btn" data-action="blocker.snooze" data-id="${task.id}">Still working</button>
  <button type="button" class="btn btn-ghost small-btn" data-action="blocker.open" data-id="${task.id}">${icon('flag', 14)} I am blocked</button></div>`;

export function blockerDialog(state, me) {
  const m = ui.modal;
  if (m?.type !== 'blocker') return '';
  const task = state.tasks.find((t) => t.id === m.id);
  if (!task) return '';
  const people = state.users.filter((u) => u.active && u.id !== me.id);
  return `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog" role="dialog" aria-label="Report a blocker">
    <h2>What is in the way?</h2>
    <p class="muted small">${esc(task.title)}. Your project managers are told straight away.</p>
    <form data-form="blocker.save" data-id="${task.id}">
      <label>The problem <textarea name="reason" rows="3" maxlength="500" required placeholder="Waiting for the script approval, no access to the Canvas course…"></textarea></label>
      <label>Waiting on someone? <select name="waitingOnId"><option value="">Nobody in particular</option>${people.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></label>
      <div class="form-actions"><button class="btn btn-primary" type="submit">Report blocker</button><button type="button" class="btn btn-ghost" data-action="modal.close">Cancel</button></div>
    </form>
  </div>`;
}

Object.assign(actions, {
  'blocker.open': ({ id }, e) => { e?.stopPropagation(); ui.modal = { type: 'blocker', id }; rerender(); },
  'blocker.snooze': async ({ id }, e) => { e?.stopPropagation(); await snoozeTask(id, currentUser()); toast('OK. I will ask again in two days.'); rerender(); },
  'blocker.resolve': async ({ id }, e) => { e?.stopPropagation(); const r = await resolveBlocker(id, currentUser()); toast(r.ok ? 'Marked as resolved' : 'Nothing to resolve'); rerender(); },
});

inputs['blocker.save'] = async (form) => {
  const fd = new FormData(form);
  const r = await reportBlocker(form.dataset.id, { reason: fd.get('reason'), waitingOnId: fd.get('waitingOnId') }, currentUser());
  if (!r.ok) return toast(r.reason);
  ui.modal = null;
  toast(r.notified ? `Reported. ${r.notified} ${r.notified === 1 ? 'person was' : 'people were'} notified.` : 'Reported.');
  rerender();
};
