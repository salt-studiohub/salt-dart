import { actions, can, esc, rerender, toast, ui } from '../ui.js';
import { icon } from '../components/icons.js';
import { currentUser } from '../session.js';
import { deleteTemplate, duplicateTemplate, setVisibility, saveModuleTemplate, saveProjectTemplate, saveTaskTemplate, saveWorkflow } from '../services.js';
import { newId } from '../domain/instantiate.js';
import { ROLES, usedBy } from '../domain/templates.js';
import { canEditTemplate, canShare, isPrivate, visibleState } from '../domain/access.js';

const TYPES = [
  { id: 'projectTemplates', tab: 'Projects', one: 'Project', hint: 'Whole courses, events, trainings', icon: 'projects' },
  { id: 'moduleTemplates', tab: 'Modules', one: 'Module', hint: 'Repeatable chunks of milestones', icon: 'templates' },
  { id: 'workflows', tab: 'Milestones', one: 'Milestone', hint: 'Groups of tasks', icon: 'calendar' },
  { id: 'taskTemplates', tab: 'Tasks', one: 'Task', hint: 'Single reusable tasks', icon: 'check-circle' },
];
const route = { projectTemplates: 'template', moduleTemplates: 'module', workflows: 'workflow', taskTemplates: 'task' };

export function templatesView({ state: full, me }) {
  const state = visibleState(full, me); // team templates plus your own private ones
  const manage = true; // anyone can create templates
  const wf = (id) => state.workflows.find((w) => w.id === id);
  const mod = (id) => state.moduleTemplates.find((m) => m.id === id);
  const counts = { projectTemplates: state.projectTemplates.length, moduleTemplates: state.moduleTemplates.length, workflows: state.workflows.length, taskTemplates: state.taskTemplates.length };
  const cur = TYPES.find((t) => t.id === ui.tplTab) || TYPES[0];

  const who = (x) => (isPrivate(x) ? 'Only you' : x.ownerId ? full.users.find((u) => u.id === x.ownerId)?.name?.split(' ')[0] || 'Team' : 'Team');
  const visBtn = (x) => (canShare(x, me)
    ? `<button class="vis ${isPrivate(x) ? 'is-priv' : 'is-team'}" data-action="tpl.vis" data-kind="${cur.id}" data-id="${x.id}" data-to="${isPrivate(x) ? 'team' : 'private'}" title="${isPrivate(x) ? 'Only you can see this. Click to share with the team.' : 'Shared with the team. Click to make private.'}">${icon(isPrivate(x) ? 'lock' : 'people', 13)} ${isPrivate(x) ? 'Private' : 'Team'}</button>`
    : `<span class="vis ${isPrivate(x) ? 'is-priv' : 'is-team'} static" title="${isPrivate(x) ? 'Only you can see this' : 'Shared with the team'}">${icon(isPrivate(x) ? 'lock' : 'people', 13)} ${esc(who(x))}</span>`);
  const tools = (x) => {
    const mine = canEditTemplate(x, me);
    return `<div class="tpl-tools">
      ${visBtn(x)}
      <a class="btn btn-ghost small-btn" href="#/${route[cur.id]}/${x.id}">${mine ? `${icon('pencil', 14)} Edit` : 'View'}</a>
      <button class="btn btn-ghost small-btn" data-action="tpl.dup" data-kind="${cur.id}" data-id="${x.id}" title="Make my own copy" aria-label="Make my own copy">${icon('copy', 14)}</button>
      ${mine ? `<button class="btn btn-danger-ghost small-btn" data-action="tpl.del" data-kind="${cur.id}" data-id="${x.id}" title="Delete" aria-label="Delete">${icon('trash', 14)}</button>` : ''}
    </div>`;
  };
  const scope = ui.tplScope || 'all';
  const inScope = (x) => scope === 'all' || (scope === 'mine' ? x.ownerId === me.id : !isPrivate(x));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const items = {
    projectTemplates: () => state.projectTemplates.map((p) => ({ x: p, name: p.name, sub: p.items.map((i) => mod(i.module)?.name || '?').join(' → '), tag: p.kind || 'Other', used: '' })),
    moduleTemplates: () => state.moduleTemplates.map((m) => { const n = usedBy.module(m.id, state.projectTemplates).length; return { x: m, name: m.name, sub: `${plural(m.items.length, 'milestone')} · ${plural(m.items.reduce((a, i) => a + (wf(i.workflow)?.tasks.length || 0), 0), 'task')}`, used: n ? `in ${plural(n, 'project')}` : '' }; }),
    workflows: () => state.workflows.map((w) => { const n = usedBy.workflow(w.id, state.moduleTemplates).length; return { x: w, name: w.name, sub: `${plural(w.tasks.length, 'task')} · ${w.tasks.reduce((a, t) => a + t.workDays, 0)} workdays`, used: n ? `in ${plural(n, 'module')}` : '' }; }),
    taskTemplates: () => state.taskTemplates.map((t) => { const n = usedBy.task(t.id, state.workflows).length; return { x: t, name: t.name || 'Untitled', sub: `${t.role || 'No role'} · ${t.workDays}d`, used: n ? `in ${plural(n, 'milestone')}` : '' }; }),
  }[cur.id]().filter((it) => inScope(it.x)).sort((a, b) => (a.tag || '').localeCompare(b.tag || '') || a.name.localeCompare(b.name));

  return `
  <section class="page narrow-ish">
    <header class="page-head"><div><h1>Templates</h1>
      <p class="lead">Projects are made of modules, modules of milestones, milestones of tasks. Edit a box once and every template using it follows.</p></div>
      ${manage ? `<details class="addmenu newmenu"><summary class="btn btn-primary">${icon('plus', 16)} New</summary>
        <div class="menu">
          <div class="muted small mh">What do you want to create?</div>
          ${TYPES.map((t) => `<button type="button" data-action="tpl.new" data-kind="${t.id}"><b>${t.one}</b><span class="muted small"> · ${t.hint}</span></button>`).join('')}
        </div></details>` : ''}</header>

    <div class="typetabs" role="tablist">${TYPES.map((t) => `
      <button role="tab" aria-selected="${t.id === cur.id}" class="typetab ${t.id === cur.id ? 'on' : ''}" data-action="tpl.tab" data-tab="${t.id}">
        <span class="tt-top">${icon(t.icon, 16)}<span class="tt-count">${counts[t.id]}</span></span>
        <span class="tt-name">${t.tab}${t.id === 'projectTemplates' ? ' <em class="tt-start">start here</em>' : ''}</span><span class="tt-hint">${t.hint}</span></button>`).join('')}</div>

    <div class="tpl-bar"><input id="tplq" class="search" type="search" placeholder="Search ${cur.tab.toLowerCase()}" aria-label="Search templates" value="">
      <div class="scope" role="group" aria-label="Show">${[['all', 'All'], ['mine', 'Mine'], ['team', 'Team']].map(([k, l]) => `<button class="${scope === k ? 'on' : ''}" data-action="tpl.scope" data-scope="${k}">${l}</button>`).join('')}</div></div>

    <ul class="tlistx card compact">${items.length ? items.map((it, i) => `
      ${it.tag && it.tag !== items[i - 1]?.tag ? `<li class="kind-sep">${esc(it.tag)}</li>` : ''}
      <li class="trowl" data-s="${esc((it.name + ' ' + it.sub).toLowerCase())}"><div class="pmain"><span class="pname">${esc(it.name)}</span><span class="psub">${esc(it.sub)}</span></div>
        ${it.used ? `<span class="muted small used">${it.used}</span>` : ''}${tools(it.x)}</li>`).join('') : `<li class="empty-l"><p class="muted">No ${cur.tab.toLowerCase()} here yet.</p><button class="btn btn-primary small-btn" data-action="tpl.new" data-kind="${cur.id}">${icon('plus', 14)} New ${cur.one.toLowerCase()}</button></li>`}</ul>
  </section>`;
}

document.addEventListener('input', (e) => {
  if (e.target.id !== 'tplq') return;
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll('.tlistx .trowl').forEach((li) => { li.hidden = !!q && !li.dataset.s.includes(q); });
  document.querySelectorAll('.kind-sep').forEach((s) => { let n = s.nextElementSibling, any = false; while (n && !n.classList.contains('kind-sep')) { if (!n.hidden) any = true; n = n.nextElementSibling; } s.hidden = !any; });
});

const firstRole = () => Object.keys(ROLES)[0];
const newWf = () => ({ id: newId('wf'), name: 'New milestone', goal: '', tasks: [{ key: 'k1', title: '', role: firstRole(), workDays: 1, dependsOn: [], driveTemplate: '' }] });

Object.assign(actions, {
  'tpl.tab': ({ tab }) => { ui.tplTab = tab; rerender(); },
  'tpl.scope': ({ scope }) => { ui.tplScope = scope; rerender(); },
  'tpl.vis': async ({ kind, id, to }) => {
    if (to === 'team' && !confirm('Share with the team? Everything inside it is shared too, and teammates can use it in their own templates. Only you (and managers) can edit it.')) return;
    const r = await setVisibility(kind, id, to);
    toast(r.ok ? (to === 'team' ? 'Shared with the team' : 'Now private') : r.reason);
    rerender();
  },
  'tpl.new': async ({ kind }) => {
    if (kind === 'taskTemplates') { const id = newId('tt'); await saveTaskTemplate({ id, name: 'New task', role: firstRole(), workDays: 1, driveTemplate: '' }); location.hash = `#/task/${id}`; }
    else if (kind === 'workflows') { const w = await saveWorkflow(newWf()); location.hash = `#/workflow/${w.id}`; }
    else if (kind === 'moduleTemplates') {
      const w = await saveWorkflow(newWf());
      const m = await saveModuleTemplate({ id: newId('mt'), name: 'New module', description: '', items: [{ id: 'i1', workflow: w.id, title: 'New milestone' }] });
      location.hash = `#/module/${m.id}`;
    } else { const p = await saveProjectTemplate({ id: newId('pt'), kind: 'Course Development', name: 'New project template', description: '', items: [] }); location.hash = `#/template/${p.id}`; }
  },
  'tpl.dup': async ({ kind, id }, e) => { e.preventDefault(); e.stopPropagation(); await duplicateTemplate(kind, id); toast('Duplicated'); },
  'tpl.del': async ({ kind, id }, e) => {
    e.preventDefault(); e.stopPropagation();
    if (!confirm('Move this template to Trash? Projects already created from it are not affected.')) return;
    const r = await deleteTemplate(kind, id, currentUser());
    toast(r.ok ? 'Moved to Trash' : r.reason);
    rerender();
  },
});
