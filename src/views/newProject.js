import { visibleState } from '../domain/access.js';
import { esc, inputs, toast } from '../ui.js';
import { icon } from '../components/icons.js';
import { data } from '../data/index.js';
import { currentUser } from '../session.js';
import { createProject } from '../services.js';
import { instantiateProject } from '../domain/instantiate.js';
import { BLANK_TEMPLATE, ROLES, rolesInTemplate } from '../domain/templates.js';
import { addDays, fmtShort, nextWorkday, today } from '../domain/dates.js';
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
      ? `<div class="two">${fields.map((f) => `<label>${esc(f.label)} <input name="count:${f.key}" type="number" min="0" max="${f.max}" value="${keep.counts?.[f.key] ?? f.def}"></label>`).join('')}</div>`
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
  const state = data.getState();
  const projectTpl = templateById(state, values.templateId);
  if (!projectTpl.items.length) return `<p class="muted">A blank project starts empty. Add its structure and tasks on the project page.</p>`;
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
  return `
    <div class="pv-big"><b>${milestones.length}</b> milestones · <b>${tasks.length}</b> tasks · target finish <b>${fmtShort(end)}</b></div>
    <table class="table compact"><thead><tr><th>Part</th><th>Milestones</th><th>Tasks</th><th>Starts</th><th>Ends</th></tr></thead><tbody>
      ${groups.map((g) => `<tr><td>${esc(g.it.repeat ? `${g.mods} × ${g.it.title.replace('{n}', '').trim()}` : g.it.title)}</td><td>${g.ms}</td><td>${g.tasks}</td><td>${fmtShort(g.start)}</td><td>${fmtShort(g.end)}</td></tr>`).join('')}
    </tbody></table>
    ${unassigned ? `<p class="small warn-text">${unassigned} tasks have no assignee yet. Assign a person for every role to notify them from day one.</p>` : `<p class="small good-text">Every task has an owner. Each person will be notified when they're added.</p>`}`;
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
    <header class="page-head"><div><p class="eyebrow">Start something</p><h1>New project</h1><p class="lead">Pick a template and the tool builds every milestone, task and date for you.</p></div></header>
    <form class="card form-grid" data-form="project.create" data-live="project.preview">
      <h3>1 · What kind of project?</h3>
      <div class="typecards" role="radiogroup" aria-label="Project type">${PROJECT_TYPES.map((t, i) => `
        <label class="typecard"><input type="radio" name="type" value="${t.id}" ${i === 0 ? 'checked' : ''}>
          <span class="tc-ic">${icon(t.icon, 20)}</span><b>${esc(t.label)}</b>
          <span class="muted small">${esc(t.desc)}</span>
          <span class="shape">${t.modules ? 'Modules › Milestones › Tasks' : 'Milestones › Tasks'}</span></label>`).join('')}</div>

      <h3>2 · Template</h3>
      <label>Start from <select name="templateId" id="tpl-select">${templateOptions(state, type.id)}</select></label>
      <p class="small muted">Not what you need? <a class="link" href="#/templates">Create your own template</a>, or pick the blank project and add everything yourself.</p>

      <h3>3 · Project</h3>
      <div class="two"><label>Code or reference (optional) <input name="code" placeholder="EDUC 301, SUMMIT 27…"></label>
      <label>Kick-off date <input name="startDate" type="date" value="${addDays(today(), 3)}" required></label></div>
      <label>Project name <input name="name" placeholder="What is this project called?" required></label>

      <div id="dynamic">${dynamicHtml(state, first)}</div>

      <h3>Preview</h3>
      <div id="preview" class="preview"></div>
      <div class="form-actions"><button class="btn btn-primary" type="submit">Create project</button><a class="btn btn-ghost" href="#/projects">Cancel</a></div>
    </form>
  </section>`;
}

/** After the view is on screen: fill the preview and keep it live as the form changes. */
export function mountNewProject(root) {
  const form = root.querySelector('form[data-live="project.preview"]');
  if (!form) return;
  const refresh = () => { form.querySelector('#preview').innerHTML = previewHtml(readForm(form)); };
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
  form.addEventListener('input', refresh);
  refresh();
}

inputs['project.create'] = async (form) => {
  const v = readForm(form);
  const project = await createProject(v, currentUser());
  toast(`${project.code || project.name} created`);
  location.hash = `#/project/${project.id}`;
};
