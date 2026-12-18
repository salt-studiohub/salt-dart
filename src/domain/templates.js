// Default templates and roles. These seed a fresh workspace; after that, templates and roles
// live in the database and are edited in the app (Templates and Admin screens).
//
// Vocabulary: three levels of boxes, plus the tasks inside the smallest one.
//   Project template   a recipe of MODULES: which ones, how many times, in what order.
//   Module template    a recipe of MILESTONES (e.g. "Module": a narrative milestone and a video milestone).
//   Milestone template ("workflow" in the code) a group of TASKS that follow each other.
//   Role               what a person does on a task (LD, MM, ...). Admins can add roles.
// Boxes are shared by reference: edit "Video" once and every template that uses it changes, for NEW projects.
// A project copies what it needs when it is created, so running projects are never touched.
//
// A task has: key (unique in its milestone), title, role, workDays, dependsOn (keys of EARLIER tasks), driveTemplate.
// An item (a module inside a project template, or a milestone inside a module template) has:
//   id, module|workflow (the box it uses), title ('Module {n}'), repeat, stagger, after (ids of EARLIER items).
// Titles may use {n} (which repeat this is) and, inside a module, {m} (which module this is).

export const DEFAULT_ROLES = {
  LD: { label: 'Learning Designer', color: '#2a43c2' },
  MM: { label: 'Multimedia Designer', color: '#d1306b' },
  SME: { label: 'Subject Matter Expert', color: '#a87000' },
  PA: { label: 'Production Assistant', color: '#0e7c6b' },
  PM: { label: 'Project Manager', color: '#6b7a8c' },
};

/** Live roles. Mutated in place (never reassigned) so every importer sees changes. */
export const ROLES = { ...DEFAULT_ROLES };
export function setRoles(roles) {
  const next = roles && Object.keys(roles).length ? roles : DEFAULT_ROLES;
  Object.keys(ROLES).forEach((k) => delete ROLES[k]);
  Object.assign(ROLES, next);
}

const t = (key, title, role, workDays, dependsOn = [], driveTemplate = '') => ({ key, title, role, workDays, dependsOn, driveTemplate });

export const WORKFLOWS = [
  // ---- courses ----
  {
    id: 'wf-blueprint', name: 'Course Blueprint', version: '2025.12',
    goal: 'Design the course with approval of the SME, Department Chair and Dean.',
    tasks: [
      t('draft', 'Blueprint (A–D) draft', 'LD', 5, [], 'Blueprint template'),
      t('sme', 'Blueprint (A–D) SME approval', 'SME', 3, ['draft']),
      t('chair', 'Blueprint Dept Chair approval', 'LD', 3, ['sme']),
      t('dean', 'Blueprint Dean approval', 'LD', 3, ['sme']),
      t('sece', 'Blueprint Section E draft', 'LD', 3, ['sme']),
      t('sefinal', 'Section E final approval', 'SME', 3, ['sece']),
    ],
  },
  {
    id: 'wf-shell', name: 'Canvas Shell', version: '2025.12', goal: 'Set up the Canvas shell from the course outline.',
    tasks: [t('shell', 'Build Canvas shell from outline', 'LD', 3), t('home', 'Course homepage', 'MM', 3, ['shell'])],
  },
  {
    id: 'wf-module', name: 'Module on Canvas', version: '2026.01', goal: 'Develop narratives, activities and graphics for one module.',
    tasks: [
      t('narr', 'Draft narratives', 'LD', 3),
      t('gfx', 'Graphics', 'MM', 3, ['narr']),
      t('smer', 'Content review', 'SME', 3, ['narr']),
      t('rev', 'Content revisions', 'LD', 3, ['smer']),
      t('pmr', 'Module review', 'PM', 1, ['gfx', 'rev']),
      t('a11y', 'Accessibility check', 'PA', 3, ['pmr']),
    ],
  },
  {
    id: 'wf-video', name: 'Video (pre, prod, post)', version: '2025.09', goal: 'Pre-production, production and post-production of one video.',
    tasks: [
      t('script', 'Script draft', 'LD', 3, [], 'Script template'),
      t('scriptok', 'Final script approved', 'SME', 3, ['script']),
      t('logi', 'Prod logistics: schedule and venue', 'PA', 1, ['scriptok']),
      t('meals', 'Prod logistics: snacks and meals', 'PA', 1, ['logi']),
      t('pre', 'Pre-production discussion and set-up', 'PA', 2, ['scriptok']),
      t('prod', 'Production', 'MM', 1, ['pre', 'meals']),
      t('gfx1', 'Graphics for draft 1', 'MM', 2, ['prod']),
      t('post1', 'Post-prod draft 1', 'MM', 3, ['prod']),
      t('rev1', 'Draft 1 post-prod review', 'LD', 2, ['post1']),
      t('post2', 'Post-prod draft 2', 'MM', 2, ['gfx1', 'rev1']),
      t('final', 'Final review', 'PM', 2, ['post2']),
      t('render', 'Final render and thumbnail', 'MM', 2, ['final']),
      t('trans', 'Produce video transcript file', 'PA', 2, ['final']),
      t('upload', 'Upload transcript to Canvas', 'LD', 1, ['trans']),
      t('embed', 'Embed video on Canvas', 'LD', 1, ['render']),
    ],
  },
  {
    id: 'wf-turnover', name: 'Final Review and Turnover', version: '2026.01', goal: 'Last step after Canvas module development is complete.',
    tasks: [
      t('guide', 'Create course implementation guide', 'LD', 2),
      t('smefin', 'Final review (SME)', 'SME', 2),
      t('test', 'User test', 'PA', 2),
      t('pmfin', 'Final review (PM)', 'PM', 1, ['guide', 'smefin', 'test']),
      t('turn', 'Turn over course', 'PM', 1, ['pmfin']),
    ],
  },
  // ---- events ----
  {
    id: 'wf-evt-plan', name: 'Event planning', version: '2026.12', goal: 'Decide what the event is, where, when and for whom.',
    tasks: [
      t('goals', 'Define goals, audience and budget', 'PM', 2),
      t('venue', 'Confirm venue and date', 'PA', 3, ['goals']),
      t('agenda', 'Draft program and agenda', 'LD', 3, ['goals']),
      t('speak', 'Confirm speakers and facilitators', 'SME', 3, ['agenda']),
    ],
  },
  {
    id: 'wf-evt-promo', name: 'Promotion and registration', version: '2026.12', goal: 'Get the right people to sign up.',
    tasks: [
      t('assets', 'Promotional graphics and invitation', 'MM', 4),
      t('reg', 'Set up registration form', 'PA', 2),
      t('announce', 'Send announcement', 'PM', 1, ['assets', 'reg']),
      t('remind', 'Send reminders', 'PA', 1, ['announce']),
    ],
  },
  {
    id: 'wf-evt-day', name: 'Event day', version: '2026.12', goal: 'Everything that must be ready on the day.',
    tasks: [
      t('ros', 'Run-of-show and materials', 'PA', 2),
      t('av', 'Tech and AV check', 'MM', 1, ['ros']),
      t('run', 'Run the event', 'PM', 1, ['av']),
    ],
  },
  {
    id: 'wf-evt-wrap', name: 'Event wrap-up', version: '2026.12', goal: 'Close the loop and learn from it.',
    tasks: [
      t('thanks', 'Thank-you notes and certificates', 'PA', 2),
      t('survey', 'Feedback survey', 'LD', 2),
      t('report', 'Post-event report', 'PM', 2, ['survey']),
    ],
  },
  // ---- training ----
  {
    id: 'wf-trn-design', name: 'Training design', version: '2026.12', goal: 'Design and pilot a training session.',
    tasks: [
      t('needs', 'Needs analysis', 'LD', 3),
      t('outline', 'Objectives and outline', 'LD', 2, ['needs']),
      t('mat', 'Slides and materials', 'MM', 5, ['outline']),
      t('smer', 'SME review', 'SME', 3, ['outline']),
      t('pilot', 'Pilot run', 'LD', 1, ['mat', 'smer']),
      t('rev', 'Revisions after pilot', 'LD', 2, ['pilot']),
    ],
  },
  {
    id: 'wf-trn-deliver', name: 'Training delivery', version: '2026.12', goal: 'Run a session and measure it.',
    tasks: [
      t('logi', 'Logistics and invitations', 'PA', 2),
      t('prep', 'Facilitator preparation', 'LD', 2),
      t('run', 'Deliver the session', 'LD', 1, ['logi', 'prep']),
      t('eval', 'Evaluation and report', 'PM', 3, ['run']),
    ],
  },
  // ---- course / training run ----
  {
    id: 'wf-run-prep', name: 'Run preparation', version: '2026.12', goal: 'Get everything ready before the first day.',
    tasks: [
      t('roster', 'Confirm roster and schedule', 'PA', 2),
      t('shell', 'Open and check the Canvas section', 'PA', 1, ['roster']),
      t('brief', 'Brief facilitators and TAs', 'LD', 2, ['roster']),
      t('comms', 'Send welcome communications', 'PA', 1, ['shell']),
    ],
  },
  {
    id: 'wf-run-deliver', name: 'Delivery and support', version: '2026.12', goal: 'Run it and look after the learners.',
    tasks: [
      t('run', 'Facilitate the course or sessions', 'LD', 5),
      t('support', 'Learner support and monitoring', 'PA', 5),
      t('pulse', 'Mid-run pulse check', 'LD', 1, ['run']),
    ],
  },
  {
    id: 'wf-run-close', name: 'Run wrap-up', version: '2026.12', goal: 'Close out and learn from it.',
    tasks: [
      t('grades', 'Finalize grades and certificates', 'PA', 3),
      t('eval', 'Collect and analyze evaluation', 'LD', 3),
      t('report', 'Report and lessons learned', 'PM', 2, ['grades', 'eval']),
    ],
  },
  // ---- materials ----
  {
    id: 'wf-mat-draft', name: 'Draft and review', version: '2026.12', goal: 'Write it and get it checked.',
    tasks: [
      t('brief', 'Define audience and learning goal', 'LD', 1),
      t('draft', 'Write the draft', 'LD', 4, ['brief']),
      t('sme', 'SME review', 'SME', 3, ['draft']),
      t('rev', 'Revise from feedback', 'LD', 2, ['sme']),
    ],
  },
  {
    id: 'wf-mat-produce', name: 'Design and production', version: '2026.12', goal: 'Turn the draft into the finished material.',
    tasks: [
      t('layout', 'Layout and visual design', 'MM', 4),
      t('assets', 'Create graphics, audio or video', 'MM', 4, ['layout']),
      t('qa', 'Accessibility and quality check', 'PA', 2, ['assets']),
    ],
  },
  {
    id: 'wf-mat-publish', name: 'Finalize and publish', version: '2026.12', goal: 'Approve it and put it where people can use it.',
    tasks: [
      t('approve', 'Final approval', 'PM', 1),
      t('publish', 'Publish and share the link', 'PA', 1, ['approve']),
    ],
  },
];

const mi = (id, workflow, title, extra = {}) => ({ id, workflow, title, ...extra });

export const MODULE_TEMPLATES = [
  { id: 'mt-setup', name: 'Course setup', version: '2026.12', description: 'Blueprint and Canvas shell.',
    items: [mi('bp', 'wf-blueprint', 'Course Blueprint'), mi('shell', 'wf-shell', 'Canvas Shell', { after: ['bp'] })] },
  { id: 'mt-module', name: 'Course module', version: '2026.12', description: 'Canvas build for one module, plus its videos.',
    items: [mi('build', 'wf-module', 'Module {m} on Canvas'),
      mi('video', 'wf-video', 'Module {m} · Video {n}', { repeat: { label: 'Videos in each module', default: 1, max: 10 }, stagger: 2 })] },
  { id: 'mt-module-lite', name: 'Course module (no video)', version: '2026.12', description: 'Canvas build for one module.',
    items: [mi('build', 'wf-module', 'Module {m} on Canvas')] },
  { id: 'mt-turnover', name: 'Final review and turnover', version: '2026.12', description: 'The last step once every module is done.',
    items: [mi('to', 'wf-turnover', 'Final Review and Turnover')] },
  { id: 'mt-evt-plan', name: 'Event planning', version: '2026.12', description: '', items: [mi('x', 'wf-evt-plan', 'Event planning')] },
  { id: 'mt-evt-promo', name: 'Promotion and registration', version: '2026.12', description: '', items: [mi('x', 'wf-evt-promo', 'Promotion and registration')] },
  { id: 'mt-evt-day', name: 'Event day', version: '2026.12', description: '', items: [mi('x', 'wf-evt-day', 'Event day')] },
  { id: 'mt-evt-wrap', name: 'Event wrap-up', version: '2026.12', description: '', items: [mi('x', 'wf-evt-wrap', 'Event wrap-up')] },
  { id: 'mt-trn-design', name: 'Training design', version: '2026.12', description: '', items: [mi('x', 'wf-trn-design', 'Training design')] },
  { id: 'mt-trn-session', name: 'Training session', version: '2026.12', description: '', items: [mi('x', 'wf-trn-deliver', 'Session {m}')] },
  { id: 'mt-run-prep', name: 'Run preparation', version: '2026.12', description: '', items: [mi('x', 'wf-run-prep', 'Run preparation')] },
  { id: 'mt-run-deliver', name: 'Delivery', version: '2026.12', description: '', items: [mi('x', 'wf-run-deliver', 'Delivery and support')] },
  { id: 'mt-run-close', name: 'Wrap-up', version: '2026.12', description: '', items: [mi('x', 'wf-run-close', 'Run wrap-up')] },
  { id: 'mt-mat-item', name: 'One material', version: '2026.12', description: 'Draft, produce and publish one piece of material.',
    items: [mi('d', 'wf-mat-draft', 'Material {m} · Draft and review'), mi('p', 'wf-mat-produce', 'Material {m} · Design and production', { after: ['d'] }), mi('f', 'wf-mat-publish', 'Material {m} · Finalize and publish', { after: ['p'] })] },
];

const pi = (id, module, title, extra = {}) => ({ id, module, title, ...extra });

export const PROJECT_TEMPLATES = [
  {
    id: 'pt-standard', kind: 'Course Development', name: 'Standard online course', version: '2026.12',
    description: 'Setup, modules with videos, and turnover.',
    items: [
      pi('setup', 'mt-setup', 'Course setup'),
      pi('modules', 'mt-module', 'Module {n}', { after: ['setup'], repeat: { label: 'Modules', default: 6, max: 20 }, stagger: 3 }),
      pi('turnover', 'mt-turnover', 'Final review and turnover', { after: ['modules'] }),
    ],
  },
  {
    id: 'pt-short', kind: 'Course Development', name: 'Short course', version: '2026.12',
    description: 'A lighter course: setup, a few modules and turnover. No videos.',
    items: [
      pi('setup', 'mt-setup', 'Course setup'),
      pi('modules', 'mt-module-lite', 'Module {n}', { after: ['setup'], repeat: { label: 'Modules', default: 4, max: 12 }, stagger: 2 }),
      pi('turnover', 'mt-turnover', 'Final review and turnover', { after: ['modules'] }),
    ],
  },
  {
    id: 'pt-event', kind: 'Course / Training Run', name: 'Event', version: '2026.12',
    description: 'Plan, promote, run and wrap up a one-off event.',
    items: [
      pi('plan', 'mt-evt-plan', 'Event planning'),
      pi('promo', 'mt-evt-promo', 'Promotion and registration', { after: ['plan'] }),
      pi('day', 'mt-evt-day', 'Event day', { after: ['plan', 'promo'] }),
      pi('wrap', 'mt-evt-wrap', 'Event wrap-up', { after: ['day'] }),
    ],
  },
  {
    id: 'pt-training', kind: 'Course / Training Run', name: 'Training program', version: '2026.12',
    description: 'Design a training, then deliver one or more sessions.',
    items: [
      pi('design', 'mt-trn-design', 'Training design'),
      pi('deliver', 'mt-trn-session', 'Session {n}', { after: ['design'], repeat: { label: 'Sessions', default: 2, max: 20 }, stagger: 5 }),
    ],
  },
  {
    id: 'pt-run', kind: 'Course / Training Run', name: 'Course or training run', version: '2026.12',
    description: 'Prepare, deliver and wrap up one run of a course or training.',
    items: [
      pi('prep', 'mt-run-prep', 'Run preparation'),
      pi('deliver', 'mt-run-deliver', 'Delivery', { after: ['prep'] }),
      pi('close', 'mt-run-close', 'Wrap-up', { after: ['deliver'] }),
    ],
  },
  {
    id: 'pt-materials', kind: 'Materials Development', name: 'Materials development', version: '2026.12',
    description: 'Draft, produce and publish one or more pieces of material.',
    items: [pi('mat', 'mt-mat-item', 'Material {n}', { repeat: { label: 'Number of materials', default: 1, max: 20 }, stagger: 3 })],
  },
];

export const BLANK_TEMPLATE = { id: 'blank', kind: 'Other', name: 'Blank project', description: 'Start empty and add your own structure and tasks.', items: [] };

/** Keep dependencies valid: a task may only wait for tasks listed ABOVE it. This also makes loops impossible. */
export function normalizeWorkflow(w) {
  const keys = w.tasks.map((x) => x.key);
  return {
    ...w,
    tasks: w.tasks.map((x, i) => ({ ...x, workDays: Math.max(0, Number(x.workDays) || 0), dependsOn: (x.dependsOn || []).filter((k) => keys.indexOf(k) > -1 && keys.indexOf(k) < i) })),
  };
}

/** Same rule one level up: an item may only start after items listed ABOVE it. Used for both projects and modules. */
export function normalizeItems(p) {
  const ids = p.items.map((x) => x.id);
  return {
    ...p,
    items: p.items.map((x, i) => ({ ...x, after: (x.after || []).filter((a) => ids.indexOf(a) > -1 && ids.indexOf(a) < i) })),
  };
}
export const normalizeProjectTemplate = normalizeItems;
export const normalizeModuleTemplate = normalizeItems;

/**
 * Tasks are boxes too. A milestone's task keeps its fields inline (so projects never need a lookup) plus `ref`,
 * the id of its task template. Saving a task template pushes the new fields to every milestone that references it.
 * This gives every task without a ref its own task template (used by seed data, old saves and duplicates).
 */
export function withTaskTemplates(workflows, taskTemplates = [], idFn = (w, t) => `tt-${w.id}-${t.key}`) {
  const out = [...taskTemplates];
  const wfs = workflows.map((w) => ({
    ...w,
    tasks: w.tasks.map((t) => {
      if (t.ref) return t;
      const ref = idFn(w, t);
      out.push({ id: ref, name: t.title, role: t.role, workDays: t.workDays, driveTemplate: t.driveTemplate || '', version: w.version || '' });
      return { ...t, ref };
    }),
  }));
  return { workflows: wfs, taskTemplates: out };
}
/** Use each task template's current fields for tasks that reference one (so a private milestone never goes stale). */
export function resolveTaskRefs(workflows, taskTemplates = []) {
  const by = new Map(taskTemplates.map((t) => [t.id, t]));
  return workflows.map((w) => ({ ...w, tasks: w.tasks.map((t) => { const n = t.ref && by.get(t.ref); return n ? { ...t, title: n.name, role: n.role, workDays: n.workDays, driveTemplate: n.driveTemplate || '' } : t; }) }));
}
export const taskFields = (t) => ({ name: t.title, role: t.role, workDays: Number(t.workDays) || 0, driveTemplate: t.driveTemplate || '' });

/** Which boxes use this one? Used to warn "Used in 3 templates" and to block deleting a box that is in use. */
export const usedBy = {
  task: (id, workflows) => workflows.filter((w) => w.tasks.some((t) => t.ref === id)),
  workflow: (id, moduleTemplates) => moduleTemplates.filter((m) => m.items.some((i) => i.workflow === id)),
  module: (id, projectTemplates) => projectTemplates.filter((p) => p.items.some((i) => i.module === id)),
};

/** Roles used by the tasks a project template will create (so the form only asks about relevant roles). */
export function rolesInTemplate(projectTpl, moduleTemplates, workflows) {
  const roles = new Set();
  projectTpl.items.forEach((it) => moduleTemplates.find((m) => m.id === it.module)?.items.forEach((mi2) =>
    workflows.find((w) => w.id === mi2.workflow)?.tasks.forEach((tk) => { if (tk.role) roles.add(tk.role); })));
  return [...roles];
}
