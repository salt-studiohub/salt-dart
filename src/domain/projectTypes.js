// The three kinds of project. The type decides the shape:
//   Course Development      Modules > Milestones > Tasks
//   Course / Training Run   Milestones > Tasks
//   Materials Development   Milestones > Tasks
export const PROJECT_TYPES = [
  { id: 'course-dev', label: 'Course Development', modules: true, icon: 'layers', desc: 'Build a course. Work is grouped into modules; each module has milestones, and each milestone has tasks.' },
  { id: 'course-run', label: 'Course / Training Run', modules: false, icon: 'play', desc: 'Run a course, training or event. Milestones and tasks only.' },
  { id: 'materials', label: 'Materials Development', modules: false, icon: 'book', desc: 'Produce guides, handouts, videos or other materials. Milestones and tasks only.' },
];
export const typeById = (id) => PROJECT_TYPES.find((t) => t.id === id) || null;

/** Older data used loose kinds ("Course", "Event", "Training"). Map them to a type; unknown kinds have no type. */
export function typeOfKind(kind) {
  const k = String(kind || '').trim().toLowerCase();
  const exact = PROJECT_TYPES.find((t) => t.label.toLowerCase() === k);
  if (exact) return exact.id;
  if (k === 'course') return 'course-dev';
  if (['event', 'training', 'workshop', 'run'].includes(k)) return 'course-run';
  if (k === 'materials') return 'materials';
  return null;
}

/** A project's type: set explicitly, else from its kind, else from its shape (milestones inside modules = course development). */
export function typeOfProject(project, milestones = []) {
  return project.type || typeOfKind(project.kind) || (milestones.some((m) => m.projectId === project.id && m.moduleId && m.moduleTitle) ? 'course-dev' : 'course-run');
}
export const usesModules = (project, milestones) => !!typeById(typeOfProject(project, milestones))?.modules;
