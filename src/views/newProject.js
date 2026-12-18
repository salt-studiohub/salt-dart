import { visibleState } from '../domain/access.js';
import { esc, inputs, toast } from '../ui.js';
import { icon } from '../components/icons.js';
import { data } from '../data/index.js';
import { currentUser } from '../session.js';
import { createProject } from '../services.js';
import { instantiateProject } from '../domain/instantiate.js';
import { BLANK_TEMPLATE, ROLES, rolesInTemplate } from '../domain/templates.js';
import { addDays, fmtLong, fmtShort, nextWorkday, today } from '../domain/dates.js';
import { PROJECT_TYPES, typeById, typeOfKind } from '../domain/projectTypes.js';

const templateById = (state, id) => (id === 'blank' ? BLANK_TEMPLATE : state.projectTemplates.find((c) => c.id === id));

function readForm(form) {
  const fd = new FormData(form);
  const counts = {};
  const roleMap = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith('count:')) counts[k.slice(6)] = Math.max(0, Number(v) || 0);
    if (k.startsWith('role:') && v) roleMap[k.slice(5)] = v;
  }
  return { type: fd.get('type'), templateId: fd.get('templateId'), counts, roleMap, name: fd.get('name'), code: fd.get('code'), startDate: fd.get('startDate') };
}

/** The parts of the form that depend on the chosen template: how many of each part, and which roles to staff. */
function dynamicHtml(state, tpl, keep = {}) {
  const roles = rolesInTemplate(tpl, state.moduleTemplates, state.workflows);
  const defaultPerson = (role) => state.users.find((u) => u.active && u.roleType === role)?.id || '';
  // Every repeating thing, at both levels: modules, and milestones inside a module.
  const fields = [];
  tpl.items.forEach((it) => {
    if (it.repeat) fields.push({ key: it.id, label: it.repeat.label, def: it.repeat.default, max: it.repeat.max || 50 });
    const mod = state.moduleTemplates.find((m) => m.id === it.module);
    mod?.items.forEach((mi) => { if (mi.repeat) fields.push({ key: `${it.id}/${mi.id}`, label: mi.repeat.label, def: mi.repeat.default, max: mi.repeat.max || 50 }); });
  });
  return `
    <h3>4 · How big is it?</h3>
    ${fields.length
      ? `<div class="counts">${fields.map((f) => `<label>${esc(f.label)}
          <span class="stepper"><button type="button" data-step="-1" aria-label="Fewer: ${esc(f.label)}">${icon('minus', 16)}</button>
            <input name="count:${f.key}" type="number" inputmode="numeric" min="0" max="${f.max}" value="${keep.counts?.[f.key] ?? f.def}" aria-label="${esc(f.label)}">
            <button type="button" data-step="1" aria-label="More: ${esc(f.label)}">${icon('plus', 16)}</button></span></label>`).join('')}</div>`
      : `<p class="muted small">This template has no repeating parts${tpl.items.length ? '' : '. You will add milestones and tasks yourself after creating the project'}.</p>`}
    ${roles.length ? `
    <h3>5 · Who's on the team?</h3>
    <p class="muted small">Tasks go to the person for their role. You can change any single task later.</p>
    <div class="roles-grid">${roles.map((r) => `
      <label>${esc(r)} · ${esc(ROLES[r]?.label || r)}
        <select name="role:${r}"><option value="">Assign later</option>
          ${[...state.users].filter((u) => u.active).sort((a, b) => (b.roleType === r) - (a.roleType === r)).map((u) => `<option value="${u.id}" ${(keep.roleMap?.[r] ?? defaultPerson(r)) === u.id ? 'selected' : ''}>${esc(u.name)}${u.roleType === r ? '' : ` (${esc(u.roleType)})`}</option>`).join('')}
        </select></label>`).join('')}</div>` : ''}`;
}

function previewHtml(values) {
  // returns { html, summary }: the summary also feeds the sticky Create bar
  const state = data.getState();
  const projectTpl = templateById(state, values.templateId);
  if (!projectTpl.items.length) return { html: `<p class="muted">A blank project starts empty. Add its structure and tasks on the project page.</p>`, summary: 'Starts empty' };
  const startDate = nextWorkday(values.startDate || today(), state.settings.schedule);
  const { milestones, tasks } = instantiateProject({
    projectTpl, moduleTemplates: state.moduleTemplates, workflows: state.workflows, taskTemplates: state.taskTemplates, project: { id: 'preview', startDate },
    counts: values.counts, roleMap: values.roleMap, schedule: state.settings.schedule,
  });
  const unassigned = tasks.filter((t) => !t.assigneeId).length;
  const end = tasks.map((t) => t.due).sort().pop();
  const groups = projectTpl.items.map((it) => {
    const ms = milestones.filter((m) => m.group === it.id);
    const ts = tasks.filter((t) => ms.some((m) => m.id === t.milestoneId));
    const mods = new Set(ms.map((m) => m.moduleId)).size;
    return { it, mods, ms: ms.length, tasks: ts.length, start: ts.map((t) => t.start).sort()[0], end: ts.map((t) => t.due).sort().pop() };
  });
  const html = `
    <div class="pv-big"><b>${milestones.length}</b> milestones · <b>${tasks.length}</b> tasks · target finish <b>${fmtShort(end)}</b></div>
    <table class="table compact pv-table"><thead><tr><th>Part</th><th>Milestones</th><th>Tasks</th><th>Starts</th><th>Ends</th></tr></thead><tbody>
      ${groups.map((g) => `<tr><td>${esc(g.it.repeat ? `${g.mods} × ${g.it.title.replace('{n}', '').trim()}` : g.it.title)}</td><td data-label="Milestones">${g.ms}</td><td data-label="Tasks">${g.tasks}</td><td data-label="Starts">${fmtShort(g.start)}</td><td data-label="Ends">${fmtShort(g.end)}</td></tr>`).join('')}
    </tbody></table>
    ${unassigned ? `<p class="small warn-text">${unassigned} tasks have no assignee yet. Assign a person for every role to notify them from day one.</p>` : `<p class="small good-text">Every task has an owner. Each person will be notified when they're added.</p>`}`;
  return { html, summary: `${tasks.length} tasks · finish ${fmtShort(end)}` };
}

/** Templates that fit a project type, plus the blank one (which fits all). */
const templatesFor = (state, type) => state.projectTemplates.filter((t) => typeOfKind(t.kind) === type);
const templateOptions = (state, type) => `${templatesFor(state, type).map((t) => `<option value="${t.id}">${esc(t.name)}: ${esc(t.description || '')}</option>`).join('')}
  <option value="blank">${esc(BLANK_TEMPLATE.name)}: ${esc(BLANK_TEMPLATE.description)}</option>`;

export function newProjectView({ state: full, me }) {
  const state = { ...full, projectTemplates: visibleState(full, me).projectTemplates }; // team templates plus your own private ones
  const type = PROJECT_TYPES[0];
  const first = templatesFor(state, type.id)[0] || BLANK_TEMPLATE;
  return `
  <section class="page narrow">
    <a class="back" href="#/projects">${icon('arrow-left', 16)} Projects</a>
    <header class="page-head"><div><p class="eyebrow">Start something</p><h1>New project</h1><p class="lead">Pick a template and we'll build every milestone, task and date for you.</p></div></header>
    <form class="card form-grid" data-form="project.create" data-live="project.preview" novalidate>
      <h3>1 · What kind of project?</h3>
      <div class="typecards" role="radiogroup" aria-label="Project type">${PROJECT_TYPES.map((t, i) => `
        <label class="typecard"><input type="radio" name="type" value="${t.id}" ${i === 0 ? 'checked' : ''}>
          <span class="tc-check" aria-hidden="true">${icon('check', 14)}</span><span class="tc-ic">${icon(t.icon, 20)}</span><b>${esc(t.label)}</b>
          <span class="muted small">${esc(t.desc)}</span>
          <span class="shape">${t.modules ? 'Modules › Milestones › Tasks' : 'Milestones › Tasks'}</span></label>`).join('')}</div>

      <h3>2 · Template</h3>
      <label>Start from <select name="templateId" id="tpl-select">${templateOptions(state, type.id)}</select></label>
      <p class="small muted">Not what you need? <a class="link" href="#/templates">Create your own template</a>, or pick the blank project and add everything yourself.</p>

      <h3>3 · Project</h3>
      <div class="two"><label>Code or reference (optional) <input name="code" placeholder="EDUC 301, SUMMIT 27…"></label>
      <label>Kick-off date <input name="startDate" type="date" value="${addDays(today(), 3)}" required><small id="date-hint" class="muted"></small><span class="error" id="err-startDate" role="alert" hidden>Pick a kick-off date.</span></label></div>
      <label>Project name <input name="name" placeholder="What is this project called?" required><span class="error" id="err-name" role="alert" hidden>Give the project a name.</span></label>

      <div id="dynamic">${dynamicHtml(state, first)}</div>

      <h3>Preview</h3>
      <div id="preview" class="preview"></div>
      <div class="form-actions sticky-bar"><span class="sb-sum" id="sb-sum"></span><button class="btn btn-primary" type="submit">Create project</button><a class="btn btn-ghost" href="#/projects">Cancel</a></div>
    </form>
  </section>`;
}

/** After the view is on screen: fill the preview and keep it live as the form changes. */
export function mountNewProject(root) {
  const form = root.querySelector('form[data-live="project.preview"]');
  if (!form) return;
  const refresh = () => {
    const v = readForm(form);
    const { html, summary } = previewHtml(v);
    form.querySelector('#preview').innerHTML = html;
    form.querySelector('#sb-sum').textContent = summary;
    const hint = form.querySelector('#date-hint');
    if (!v.startDate) hint.textContent = '';
    else {
      const sched = data.getState().settings.schedule, nw = nextWorkday(v.startDate, sched);
      hint.textContent = nw === v.startDate ? fmtLong(v.startDate) : `${fmtLong(v.startDate)} isn't a workday, so work starts ${fmtLong(nw)}`;
    }
  };
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const inp = b.parentElement.querySelector('input');
    const next = Math.min(Number(inp.max) || 50, Math.max(Number(inp.min) || 0, (Number(inp.value) || 0) + Number(b.dataset.step)));
    inp.value = next;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'type') { // a different kind of project: its own templates
      const state = data.getState(), full = { ...state, projectTemplates: visibleState(state, currentUser()).projectTemplates };
      form.querySelector('#tpl-select').innerHTML = templateOptions(full, e.target.value);
      form.querySelector('#dynamic').innerHTML = dynamicHtml(full, templateById(full, form.templateId.value), readForm(form));
    }
    if (e.target.name === 'templateId') {
      const state = data.getState();
      form.querySelector('#dynamic').innerHTML = dynamicHtml(state, templateById(state, form.templateId.value), readForm(form));
    }
    refresh();
  });
  form.addEventListener('input', (e) => {
    if (e.target.name === 'name' || e.target.name === 'startDate') { e.target.removeAttribute('aria-invalid'); form.querySelector(`#err-${e.target.name}`).hidden = true; }
    refresh();
  });
  refresh();
}

inputs['project.create'] = async (form) => {
  const v = readForm(form);
  let first = null;
  for (const [field, bad] of [['name', !String(v.name || '').trim()], ['startDate', !v.startDate]]) {
    const input = form.elements[field], err = form.querySelector(`#err-${field}`);
    err.hidden = !bad;
    if (bad) { input.setAttribute('aria-invalid', 'true'); first = first || input; } else input.removeAttribute('aria-invalid');
  }
  if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); first.focus({ preventScroll: true }); return; }
  const project = await createProject(v, currentUser());
  toast(`${project.code || project.name} created`);
  location.hash = `#/project/${project.id}`;
};
