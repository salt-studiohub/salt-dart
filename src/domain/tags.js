// Tags in chat: a message can point at a course (project), a milestone or a task.
//   message.ref = { type: 'project' | 'milestone' | 'task', id, projectId, label }
// The label is a snapshot for when the item is later removed; while it exists the live name is shown.

export const REF_TYPES = ['project', 'milestone', 'task'];
const live = (x) => !!x && !x.deleted;
const clip = (s, n = 120) => String(s || '').slice(0, n);

const msTitle = (m) => (m.moduleTitle && !String(m.title).startsWith(m.moduleTitle) ? `${m.moduleTitle} · ${m.title}` : m.title);
const head = (p) => p?.code || p?.name || '';

/** Build a ref from the live data, or null when the item is gone. */
export function makeRef(state, type, id) {
  if (type === 'project') {
    const p = state.projects.find((x) => x.id === id);
    return live(p) ? { type, id, projectId: id, label: clip(p.name) } : null;
  }
  if (type === 'milestone') {
    const m = state.milestones.find((x) => x.id === id);
    if (!live(m)) return null;
    const p = state.projects.find((x) => x.id === m.projectId);
    return { type, id, projectId: m.projectId, label: clip([head(p), msTitle(m)].filter(Boolean).join(' › ')) };
  }
  if (type === 'task') {
    const t = state.tasks.find((x) => x.id === id);
    if (!live(t)) return null;
    const p = state.projects.find((x) => x.id === t.projectId);
    return { type, id, projectId: t.projectId || null, label: clip([head(p), t.title].filter(Boolean).join(' › ')) };
  }
  return null;
}

/** What gets stored on a message: only known fields, only known types. */
export function sanitizeRef(ref) {
  if (!ref || !REF_TYPES.includes(ref.type) || typeof ref.id !== 'string' || !ref.id) return null;
  return { type: ref.type, id: ref.id, projectId: typeof ref.projectId === 'string' ? ref.projectId : null, label: clip(ref.label) };
}

export const goHref = (ref) => `#/go/${ref.type}/${encodeURIComponent(ref.id)}`;

/** Where does a go-link lead? The live ref (with today's name), or null if the item no longer exists. */
export const resolveRef = (state, ref) => (ref ? makeRef(state, ref.type, ref.id) : null);

/** Search for the picker. No text: the courses. With text: courses, milestones and tasks that match, courses first. */
export function searchRefs(state, query, limit = 20) {
  const q = String(query || '').trim().toLowerCase();
  const projects = state.projects.filter(live);
  const pOf = (id) => projects.find((p) => p.id === id);
  const out = [];
  projects.forEach((p) => {
    if (!q || `${p.name} ${p.code || ''}`.toLowerCase().includes(q)) out.push({ type: 'project', id: p.id, title: p.name, sub: [p.code, p.kind].filter(Boolean).join(' · ') });
  });
  if (q) {
    state.milestones.filter((m) => live(m) && pOf(m.projectId) && `${msTitle(m)}`.toLowerCase().includes(q))
      .forEach((m) => out.push({ type: 'milestone', id: m.id, title: msTitle(m), sub: head(pOf(m.projectId)) }));
    state.tasks.filter((t) => live(t) && t.title.toLowerCase().includes(q) && (!t.projectId || pOf(t.projectId)))
      .forEach((t) => {
        const ms = state.milestones.find((m) => m.id === t.milestoneId);
        out.push({ type: 'task', id: t.id, title: t.title, sub: [head(pOf(t.projectId)), ms && msTitle(ms)].filter(Boolean).join(' › ') || 'Standalone task' });
      });
  }
  // Cap each kind so a broad search still shows a mix of courses, milestones and tasks.
  const per = q ? Math.ceil(limit / 3) : limit, seen = {};
  return out.filter((r) => (seen[r.type] = (seen[r.type] || 0) + 1) <= per).slice(0, limit);
}
