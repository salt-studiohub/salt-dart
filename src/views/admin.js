import { actions, changes, esc, inputs, rerender, timeAgo, toast } from '../ui.js';
import { icon } from '../components/icons.js';
import { data } from '../data/index.js';
import { currentUser } from '../session.js';
import { restoreMilestone, createSnapshot, deleteSnapshot, listSnapshots, recordBackup, restoreSnapshot, saveHealthRules, saveRoles, saveSchedule, snapshotJson } from '../services.js';
import { healthRules } from '../domain/progress.js';
import { isLive } from '../domain/tasks.js';
import { fmtLong } from '../domain/dates.js';

const KIND_LABEL = { groups: 'group chat', tasks: 'task', milestones: 'milestone', projects: 'project', taskTemplates: 'task template', workflows: 'milestone template', moduleTemplates: 'module template', projectTemplates: 'project template' };
const DAYS = [['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['0', 'Sun']];

export function adminView({ state }) {
  const trash = [
    ...state.tasks.filter((t) => t.deleted && !t.deletedWith).map((x) => ({ kind: 'tasks', x, label: x.title, extra: state.projects.find((c) => c.id === x.projectId)?.code })),
    ...state.milestones.filter((t) => t.deleted).map((x) => ({ kind: 'milestones', x, label: x.title })),
    ...(state.groups || []).filter((t) => t.deleted).map((x) => ({ kind: 'groups', x, label: x.name, extra: `${x.memberIds.length} people` })),
    ...state.projects.filter((t) => t.deleted).map((x) => ({ kind: 'projects', x, label: x.name })),
    ...state.allWorkflows.filter((t) => t.deleted).map((x) => ({ kind: 'workflows', x, label: x.name })),
    ...state.allTaskTemplates.filter((t) => t.deleted).map((x) => ({ kind: 'taskTemplates', x, label: x.name })),
    ...state.allModuleTemplates.filter((t) => t.deleted).map((x) => ({ kind: 'moduleTemplates', x, label: x.name })),
    ...state.allProjectTemplates.filter((t) => t.deleted).map((x) => ({ kind: 'projectTemplates', x, label: x.name })),
  ];
  const sch = state.settings.schedule;
  const log = [...state.activity].sort((a, b) => b.at - a.at).slice(0, 12);
  const meta = state.meta || {};
  return `
  <section class="page">
    <header class="page-head"><div><h1>Admin</h1><p class="lead">Working calendar, backups, trash and activity.</p></div></header>

    <div class="two-col">
      <div class="card">
        <h3>Working calendar</h3>
        <p class="muted small">Due dates skip non-working days. Changing this reschedules future tasks the next time a task changes.</p>
        <div class="days">${DAYS.map(([n, l]) => `<label class="check-row"><input type="checkbox" data-change="sched.day" value="${n}" ${sch.workweek.includes(Number(n)) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
        <h4>Holidays &amp; breaks</h4>
        <ul class="plain">${sch.holidays.slice().sort().map((h) => `<li>${fmtLong(h)} <button class="icon-btn" data-action="sched.rm" data-d="${h}" aria-label="Remove">${icon('close', 14)}</button></li>`).join('') || '<li class="muted">None</li>'}</ul>
        <form class="inline-form" data-form="sched.add"><input type="date" name="d" required><button class="btn btn-ghost" type="submit">Add day off</button></form>
      </div>

      <div class="card">
        <h3>Project health</h3>
        <p class="muted small">Decide when a project shows as <b>At risk</b> or <b>Behind</b>. “Slip” is how many days the forecast finish sits after the original plan. Leave a task count at 0 to ignore overdue tasks for that status.</p>
        ${(() => { const r = healthRules(state.settings); const num = (k, v, min = 0) => `<input class="num" type="number" min="${min}" max="365" step="1" value="${v}" data-change="health.set" data-k="${k}" aria-label="${k}">`; return `
        <div class="hrule h-at-risk-row"><span class="health h-at-risk">At risk</span>
          <span>when slip is more than ${num('atRiskDays', r.atRiskDays)} days, or ${num('atRiskOverdue', r.atRiskOverdue)} or more tasks are overdue</span></div>
        <div class="hrule"><span class="health h-behind">Behind</span>
          <span>when slip is more than ${num('behindDays', r.behindDays)} days, or ${num('behindOverdue', r.behindOverdue)} or more tasks are overdue</span></div>
        <p class="muted small hsum">Today: ${r.atRiskDays === 0 && r.atRiskOverdue === 1 && r.behindDays === 5 && r.behindOverdue === 0 ? 'the standard rules.' : 'custom rules.'} Changes apply to every project right away.</p>
        <div class="form-actions"><button class="btn btn-ghost" data-action="health.reset">Reset to standard</button></div>`; })()}
      </div>

      <div class="card">
        <h3>Backups</h3>
        <p class="${meta.lastBackupOk ? 'good-text' : 'warn-text'}">${meta.lastBackupOk ? icon('dot', 10) + ' Last nightly backup succeeded' : icon('dot', 10) + ' Last backup FAILED'} · ${meta.lastBackupAt ? timeAgo(meta.lastBackupAt) : 'never'}</p>
        <p class="muted small">In production a scheduled GitHub Action exports everything to a private repository every night, and emails admins if it fails. Git keeps every version. Here, a snapshot is taken automatically once a day and you can take one any time. The newest 10 are kept in this browser.</p>
        <div class="form-actions">
          <button class="btn btn-primary" data-action="backup.now">${icon('check', 16)} Back up now</button>
          <button class="btn btn-ghost" data-action="backup.download">${icon('download', 16)} Download a file</button>
          <label class="btn btn-ghost file-btn">${icon('upload', 16)} Restore from file<input type="file" accept="application/json" data-change="backup.restore" hidden></label>
        </div>
        <p class="muted small">Restoring replaces current data. A snapshot of the current data is taken first, so a restore can be undone.</p>
        ${(() => { const snaps = listSnapshots(); return snaps.length ? `<ul class="snaps">${snaps.map((s) => `<li><div><b>${esc(new Date(s.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</b><span class="muted small"> · ${esc(s.label)} · ${Math.max(1, Math.round(s.size / 1024))} KB</span></div>
          <div class="snap-tools"><button class="btn btn-ghost small-btn" data-action="snap.download" data-id="${s.id}" aria-label="Download this backup">${icon('download', 14)}</button>
          <button class="btn btn-ghost small-btn" data-action="snap.restore" data-id="${s.id}">Restore</button>
          <button class="icon-btn" data-action="snap.rm" data-id="${s.id}" aria-label="Delete this backup">${icon('close', 14)}</button></div></li>`).join('')}</ul>` : '<p class="muted small">No saved backups yet.</p>'; })()}
        <hr><button class="btn btn-danger-ghost small-btn" data-action="demo.reset">Reset demo data</button>
      </div>
    </div>

    <div class="card">
      <h3>Roles</h3>
      <p class="muted small">What people do on a task. Add roles for any kind of project (Facilitator, Logistics, Designer…). Templates and people use these.</p>
      <ul class="plain roles-list">${Object.entries(state.settings.roles).map(([code, r]) => `<li><span class="chip" style="--c:${esc(r.color)}">${esc(code)}</span> ${esc(r.label)}
        ${roleInUse(state, code) ? `<span class="muted small mono">in use</span>` : `<button class="icon-btn" data-action="role.rm" data-code="${esc(code)}" aria-label="Remove role">${icon('close', 14)}</button>`}</li>`).join('')}</ul>
      <form class="inline-form" data-form="role.add">
        <input name="code" placeholder="Code (e.g. FAC)" maxlength="5" required pattern="[A-Za-z0-9]{2,5}" aria-label="Role code">
        <input name="label" placeholder="Name (e.g. Facilitator)" required aria-label="Role name">
        <input name="color" type="color" value="#2a43c2" aria-label="Role colour" class="color-in">
        <button class="btn btn-ghost" type="submit">Add role</button>
      </form>
    </div>

    <div class="card">
      <h3>Trash <span class="count">${trash.length}</span></h3>
      <p class="muted small">Deleting never erases anything. Items wait here until an admin restores or permanently removes them.</p>
      ${trash.length ? `<table class="table compact"><thead><tr><th>Item</th><th>Type</th><th>Deleted</th><th></th></tr></thead><tbody>
        ${trash.map((t) => `<tr><td>${esc(t.label)} ${t.extra ? `<span class="muted small">· ${esc(t.extra)}</span>` : ''}</td><td>${KIND_LABEL[t.kind]}</td>
          <td class="small">${timeAgo(t.x.deleted.at)} by ${esc(state.users.find((u) => u.id === t.x.deleted.by)?.name || '?')}</td>
          <td><button class="btn btn-ghost small-btn" data-action="trash.restore" data-kind="${t.kind}" data-id="${t.x.id}">Restore</button>
          <button class="btn btn-danger-ghost small-btn" data-action="trash.purge" data-kind="${t.kind}" data-id="${t.x.id}">Delete forever</button></td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">Trash is empty.</div>'}
    </div>

    <div class="card">
      <h3>Recent activity</h3>
      <ul class="plain">${log.map((a) => `<li>${esc(a.text)} <span class="muted small">· ${timeAgo(a.at)}</span></li>`).join('') || '<li class="muted">Nothing yet. Complete a task to see it here.</li>'}</ul>
    </div>
  </section>`;
}

Object.assign(actions, {
  'health.reset': async () => { await saveHealthRules({}); toast('Standard rules restored'); },
  'sched.rm': async ({ d }) => {
    const s = data.getState().settings.schedule;
    await saveSchedule({ ...s, holidays: s.holidays.filter((h) => h !== d) });
  },
  'backup.now': async () => { try { await createSnapshot('Manual'); toast('Backup saved'); } catch (e) { toast(e.message); } },
  'snap.download': ({ id }) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([snapshotJson(id)], { type: 'application/json' }));
    a.download = `dart-backup-${new Date(listSnapshots().find((s) => s.id === id)?.at || Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    a.click();
  },
  'snap.restore': async ({ id }) => {
    if (!confirm('Restore this backup? Current data is replaced (a snapshot of it is saved first).')) return;
    try { await restoreSnapshot(id); toast('Backup restored'); } catch (e) { toast(e.message); }
  },
  'snap.rm': ({ id }) => { if (confirm('Delete this backup?')) { deleteSnapshot(id); rerender(); } },
  'backup.download': async () => {
    const blob = new Blob([JSON.stringify(data.exportAll(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dart-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    await recordBackup();
    toast('Backup downloaded');
  },
  'trash.restore': async ({ kind, id }) => { if (kind === 'milestones') await restoreMilestone(id); else await data.restore(kind, id); toast('Restored'); },
  'trash.purge': async ({ kind, id }) => {
    if (confirm('Delete forever? This cannot be undone (except from a backup).')) {
      if (kind === 'milestones') for (const t of data.getState().tasks.filter((x) => x.deletedWith === id)) await data.purge('tasks', t.id);
      await data.purge(kind, id); toast('Deleted permanently');
    }
  },
  'demo.reset': async () => { if (confirm('Reset all prototype data to the demo set?')) { await data.reset(); toast('Demo data reset'); } },
});

Object.assign(changes, {
  'health.set': async (el) => {
    const r = { ...healthRules(data.getState().settings) };
    const v = Math.max(0, Math.min(365, Math.round(Number(el.value))));
    if (Number.isNaN(v)) return rerender();
    r[el.dataset.k] = v;
    if (r.atRiskDays > r.behindDays) { // At risk must start before Behind
      if (el.dataset.k === 'atRiskDays') r.behindDays = r.atRiskDays; else r.atRiskDays = r.behindDays;
      toast('Behind starts no earlier than At risk, so I matched them.');
    }
    await saveHealthRules(r);
  },
  'sched.day': async (el) => {
    const s = data.getState().settings.schedule;
    const set = new Set(s.workweek);
    el.checked ? set.add(Number(el.value)) : set.delete(Number(el.value));
    if (!set.size) { toast('Pick at least one working day.'); return rerender(); }
    await saveSchedule({ ...s, workweek: [...set].sort() });
  },
  'backup.restore': async (el) => {
    const file = el.files[0];
    if (!file) return;
    try {
      await data.importAll(JSON.parse(await file.text()));
      toast('Backup restored');
    } catch (e) { toast(e.message); }
  },
});

inputs['sched.add'] = async (form) => {
  const s = data.getState().settings.schedule;
  const d = form.d.value;
  if (!s.holidays.includes(d)) await saveSchedule({ ...s, holidays: [...s.holidays, d] });
  toast('Day off added');
};

export { currentUser };

const roleInUse = (state, code) =>
  state.users.some((u) => u.roleType === code) ||
  state.workflows.some((w) => w.tasks.some((t) => t.role === code)) ||
  state.tasks.some((t) => isLive(t) && t.role === code);

Object.assign(actions, {
  'role.rm': async ({ code }) => {
    const roles = { ...data.getState().settings.roles };
    delete roles[code];
    await saveRoles(roles);
    toast('Role removed');
  },
});
inputs['role.add'] = async (form) => {
  const code = form.code.value.trim().toUpperCase();
  const roles = { ...data.getState().settings.roles };
  if (roles[code]) return toast('That code already exists.');
  roles[code] = { label: form.label.value.trim(), color: form.color.value };
  await saveRoles(roles);
  toast(`${code} added`);
};
