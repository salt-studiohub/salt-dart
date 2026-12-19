import { PROJECT_TYPES, typeOfKind } from '../domain/projectTypes.js';
// The template maker: one outline you edit in place.
//
//   Project template  ->  modules  ->  milestones  ->  tasks
//
// Every level is a reusable "box" shared by reference. Edit "Video" once and every template that uses it
// changes for NEW projects; running projects keep their own copy (see domain/instantiate.js).
//
// Editing model: the page holds a draft (ui.draft) with the root box plus every box reachable from it.
// Typing updates the draft directly (no redraw). Structural clicks (add, move, delete, repeat) change the
// draft and redraw. Save writes only the boxes that changed, in one batch.

import { actions, changes, esc, inputs, rerender, toast, ui } from '../ui.js';
import { icon } from '../components/icons.js';
import { data } from '../data/index.js';
import { saveTaskTemplate, saveTemplateTree } from '../services.js';
import { instantiateProject, newId } from '../domain/instantiate.js';
import { fmtShort, nextWorkday, today } from '../domain/dates.js';
import { ROLES, usedBy } from '../domain/templates.js';
import { canEditTemplate, canShare, isPrivate, visibilityOf, visibleState } from '../domain/access.js';
import { currentUser } from '../session.js';
import { duplicateTemplate, setVisibility } from '../services.js';

const ed = (box) => canEditTemplate(box, currentUser());
/** Disable every control in a piece of markup (for boxes this person may look at but not change). */
const lock = (html, on) => (on ? html.replace(/<(input|select|button|textarea)\b/g, '<$1 disabled') : html);
const visible = () => visibleState(data.getState(), currentUser());
const clone = (o) => JSON.parse(JSON.stringify(o));
const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const firstRole = () => Object.keys(ROLES)[0];
const newTask = (role) => ({ key: 'k1', title: '', role: role ?? firstRole(), workDays: 1, dependsOn: [], driveTemplate: '' });

// ---------- ordering rules, shared by tasks (dependsOn) and items (after) ----------
// Each row is "after previous" (seq), "with previous" (par), or "custom" (kept as is, never invented).
const L = {
  task: { id: (x) => x.key, deps: (x) => x.dependsOn || [], set: (x, d) => { x.dependsOn = d; } },
  item: { id: (x) => x.id, deps: (x) => x.after || [], set: (x, d) => { x.after = d; } },
};
const modeOf = (list, i, a) => {
  if (i === 0) return 'first';
  const d = a.deps(list[i]), prev = list[i - 1];
  if (same(d, [a.id(prev)])) return 'seq';
  if (same(d, a.deps(prev))) return 'par';
  return 'custom';
};
const modesOf = (list, a) => list.map((_, i) => modeOf(list, i, a));
/** Re-apply modes after the list changed (add, move, delete). Custom rows keep only deps that are still above them. */
function reapply(list, modes, a) {
  list.forEach((x, i) => {
    if (i === 0) return a.set(x, []);
    const m = modes[i];
    if (m === 'seq') a.set(x, [a.id(list[i - 1])]);
    else if (m === 'par') a.set(x, [...a.deps(list[i - 1])]);
    else { const above = new Set(list.slice(0, i).map(a.id)); a.set(x, a.deps(x).filter((k) => above.has(k))); }
  });
}
/** Run a change to the list, keeping each row's mode (by identity) afterwards. */
function withModes(list, a, fn) {
  const before = new Map(list.map((x, i) => [a.id(x), modeOf(list, i, a)]));
  fn();
  reapply(list, list.map((x) => before.get(a.id(x)) ?? 'seq'), a);
}
/** Drag and drop: take the row at `from` and put it at `to` (index after removal). */
const reorder = (list, from, to, a) => { if (from === to) return; withModes(list, a, () => { const [x] = list.splice(from, 1); list.splice(to, 0, x); }); };
const grip = (label) => `<button type="button" class="grip" aria-label="Drag to reorder ${label}" title="Drag to reorder">${icon('grip', 16)}</button>`;
const move = (list, i, d, a) => { const j = i + d; if (j < 0 || j >= list.length) return; withModes(list, a, () => { [list[i], list[j]] = [list[j], list[i]]; }); };
const remove = (list, i, a) => {
  const gone = list[i];
  withModes(list, a, () => { list.splice(i, 1); });
  list.forEach((x) => a.set(x, a.deps(x).filter((k) => k !== a.id(gone))));
};
const setMode = (list, i, mode, a) => { if (i === 0 || mode === 'custom') return; const modes = modesOf(list, a); modes[i] = mode; reapply(list, modes, a); };
const nextId = (list, key, prefix) => `${prefix}${Math.max(0, ...list.map((x) => Number(String(x[key]).replace(/\D/g, '')) || 0)) + 1}`;

// ---------- draft ----------
function load(root, id, state) {
  const d = { key: `${root}:${id}`, root, id, task: null, project: null, modules: {}, workflows: {}, closed: {}, more: {}, dirty: false };
  const takeWf = (wid) => { const w = state.workflows.find((x) => x.id === wid); if (w) d.workflows[wid] = clone(w); };
  const takeMod = (mid) => { const m = state.moduleTemplates.find((x) => x.id === mid); if (m) { d.modules[mid] = clone(m); m.items.forEach((i) => takeWf(i.workflow)); } };
  if (root === 'template') { d.project = clone(state.projectTemplates.find((p) => p.id === id) || null); d.project?.items.forEach((i) => takeMod(i.module)); }
  else if (root === 'module') takeMod(id);
  else if (root === 'task') d.task = clone(state.taskTemplates.find((t) => t.id === id) || null);
  else takeWf(id);
  d.orig = clone({ task: d.task, project: d.project, modules: d.modules, workflows: d.workflows });
  return d;
}
const D = () => ui.draft;
if (ui.tplAdv === undefined) ui.tplAdv = localStorage.getItem('dart.tplAdv') === '1';
const touch = () => { if (D()) { D().dirty = true; document.querySelector('.savebar')?.classList.add('dirty'); const s = document.querySelector('.savebar span'); if (s) s.textContent = 'Unsaved changes'; document.querySelector('.chip-unsaved')?.removeAttribute('hidden'); } };

/** Other saved templates that use this box (not counting the one being edited). */
const sharedCount = (d, kind, id, state) =>
  kind === 'module'
    ? usedBy.module(id, state.projectTemplates).filter((p) => !(d.root === 'template' && p.id === d.id)).length
    : usedBy.workflow(id, state.moduleTemplates).filter((m) => !(d.root === 'module' && m.id === d.id)).length;
const sharedChip = (n, what) => (n > 0 ? `<span class="shared" title="Edits here also change ${n} other ${what}${n > 1 ? 's' : ''}">${icon('copy', 12)} shared with ${n}</span>` : '');

// ---------- rendering ----------
const roleOptions = (cur) => `<option value="" ${!cur ? 'selected' : ''}>N/A</option>` + Object.keys(ROLES).map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${k}</option>`).join('');
const modeSel = (list, i, a, attrs) => {
  if (i === 0) return '<span class="mode muted small">first</span>';
  const m = modeOf(list, i, a);
  return `<select class="mode" data-change="tpl.mode" ${attrs} aria-label="When does this start">
    <option value="seq" ${m === 'seq' ? 'selected' : ''}>after previous</option><option value="par" ${m === 'par' ? 'selected' : ''}>with previous</option>
    ${m === 'custom' ? `<option value="custom" selected>waits for ${a.deps(list[i]).length || 'nothing'}</option>` : ''}</select>`;
};
const repeatCtl = (rep, attrs) => (rep
  ? `<span class="rep" title="${esc(rep.label)}"><button type="button" data-action="tpl.rep" data-d="-1" ${attrs} aria-label="Fewer">−</button><span>× ${rep.default}</span><button type="button" data-action="tpl.rep" data-d="1" ${attrs} aria-label="More">+</button></span>`
  : `<button type="button" class="linkish" data-action="tpl.rep.on" ${attrs}>repeat</button>`);
/** One "⋯" menu per row: move, remove, and the rarely used extras (passed in as menu buttons). */
const tools = (kind, i, n, attrs, extra = '') => `<span class="etools"><details class="addmenu rowmenu"><summary class="icon-btn" aria-label="More actions" title="More actions">${icon('more', 15)}</summary>
  <div class="menu">${extra}
  <button type="button" data-action="tpl.up" data-k="${kind}" data-i="${i}" ${attrs} ${i === 0 ? 'disabled' : ''}>${icon('up', 14)} Move up</button>
  <button type="button" data-action="tpl.down" data-k="${kind}" data-i="${i}" ${attrs} ${i === n - 1 ? 'disabled' : ''}>${icon('down', 14)} Move down</button>
  <button type="button" class="danger" data-action="tpl.rm" data-k="${kind}" data-i="${i}" ${attrs}>${icon('trash', 14)} Remove</button></div></details></span>`;
const menuItems = (it, list, i, a, attrs, what) => `
  ${it.repeat ? '' : `<button type="button" data-action="tpl.rep.on" ${attrs}>${icon('plus', 14)} Repeat this ${what}…</button>`}
  ${i === 0 ? '' : `<button type="button" class="adv" data-action="tpl.modeset" data-mode="seq" ${attrs}>Start after previous</button><button type="button" class="adv" data-action="tpl.modeset" data-mode="par" ${attrs}>Start with previous</button>`}
  <button type="button" class="adv" data-action="tpl.copy" ${attrs}>${icon('copy', 14)} Make my own copy</button>`;
const orderTag = (list, i, a) => { const m = modeOf(list, i, a); return m === 'par' ? '<span class="tag adv">with previous</span>' : m === 'custom' ? `<span class="tag adv">waits for ${a.deps(list[i]).length || 'nothing'}</span>` : ''; };
const repeatOnly = (rep, attrs) => (rep ? repeatCtl(rep, attrs) : '');
const totalMilestones = (d) => Object.values(d.modules).reduce((n, m) => n + m.items.length, 0);
const msClosed = (d, fid) => d.closed[fid] ?? d.defMs ?? totalMilestones(d) > 1;
const modClosed = (d, fid) => d.closed[fid] ?? d.defMod ?? false;

/** The pen: everything about one task, including exactly which earlier tasks it waits for. */
function taskPanel(w, t, i, attrs, others) {
  const above = w.tasks.slice(0, i);
  return `<div class="tpanel">
    <label>Task name <input class="in" data-e="title" data-k="t" ${attrs} value="${esc(t.title)}"></label>
    <div class="tp-two"><label>Role <select class="in" data-e="role" data-k="t" ${attrs}>${roleOptions(t.role)}</select></label>
      <label>Workdays <input class="in" type="number" min="0" max="60" data-e="workDays" data-k="t" ${attrs} value="${t.workDays}"></label></div>
    <label>Google Drive template <input class="in" data-e="driveTemplate" data-k="t" ${attrs} value="${esc(t.driveTemplate || '')}" placeholder="Link to start from (optional)"></label>
    <fieldset class="waits"><legend>Starts after</legend>
      ${above.length ? above.map((x) => `<label class="chk"><input type="checkbox" data-change="tpl.dep" ${attrs} data-dep="${esc(x.key)}" ${(t.dependsOn || []).includes(x.key) ? 'checked' : ''}> ${esc(x.title || 'Untitled task')}</label>`).join('') : '<span class="muted small">First task: nothing to wait for.</span>'}
      ${above.length && !(t.dependsOn || []).length ? '<span class="muted small">Nothing checked: starts on the milestone start date.</span>' : ''}
    </fieldset>
    ${others ? `<p class="muted small">This task is shared with ${others} other milestone${others > 1 ? 's' : ''}. Name, role, days and link change in all of them; what it waits for is per milestone.</p>` : ''}
  </div>`;
}

const tasksHead = '<div class="tasks-head" aria-hidden="true"><span></span><span>Task</span><span>Role</span><span class="tshare"></span><span>Days</span><span class="mode">Starts</span><span class="pen"></span><span></span></div>';

function taskRows(d, w) {
  const st = data.getState();
  return w.tasks.map((t, i) => {
    const others = t.ref ? st.workflows.filter((x) => x.id !== w.id && x.tasks.some((y) => y.ref === t.ref)).length : 0;
    const attrs = `data-w="${esc(w.id)}" data-i="${i}"`;
    const open = d.more[`${w.id}:${t.key}`];
    const m = modeOf(w.tasks, i, L.task);
    return `
    <div class="trow-e ${m === 'par' ? 'is-par' : ''}" data-dl="t:${esc(w.id)}" data-k="t" data-w="${esc(w.id)}" data-di="${i}">
      <span class="tmark">${grip('task')}</span>
      <input class="in grow" data-e="title" data-k="t" ${attrs} value="${esc(t.title)}" placeholder="Task name" aria-label="Task name">
      <span class="tmeta">
      <select class="rolesel" title="Role (N/A when roles don't apply)" style="--c:${ROLES[t.role]?.color || '#8a96a3'}" data-e="role" data-k="t" ${attrs} aria-label="Role">${roleOptions(t.role)}</select>
      <span class="tshare">${others ? `<span class="shared" title="This task template is also used in ${others} other milestone${others > 1 ? 's' : ''}. Edits change them all.">${icon('copy', 12)} ${others}</span><button type="button" class="linkish" data-action="tpl.copy" data-k="t" ${attrs} title="Give this milestone its own copy of this task">copy</button>` : ''}</span>
      <span class="days"><input class="in" type="number" min="0" max="60" data-e="workDays" data-k="t" ${attrs} value="${t.workDays}" aria-label="Workdays"><small>d</small></span>
      ${modeSel(w.tasks, i, L.task, `data-k="t" ${attrs}`)}
      <button type="button" class="icon-btn pen ${open ? 'on' : ''}" data-action="tpl.more" data-key="${esc(w.id)}:${esc(t.key)}" aria-label="Edit task details" title="Edit task details" aria-expanded="${!!open}">${icon('pencil', 14)}</button>
      </span>
      ${tools('t', i, w.tasks.length, `data-w="${esc(w.id)}"`)}
      ${open ? taskPanel(w, t, i, attrs, others) : ''}
    </div>`;
  }).join('');
}

function milestoneBox(d, state, mod, i) {
  const it = mod.items[i];
  const w = d.workflows[it.workflow];
  if (!w) return '';
  const attrs = `data-m="${esc(mod.id)}" data-i="${i}"`;
  const fid = `w:${w.id}:${mod.id}:${i}`;
  const closed = msClosed(d, fid);
  const days = w.tasks.reduce((a, t) => a + t.workDays, 0);
  const ownRo = d.ro || !ed(w);          // the milestone's own content
  const ctlRo = d.ro || !ed(mod);        // how the module uses it (repeat, order, remove, copy)
  return `
  <div class="box mil ${ownRo ? 'is-ro' : ''}" data-dl="mi:${esc(mod.id)}" data-k="mi" data-m="${esc(mod.id)}" data-di="${i}">
    <div class="hd">
      ${lock(grip('milestone'), ctlRo)}
      <button type="button" class="fold-b" data-action="tpl.fold" data-f="${esc(fid)}" aria-label="${closed ? 'Expand' : 'Collapse'}">${closed ? '▸' : '▾'}</button>
      <input class="in nm" ${ownRo ? 'disabled' : ''} data-e="name" data-k="w" data-w="${esc(w.id)}" value="${esc(w.name)}" aria-label="Milestone template name">
      <span class="tag">milestone</span>${ownRo ? `<span class="tag ro-tag">${icon('lock', 11)} view only</span>` : ''}${sharedChip(sharedCount(d, 'workflow', w.id, state), 'template')}
      ${lock(`${repeatOnly(it.repeat, `data-k="mi" ${attrs}`)}${orderTag(mod.items, i, L.item)}`, ctlRo)}
      ${ctlRo ? '' : tools('mi', i, mod.items.length, `data-m="${esc(mod.id)}"`, menuItems(it, mod.items, i, L.item, `data-k="mi" ${attrs}`, 'milestone'))}
    </div>
    <div class="sub">${lock(`<input class="in" data-e="title" data-k="mi" ${attrs} value="${esc(it.title)}" aria-label="Name in the project" placeholder="Name in the project, e.g. Module {m} · Video {n}">`, ctlRo)}
      <span class="muted small">name in the project · {n} = repeat, {m} = module number</span></div>
    ${closed ? `<div class="muted small pad">${w.tasks.length} tasks · ${days} workdays${it.repeat ? ` · × ${it.repeat.default}` : ''}</div>` : `
    <div class="tasks">${tasksHead}${lock(taskRows(d, w), ownRo)}</div>
    ${ownRo ? '' : taskMenu(w.id)}`}
  </div>`;
}

/** "+ task": a new task, or reuse one from the task library. */
function taskMenu(wid) {
  const lib = visible().taskTemplates;
  return `<details class="addmenu"><summary class="add">${icon('plus', 13)} task</summary>
    <div class="menu tall">
      <button type="button" class="mi-new" data-action="tpl.addtask" data-w="${esc(wid)}" data-ref="">New task</button>
      ${lib.length ? `<div class="muted small mh">Or reuse a task template</div>${lib.map((x) => `<button type="button" data-action="tpl.addtask" data-w="${esc(wid)}" data-ref="${esc(x.id)}">${esc(x.name || 'Untitled')} <span class="muted small">${esc(x.role || 'N/A')} · ${x.workDays}d</span></button>`).join('')}` : ''}
    </div></details>`;
}

function addMenu(kind, state, attrs) {
  const vs = visible();
  const list = kind === 'module' ? vs.moduleTemplates : vs.workflows;
  return `<details class="addmenu"><summary class="add">${icon('plus', 13)} ${kind}</summary>
    <div class="menu">
      <button type="button" class="mi-new" data-action="tpl.addbox" data-kind="${kind}" ${attrs} data-ref="">New ${kind}</button>
      ${list.length ? `<div class="muted small mh">Or reuse an existing ${kind}</div>${list.map((x) => `<button type="button" data-action="tpl.addbox" data-kind="${kind}" ${attrs} data-ref="${esc(x.id)}">${esc(x.name)}</button>`).join('')}` : ''}
    </div></details>`;
}

function moduleBox(d, state, mod, projItem, pi) {
  const attrs = `data-k="pi" data-i="${pi}"`;
  const fid = `m:${mod.id}:${pi}`;
  const closed = modClosed(d, fid);
  const ownRo = d.ro || !ed(mod);
  const body = closed ? `<div class="muted small pad">${mod.items.length} milestone${mod.items.length === 1 ? '' : 's'} · ${mod.items.reduce((n, mi) => n + (d.workflows[mi.workflow]?.tasks.length || 0), 0)} tasks</div>`
    : `${mod.items.map((_, i) => milestoneBox(d, state, mod, i)).join('')}${ownRo ? '' : addMenu('milestone', state, `data-m="${esc(mod.id)}"`)}`;
  return `
  <div class="box mod ${ownRo ? 'is-ro' : ''}" ${projItem ? `data-dl="pi" data-k="pi" data-di="${pi}"` : ''}>
    <div class="hd">
      ${projItem ? lock(grip('module'), d.ro) : ''}
      <button type="button" class="fold-b" data-action="tpl.fold" data-f="${esc(fid)}" aria-label="${closed ? 'Expand' : 'Collapse'}">${closed ? '▸' : '▾'}</button>
      <input class="in nm" ${ownRo ? 'disabled' : ''} data-e="name" data-k="m" data-m="${esc(mod.id)}" value="${esc(mod.name)}" aria-label="Module template name">
      <span class="tag">module</span>${ownRo ? `<span class="tag ro-tag">${icon('lock', 11)} view only</span>` : ''}${sharedChip(sharedCount(d, 'module', mod.id, state), 'template')}
      ${projItem ? lock(`${repeatOnly(projItem.repeat, attrs)}${orderTag(d.project.items, pi, L.item)}`, d.ro) : ''}
      ${projItem && !d.ro ? tools('pi', pi, d.project.items.length, '', menuItems(projItem, d.project.items, pi, L.item, attrs, 'module')) : ''}
    </div>
    ${projItem ? `<div class="sub">${lock(`<input class="in" data-e="title" ${attrs} value="${esc(projItem.title)}" aria-label="Name in the project" placeholder="Name in the project, e.g. Module {n}">`, d.ro)}
      <span class="muted small">name in the project · {n} = which repeat</span></div>` : ''}
    ${body}
  </div>`;
}

/** A read-only look at the project this template would make today, with the default counts. */
function previewPanel(d) {
  const st = data.getState();
  let res;
  try {
    res = instantiateProject({ projectTpl: d.project, moduleTemplates: Object.values(d.modules), workflows: Object.values(d.workflows), taskTemplates: st.taskTemplates,
      project: { id: 'preview', startDate: nextWorkday(today(), st.settings.schedule) }, schedule: st.settings.schedule });
  } catch { return ''; }
  const { milestones, tasks } = res;
  if (!milestones.length) return '';
  const rows = milestones.slice(0, 40).map((m) => {
    const ts = tasks.filter((t) => t.milestoneId === m.id);
    const a = ts.map((t) => t.start).sort()[0], b = ts.map((t) => t.due).sort().pop();
    return `<tr><td>${esc(m.moduleTitle ? `${m.moduleTitle} · ${m.title}` : m.title)}</td><td>${ts.length}</td><td>${fmtShort(a)} – ${fmtShort(b)}</td></tr>`;
  }).join('');
  const end = tasks.map((t) => t.due).sort().pop();
  return `<details class="tpl-preview card"><summary><b>Preview as a project</b> <span class="muted small">${milestones.length} milestones · ${tasks.length} tasks · finishes ${fmtShort(end)} if started today</span></summary>
    <table class="table compact"><thead><tr><th>Milestone</th><th>Tasks</th><th>Dates</th></tr></thead><tbody>${rows}</tbody></table>
    ${milestones.length > 40 ? `<p class="muted small">…and ${milestones.length - 40} more.</p>` : ''}
    <p class="muted small">Uses the default counts and your last structural change. Typing a name does not refresh it.</p></details>`;
}

const starter = () => {
  const mods = visible().moduleTemplates;
  return `<div class="starter card"><h3>Start your template</h3>
    <p class="muted">A project template is a list of modules. Begin with a blank one, or reuse a module someone already made.</p>
    <div class="starter-btns"><button type="button" class="btn btn-primary" data-action="tpl.addbox" data-kind="module" data-ref="">${icon('plus', 16)} Add a blank module</button>
    ${mods.slice(0, 6).map((m) => `<button type="button" class="btn btn-ghost" data-action="tpl.addbox" data-kind="module" data-ref="${esc(m.id)}">${esc(m.name)}</button>`).join('')}</div></div>`;
};
const tip = () => (localStorage.getItem('dart.tplTipOff') ? '' : `<div class="tip"><div><b>How it fits together</b><br>A project is made of modules, a module of milestones, a milestone of tasks. Use <b>⋯ › Repeat</b> to make a part appear several times, like Module 1, 2, 3. Nothing is saved until you press Save.</div><button type="button" class="btn btn-ghost small-btn" data-action="tpl.tip.off">Got it</button></div>`);
const outlineBar = (d) => {
  const adv = ui.tplAdv;
  return `<div class="outline-bar">
    ${d.root === 'workflow' ? '<span></span>' : `<span class="ob-fold"><button type="button" class="linkish" data-action="tpl.foldall" data-to="open">Expand all</button> · <button type="button" class="linkish" data-action="tpl.foldall" data-to="closed">Collapse all</button></span>`}
    <span class="seg" role="group" aria-label="Detail level"><button type="button" class="${adv ? '' : 'on'}" data-action="tpl.adv" data-to="0" title="Names, roles and days only">Simple</button><button type="button" class="${adv ? 'on' : ''}" data-action="tpl.adv" data-to="1" title="Also shows ordering, shared boxes and project names">Advanced</button></span></div>`;
};

/** One line: what this box makes with its default counts. */
function summary(d) {
  const wfs = d.workflows;
  const modTasks = (m) => m.items.reduce((a, i) => a + (wfs[i.workflow]?.tasks.length || 0) * (i.repeat?.default || 1), 0);
  const modMs = (m) => m.items.reduce((a, i) => a + (i.repeat?.default || 1), 0);
  if (d.root === 'template') {
    let tasks = 0, ms = 0;
    d.project.items.forEach((pi) => { const m = d.modules[pi.module]; if (!m) return; const n = pi.repeat?.default || 1; tasks += n * modTasks(m); ms += n * modMs(m); });
    return `With the default counts this makes ${ms} milestones and ${tasks} tasks.`;
  }
  if (d.root === 'task') return 'A single reusable task. Milestones that use it stay in sync.';
  if (d.root === 'module') return `${modMs(d.modules[d.id])} milestones and ${modTasks(d.modules[d.id])} tasks per module.`;
  return `${d.workflows[d.id].tasks.length} tasks. Each starts after the one above, or "with previous" to run alongside it.`;
}

export function templateEditorView({ state: full, route }) {
  const me = currentUser();
  const state = visibleState(full, me);
  const root = route.name; // 'template' | 'module' | 'workflow' | 'task'
  const key = `${root}:${route.id}`;
  if (!ui.draft || ui.draft.key !== key) ui.draft = load(root, route.id, state);
  const d = ui.draft;
  const doc = root === 'template' ? d.project : root === 'module' ? d.modules[route.id] : root === 'task' ? d.task : d.workflows[route.id];
  if (!doc) return `<section class="page"><div class="empty">Not found. <a class="link" href="#/templates">Back to templates</a></div></section>`;

  d.ro = !ed(doc); // you may open a template you can't change: it is then view-only, with "make my own copy"
  let head, body;
  if (root === 'template') {
    head = `<div class="two"><label>Name <input class="in" data-e="name" data-k="p" value="${esc(d.project.name)}"></label>
      <label>Project type <select class="in" data-e="kind" data-k="p" ${d.ro ? 'disabled' : ''}>${!typeOfKind(d.project.kind) ? '<option value="" selected disabled>Choose a type…</option>' : ''}${PROJECT_TYPES.map((t) => `<option value="${esc(t.label)}" ${typeOfKind(d.project.kind) === t.id ? 'selected' : ''}>${esc(t.label)} · ${t.modules ? 'modules, milestones, tasks' : 'milestones, tasks'}</option>`).join('')}</select></label></div>
      <label>Description <input class="in" data-e="description" data-k="p" value="${esc(d.project.description || '')}" placeholder="When would someone use this template?"></label>`;
    body = d.project.items.length ? `${d.project.items.map((it, i) => (d.modules[it.module] ? moduleBox(d, state, d.modules[it.module], it, i) : '')).join('')}${d.ro ? '' : addMenu('module', state, '')}` : (d.ro ? '' : starter());
  } else if (root === 'module') {
    const m = d.modules[route.id];
    head = `<label>Module name <input class="in" data-e="name" data-k="m" data-m="${esc(m.id)}" value="${esc(m.name)}"></label>`;
    body = `${m.items.map((_, i) => milestoneBox(d, state, m, i)).join('')}${d.ro ? '' : addMenu('milestone', state, `data-m="${esc(m.id)}"`)}`;
  } else if (root === 'task') {
    const t = d.task, used = usedBy.task(t.id, state.workflows);
    head = `<label>Task name <input class="in" data-e="name" data-k="x" value="${esc(t.name)}"></label>
      <div class="two"><label>Role <select class="in" data-e="role" data-k="x">${roleOptions(t.role)}</select></label>
      <label>Workdays <input class="in" type="number" min="0" max="60" data-e="workDays" data-k="x" value="${t.workDays}"></label></div>
      <label>Google Drive template <input class="in" data-e="driveTemplate" data-k="x" value="${esc(t.driveTemplate || '')}" placeholder="Optional link to start from"></label>
      <p class="muted small">${used.length ? `Used in ${used.length} milestone${used.length > 1 ? 's' : ''}: ${used.map((u) => esc(u.name)).join(', ')}. Saving updates all of them for new projects.` : 'Not used in any milestone yet. Add it from a milestone with “+ task → reuse”.'}</p>`;
    body = '';
  } else {
    const w = d.workflows[route.id];
    head = `<label>Milestone name <input class="in" data-e="name" data-k="w" data-w="${esc(w.id)}" value="${esc(w.name)}"></label>
      <label>What is it for? <input class="in" data-e="goal" data-k="w" data-w="${esc(w.id)}" value="${esc(w.goal || '')}" placeholder="One sentence"></label>`;
    body = `<div class="box mil"><div class="tasks">${tasksHead}${lock(taskRows(d, w), d.ro)}</div>${d.ro ? '' : taskMenu(w.id)}</div>`;
  }
  head = lock(head, d.ro);
  const rootKind = { template: 'projectTemplates', module: 'moduleTemplates', workflow: 'workflows', task: 'taskTemplates' }[root];
  const visChip = canShare(doc, me)
    ? `<button class="vis ${isPrivate(doc) ? 'is-priv' : 'is-team'}" data-action="tpl.vis.root" data-to="${isPrivate(doc) ? 'team' : 'private'}" title="${isPrivate(doc) ? 'Only you can see this. Click to share with the team.' : 'Shared with the team. Click to make private.'}">${icon(isPrivate(doc) ? 'lock' : 'people', 13)} ${isPrivate(doc) ? 'Private' : 'Shared with team'}</button>`
    : `<span class="vis static ${isPrivate(doc) ? 'is-priv' : 'is-team'}">${icon(isPrivate(doc) ? 'lock' : 'people', 13)} ${isPrivate(doc) ? 'Only you' : 'Team template'}</span>`;
  const title = { template: 'Project template', module: 'Module', workflow: 'Milestone', task: 'Task' }[root];

  return `
  <section class="page narrow-ish editor-page">
    <a class="back" href="#/templates">${icon('arrow-left', 16)} Templates</a>
    <header class="page-head"><div><p class="eyebrow">${title}</p><h1>${esc(doc.name || 'Untitled')}</h1>
      <p class="lead">${summary(d)}</p></div><div class="head-r"><span class="chip-unsaved" ${d.dirty ? '' : 'hidden'}>Unsaved changes</span>${visChip}</div></header>
    ${d.ro ? `<div class="ro-banner">${icon('lock', 15)} <span>This is ${doc.ownerId ? 'a teammate\'s' : 'a team'} template. You can look, but only ${doc.ownerId ? 'they or a manager' : 'managers'} can change it.</span><button type="button" class="btn btn-ghost small-btn" data-action="tpl.mycopy" data-kind="${rootKind}">Make my own copy</button></div>` : ''}
    <form class="editor card" data-form="tpl.save">${head}</form>
    ${root === 'task' ? '' : `${root === 'template' || root === 'module' ? tip() : ''}${outlineBar(d)}`}
    <div class="outline ${ui.tplAdv ? 'adv-on' : 'simple'}">${body}</div>
    ${root === 'template' ? previewPanel(d) : ''}
    <div class="savebar ${d.dirty ? 'dirty' : ''}"><span class="muted small">${d.ro ? 'View only' : d.dirty ? 'Unsaved changes · ⌘S to save' : 'No changes yet'}</span>
      <a class="btn btn-ghost" href="#/templates">Close</a>${d.ro ? '' : '<button type="button" class="btn btn-primary" data-action="tpl.save">Save</button>'}</div>
  </section>`;
}

// ---------- editing: typing updates the draft without redrawing ----------
document.addEventListener('input', (e) => {
  const el = e.target;
  const dd = D();
  if (!dd || !el.dataset?.e) return;
  const { e: field, k } = el.dataset;
  const i = Number(el.dataset.i);
  const v = field === 'workDays' ? Math.max(0, num(el.value)) : el.value;
  if (k === 'x') dd.task[field] = v;
  else if (k === 'p') dd.project[field] = v;
  else if (k === 'pi') dd.project.items[i][field] = v;
  else if (k === 'm') dd.modules[el.dataset.m][field] = v;
  else if (k === 'mi') dd.modules[el.dataset.m].items[i][field] = v;
  else if (k === 'w') dd.workflows[el.dataset.w][field] = v;
  else if (k === 't') dd.workflows[el.dataset.w].tasks[i][field] = v;
  touch();
  if (k === 't' && field === 'role') el.style.setProperty('--c', ROLES[v]?.color || '#8a96a3');
});

/** Which list does this control belong to? Takes a dataset (data-k, data-m, data-w). */
const listFor = (ds) => {
  const dd = D();
  if (ds.k === 'pi') return { list: dd.project.items, a: L.item };
  if (ds.k === 'mi') return { list: dd.modules[ds.m].items, a: L.item };
  return { list: dd.workflows[ds.w].tasks, a: L.task };
};
const redraw = () => { touch(); rerender(); };

// ---------- drag and drop (pointer events: works with mouse, pen and touch) ----------
let drag = null;
const clearMarks = () => document.querySelectorAll('.drop-above, .drop-below, .dragging').forEach((el) => el.classList.remove('drop-above', 'drop-below', 'dragging'));
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest?.('.grip');
  if (!g || g.disabled || !D()) return;
  const row = g.closest('[data-dl]');
  if (!row) return;
  e.preventDefault();
  drag = { row, ds: { ...row.dataset }, from: Number(row.dataset.di), slot: null };
  row.classList.add('dragging');
  document.body.classList.add('is-dragging');
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const items = [...document.querySelectorAll(`[data-dl="${CSS.escape(drag.ds.dl)}"]`)];
  const slot = items.filter((el) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; }).length;
  drag.slot = slot;
  document.querySelectorAll('.drop-above, .drop-below').forEach((el) => el.classList.remove('drop-above', 'drop-below'));
  if (slot < items.length) items[slot].classList.add('drop-above'); else items[items.length - 1]?.classList.add('drop-below');
  if (e.clientY < 70) window.scrollBy(0, -14); else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
});
const endDrag = (apply) => {
  if (!drag) return;
  const { ds, from, slot } = drag;
  drag = null;
  clearMarks();
  document.body.classList.remove('is-dragging');
  if (!apply || slot == null) return;
  const to = slot > from ? slot - 1 : slot;
  if (to === from) return;
  const { list, a } = listFor(ds);
  reorder(list, from, to, a);
  redraw();
};
document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && D()) { e.preventDefault(); if (!D().ro) save(); } });
document.addEventListener('pointerup', () => endDrag(true));
document.addEventListener('pointercancel', () => endDrag(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') endDrag(false); });

Object.assign(changes, {
  'tpl.dep': (el) => {
    const t = D().workflows[el.dataset.w].tasks[Number(el.dataset.i)], k = el.dataset.dep;
    const set = new Set(t.dependsOn || []);
    if (el.checked) set.add(k); else set.delete(k);
    t.dependsOn = [...set];
    redraw();
  },
  'tpl.mode': (el) => { const { list, a } = listFor(el.dataset); setMode(list, Number(el.dataset.i), el.value, a); redraw(); },
});

Object.assign(actions, {
  'draft.clear': () => { ui.draft = null; },
  'tpl.fold': ({ f }) => { const d = D(); const cur = f.startsWith('m:') ? modClosed(d, f) : msClosed(d, f); d.closed[f] = !cur; rerender(); },
  'tpl.foldall': ({ to }) => { const d = D(); d.closed = {}; d.defMs = to === 'closed'; d.defMod = to === 'closed'; rerender(); },
  'tpl.adv': ({ to }) => { ui.tplAdv = to === '1'; localStorage.setItem('dart.tplAdv', to); rerender(); },
  'tpl.tip.off': () => { localStorage.setItem('dart.tplTipOff', '1'); rerender(); },
  'tpl.modeset': (ds) => { const { list, a } = listFor(ds); setMode(list, Number(ds.i), ds.mode, a); redraw(); },
  'tpl.more': ({ key }) => { D().more[key] = !D().more[key]; rerender(); },
  'tpl.up': (ds) => { const { list, a } = listFor(ds); move(list, Number(ds.i), -1, a); redraw(); },
  'tpl.down': (ds) => { const { list, a } = listFor(ds); move(list, Number(ds.i), 1, a); redraw(); },
  'tpl.rm': (ds) => {
    const { list, a } = listFor(ds);
    if (ds.k === 't' && list.length === 1) return toast('A milestone needs at least one task.');
    remove(list, Number(ds.i), a); redraw();
  },
  'tpl.rep': (ds) => {
    const rep = listFor(ds).list[Number(ds.i)].repeat;
    rep.default = Math.max(1, Math.min(rep.max || 50, rep.default + Number(ds.d))); redraw();
  },
  'tpl.rep.on': (ds) => {
    const it = listFor(ds).list[Number(ds.i)];
    const label = window.prompt('What do you call the repeats? (for example: Modules, or Videos in each module)', ds.k === 'pi' ? 'Modules' : 'Repeats');
    if (!label) return;
    it.repeat = { label, default: 2, max: 30 }; redraw();
  },
  'tpl.addtask': ({ w, ref }) => {
    const wf = D().workflows[w];
    const prev = wf.tasks[wf.tasks.length - 1];
    const lib = ref ? data.getState().taskTemplates.find((x) => x.id === ref) : null;
    const base = lib ? { ref: lib.id, title: lib.name, role: lib.role, workDays: lib.workDays, driveTemplate: lib.driveTemplate || '' } : newTask(prev?.role);
    wf.tasks.push({ ...base, key: nextId(wf.tasks, 'key', 'k'), dependsOn: prev ? [prev.key] : [] });
    redraw();
  },
  'tpl.addbox': ({ kind, ref, m }) => {
    const dd = D(); const st = data.getState();
    const takeWorkflow = (id) => { dd.workflows[id] ||= clone(st.workflows.find((x) => x.id === id)); };
    const freshWorkflow = () => { const w = { id: newId('wf'), name: 'New milestone', goal: '', tasks: [newTask()] }; dd.workflows[w.id] = w; dd.orig.workflows[w.id] = null; return w; };
    if (kind === 'module') {
      let mod = ref ? st.moduleTemplates.find((x) => x.id === ref) : null;
      if (mod) { dd.modules[mod.id] ||= clone(mod); mod.items.forEach((i) => takeWorkflow(i.workflow)); }
      else { const w = freshWorkflow(); mod = { id: newId('mt'), name: 'New module', description: '', items: [{ id: 'i1', workflow: w.id, title: 'New milestone' }] }; dd.modules[mod.id] = mod; dd.orig.modules[mod.id] = null; }
      const items = dd.project.items;
      items.push({ id: nextId(items, 'id', 'i'), module: mod.id, title: mod.name, after: items.length ? [items[items.length - 1].id] : [] });
      dd.closed[`m:${mod.id}:${items.length - 1}`] = false;
      if (ref) mod.items.forEach((mi, k) => { dd.closed[`w:${mi.workflow}:${mod.id}:${k}`] ??= true; }); // a reused module comes folded; a blank one stays open
    } else {
      const mod = dd.modules[m];
      let wf = ref ? st.workflows.find((x) => x.id === ref) : null;
      if (wf) takeWorkflow(wf.id); else wf = freshWorkflow();
      mod.items.push({ id: nextId(mod.items, 'id', 'i'), workflow: wf.id, title: wf.name, after: mod.items.length ? [mod.items[mod.items.length - 1].id] : [] });
      dd.closed[`w:${wf.id}:${mod.id}:${mod.items.length - 1}`] = false;
    }
    redraw();
  },
  // Give this template its own copy of a shared box.
  'tpl.copy': (ds) => {
    const dd = D(); const i = Number(ds.i);
    if (ds.k === 't') { delete dd.workflows[ds.w].tasks[i].ref; toast('This milestone now has its own copy of the task.'); return redraw(); }
    if (ds.k === 'pi') {
      const it = dd.project.items[i]; const src = dd.modules[it.module];
      const mod = clone(src); mod.id = newId('mt'); mod.name = `${src.name} (copy)`;
      dd.modules[mod.id] = mod; dd.orig.modules[mod.id] = null; it.module = mod.id;
    } else {
      const it = dd.modules[ds.m].items[i]; const src = dd.workflows[it.workflow];
      const wf = clone(src); wf.id = newId('wf'); wf.name = `${src.name} (copy)`;
      dd.workflows[wf.id] = wf; dd.orig.workflows[wf.id] = null; it.workflow = wf.id;
    }
    toast('Copied. Edits to the copy stay in this template.'); redraw();
  },
  'tpl.save': () => save(),
  'tpl.mycopy': async ({ kind }) => {
    const c = await duplicateTemplate(kind, D().id);
    ui.draft = null;
    toast('Your own copy is ready. It is private until you share it.');
    location.hash = `#/${{ projectTemplates: 'template', moduleTemplates: 'module', workflows: 'workflow', taskTemplates: 'task' }[kind]}/${c.id}`;
  },
  'tpl.vis.root': async ({ to }) => {
    const dd = D();
    if (dd.dirty) return toast('Save your changes first.');
    if (to === 'team' && !window.confirm('Share with the team? Everything inside it is shared too, and teammates can use it in their own templates. Only you (and managers) can edit it.')) return;
    const kind = { template: 'projectTemplates', module: 'moduleTemplates', workflow: 'workflows', task: 'taskTemplates' }[dd.root];
    const r = await setVisibility(kind, dd.id, to);
    toast(r.ok ? (to === 'team' ? 'Shared with the team' : 'Now private') : r.reason);
    if (r.ok) { ui.draft = null; rerender(); }
  },
});
inputs['tpl.save'] = () => save();

async function save() {
  const dd = D();
  if (!dd) return;
  if (dd.root === 'task') { await saveTaskTemplate(dd.task); ui.draft = null; toast('Saved'); location.hash = '#/templates'; return; }
  const st = data.getState();
  const me = currentUser();
  const rootDoc = dd.root === 'template' ? dd.project : dd.root === 'module' ? dd.modules[dd.id] : dd.workflows[dd.id];
  const visibility = visibilityOf(rootDoc);
  // a team template can't depend on a private box: share the ones of yours it uses
  if (visibility === 'team') {
    [...Object.values(dd.workflows), ...Object.values(dd.modules)].forEach((x) => { if (isPrivate(x) && x.ownerId === me.id) x.visibility = 'team'; });
  }
  const changed = (cur, orig) => !orig || JSON.stringify(cur) !== JSON.stringify(orig);
  const workflows = Object.values(dd.workflows).filter((w) => changed(w, dd.orig.workflows[w.id]) && (!dd.orig.workflows[w.id] || ed(w)));
  const modules = Object.values(dd.modules).filter((m) => changed(m, dd.orig.modules[m.id]) && (!dd.orig.modules[m.id] || ed(m)));
  const projects = dd.project && changed(dd.project, dd.orig.project) ? [dd.project] : [];
  if (dd.root === 'template' && dd.project.items.some((i) => !dd.modules[i.module])) return toast('A module is missing.');
  const shared = [
    ...workflows.filter((w) => dd.orig.workflows[w.id]).map((w) => sharedCount(dd, 'workflow', w.id, st)),
    ...modules.filter((m) => dd.orig.modules[m.id]).map((m) => sharedCount(dd, 'module', m.id, st)),
  ].some((n) => n > 0);
  if (shared && !window.confirm('Some boxes you changed are also used by other templates. Their next new projects will use the edited version. Running projects are not affected. Save?')) return;
  await saveTemplateTree({ workflows, modules, projects, visibility });
  ui.draft = null;
  toast('Saved');
  location.hash = '#/templates';
}


