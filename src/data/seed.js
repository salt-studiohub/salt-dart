import { withTaskTemplates } from '../domain/templates.js';
// Demo data for the offline prototype. Everything here is fictional.
// Real data comes from Firestore (see adapters/firebase.js); the real admin email
// is set up with scripts/bootstrap-admin.mjs, never stored in this repository.

import { addDays, today, nextWorkday, workdaysBetween } from '../domain/dates.js';
import { instantiateProject } from '../domain/instantiate.js';
import { applyPatches, scheduleProject } from '../domain/scheduling.js';
import { DEFAULT_ROLES, MODULE_TEMPLATES, PROJECT_TEMPLATES, WORKFLOWS } from '../domain/templates.js';
import { isFinished, isReady, indexById } from '../domain/tasks.js';

const PEOPLE = [
  ['mara', 'Mara Santos', 'PM', 'admin'],
  ['jo', 'Jo Reyes', 'PM', 'pm'],
  ['ina', 'Ina Cruz', 'LD', 'member'],
  ['paolo', 'Paolo Lim', 'LD', 'member'],
  ['tess', 'Tess Navarro', 'LD', 'member'],
  ['rico', 'Rico Dela Cruz', 'MM', 'member'],
  ['bea', 'Bea Tan', 'MM', 'member'],
  ['luis', 'Luis Ramos', 'MM', 'member'],
  ['kai', 'Kai Mendoza', 'PA', 'member'],
  ['drv', 'Dr. Vega', 'SME', 'member'],
  ['drc', 'Dr. Castillo', 'SME', 'member'],
  ['drp', 'Dr. Pineda', 'SME', 'member'],
];

export const buildSeedUsers = () =>
  PEOPLE.map(([id, name, roleType, permission]) => ({ id, name, roleType, permission, email: `${id}@example.org`, active: true }));

const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function buildSeed() {
  const t0 = today();
  const year = new Date().getFullYear();
  const settings = {
    schedule: { workweek: [1, 2, 3, 4, 5], holidays: [`${year}-12-25`, `${year + 1}-01-01`] },
    roles: JSON.parse(JSON.stringify(DEFAULT_ROLES)),
  };
  const state = {
    users: buildSeedUsers(),
    ...(() => { const d = withTaskTemplates(JSON.parse(JSON.stringify(WORKFLOWS))); return { workflows: d.workflows, taskTemplates: d.taskTemplates }; })(),
    moduleTemplates: JSON.parse(JSON.stringify(MODULE_TEMPLATES)),
    projectTemplates: JSON.parse(JSON.stringify(PROJECT_TEMPLATES)),
    projects: [], milestones: [], tasks: [], notifications: [], activity: [], messages: [], groups: [],
    settings,
    meta: { lastBackupAt: Date.now() - 1000 * 60 * 60 * 9, lastBackupOk: true },
  };

  const team = { LD: 'ina', MM: 'rico', SME: 'drv', PA: 'kai', PM: 'jo' };
  const defs = [
    { id: 'p1', code: 'EDUC 201', name: 'Foundations of Learning', startOffset: -62, tpl: 'pt-standard', counts: { modules: 6 }, roleMap: team },
    { id: 'p2', code: 'EDUC 229', name: 'Digital Pedagogy', startOffset: -40, tpl: 'pt-standard', counts: { modules: 4 }, roleMap: { ...team, LD: 'paolo', MM: 'bea', SME: 'drc' } },
    { id: 'p3', code: 'GENAI 101', name: 'GenAI for Educators (short course)', startOffset: 10, tpl: 'pt-short', counts: { modules: 4 }, roleMap: { ...team, LD: 'tess', MM: 'luis', SME: 'drp', PM: 'mara' } },
    { id: 'p4', code: 'SUMMIT 27', name: 'Faculty Teaching Summit', startOffset: -12, tpl: 'pt-event', counts: {}, roleMap: { PM: 'mara', PA: 'kai', MM: 'bea', LD: 'ina', SME: 'drc' } },
    { id: 'p5', code: 'ONBOARD', name: 'New Faculty Onboarding Training', startOffset: -20, tpl: 'pt-training', counts: { deliver: 3 }, roleMap: { LD: 'paolo', MM: 'luis', SME: 'drv', PA: 'kai', PM: 'jo' } },
  ];

  for (const d of defs) {
    const projectTpl = state.projectTemplates.find((c) => c.id === d.tpl);
    const project = {
      id: d.id, code: d.code, name: d.name, kind: projectTpl.kind,
      startDate: nextWorkday(addDays(t0, d.startOffset), settings.schedule),
      templateId: d.tpl, roleMap: d.roleMap, status: 'active',
    };
    let n = 0;
    const { milestones, tasks } = instantiateProject({
      projectTpl, moduleTemplates: state.moduleTemplates, workflows: state.workflows, taskTemplates: state.taskTemplates, project, counts: d.counts, roleMap: d.roleMap,
      schedule: settings.schedule, idFn: (p) => `${p}_${d.id}_${(n++).toString(36)}`,
    });
    tasks.forEach((t) => (t.createdBy = 'mara'));
    state.projects.push(project);
    state.milestones.push(...milestones);
    state.tasks.push(...simulateProgress(tasks, milestones, settings.schedule, t0));
  }

  // Standalone tasks: no project. Some personal, some handed out by a supervisor.
  const solo = [
    ['s1', 'Review accessibility guidelines draft', 'ina', 'jo', 0, 2],
    ['s2', 'Update my portfolio of samples', 'ina', 'ina', -1, 6],
    ['s3', 'Reconcile snack receipts from last shoot', 'kai', 'mara', -4, -1],
    ['s4', 'Back up raw footage drives', 'rico', 'rico', 0, 1],
    ['s5', 'Draft Q1 training calendar', 'jo', 'jo', 1, 9],
  ];
  solo.forEach(([id, title, who, by, s, d]) => {
    const start = addDays(t0, s);
    const due = addDays(t0, d);
    state.tasks.push({
      id, projectId: null, milestoneId: null, title, role: state.users.find((u) => u.id === who).roleType, assigneeId: who,
      workDays: Math.max(workdaysBetween(start, due, settings.schedule), 1), dependsOn: [], status: id === 's4' ? 'inprogress' : 'todo',
      actualStart: id === 's4' ? start : undefined, order: 0, link: '', note: '', driveTemplate: '', start, due, baseStart: start, baseDue: due, createdBy: by,
    });
  });

  // A few notifications so the bell isn't empty on first open.
  const byId = indexById(state.tasks);
  const ready = state.tasks.filter((t) => t.projectId && t.status === 'todo' && t.assigneeId && isReady(t, byId));
  const seen = {};
  ready.forEach((t) => {
    seen[t.assigneeId] = (seen[t.assigneeId] || 0) + 1;
    if (seen[t.assigneeId] > 2) return;
    const project = state.projects.find((c) => c.id === t.projectId);
    state.notifications.push({
      id: `n_seed_${t.id}`, userId: t.assigneeId, type: 'ready', taskId: t.id, projectId: t.projectId,
      text: `Your turn: “${t.title}” in ${project.code} is ready. Due ${t.due}.`,
      createdAt: Date.now() - seen[t.assigneeId] * 3600e3, read: false, emailed: true,
    });
  });
  state.notifications.push({
    id: 'n_seed_s1', userId: 'ina', type: 'assigned', taskId: 's1', projectId: null,
    text: 'Jo Reyes assigned you “Review accessibility guidelines draft”.', createdAt: Date.now() - 2 * 3600e3, read: false, emailed: true,
  });
  // A little chatter so People feels alive on first open.
  const HOUR = 3600e3;
  const chat = [
    ['jo', 'ina', '🚀', "Module 3 videos are in. You're up!", 5, false],
    ['ina', 'jo', '🙌', 'On it. Will have the review by Friday.', 4.5, true],
    ['rico', 'ina', '🎬', 'Rough cut of Video 2 is on Drive. Be gentle 😅', 26, true],
    ['ina', 'rico', '🔥', 'Loved the opening. Tiny trim at 0:40?', 25, true],
    ['mara', 'kai', '☕', 'Coffee on me after the summit logistics wrap-up.', 3, false],
    ['kai', 'mara', '🙏', 'Deal. Venue confirmation is in!', 2, false],
    ['mara', 'jo', '🎉', 'EDUC 201 is at 82%. Nice steering, Jo.', 50, true],
  ];
  chat.forEach(([f, t, , text, hrs, read], i) => {
    state.messages.push({ id: `m_seed_${i}`, fromId: f, toId: t, text, createdAt: Date.now() - hrs * HOUR, read });
  });
  // One group so the feature is visible on first open.
  state.groups.push({ id: 'g_seed_1', name: 'EDUC 201 crew', memberIds: ['jo', 'ina', 'rico', 'drv', 'kai'], createdBy: 'jo', createdAt: Date.now() - 60 * HOUR });
  [['jo', 'Standup notes are in the project page. Shout if you are blocked.', 30, ['jo', 'ina', 'rico', 'drv', 'kai']],
   ['rico', 'Video 3 rough cut tomorrow 🎬', 6, ['rico', 'jo', 'kai']],
   ['ina', 'Thanks Rico! Reviewing as soon as it lands 🙌', 5, ['ina', 'jo', 'rico', 'kai']]]
    .forEach(([f, text, hrs, readBy], i) => state.messages.push({ id: `m_seed_g${i}`, groupId: 'g_seed_1', fromId: f, text, createdAt: Date.now() - hrs * HOUR, readBy }));
  return state;
}

/**
 * Move a freshly generated project forward in time so the demo looks lived-in:
 * tasks whose due date has passed are done (some a little late), the ready ones are in progress.
 * Goes through the real scheduler, so the cascade is exercised.
 */
function simulateProgress(tasks, milestones, schedule, t0) {
  let cur = tasks;
  for (let guard = 0; guard < 2000; guard++) {
    cur = applyPatches(cur, scheduleProject({ tasks: cur, milestones }, schedule, t0));
    const byId = indexById(cur);
    const next = cur
      .filter((t) => !isFinished(t) && isReady(t, byId) && t.due < addDays(t0, -2))
      .sort((a, b) => (a.due < b.due ? -1 : 1))[0];
    if (!next) break;
    const late = [-1, 0, 0, 1, 1, 2, 4][hash(next.id) % 7];
    let done = addDays(next.due, late);
    if (done > t0) done = t0;
    if (done < next.start) done = next.start;
    cur = cur.map((t) => (t.id === next.id ? { ...t, status: 'done', completedDate: done, actualStart: next.start } : t));
  }
  const byId = indexById(cur);
  return cur.map((t) =>
    !isFinished(t) && isReady(t, byId) && t.start <= t0 ? { ...t, status: 'inprogress', actualStart: t.start } : t,
  );
}
