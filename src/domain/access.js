// Who can see and change a template?
//
// Anyone active can create templates. A template is either private (only its creator sees it) or shared
// with the team. Boxes without an owner (the starter set) are team boxes that managers maintain.
//   see:  team boxes, and your own private ones
//   edit: you own it, or it is a team box and you are a PM/admin
//   share/unshare: only the owner

export const visibilityOf = (t) => t.visibility || 'team';
export const isPrivate = (t) => visibilityOf(t) === 'private';
const isManager = (me) => me.permission === 'admin' || me.permission === 'pm';

export const canSee = (t, me) => !isPrivate(t) || t.ownerId === me.id;
export const canEditTemplate = (t, me) => t.ownerId === me.id || (!isPrivate(t) && isManager(me));
export const canShare = (t, me) => !!t.ownerId && t.ownerId === me.id;
export const ownedBy = (me, visibility = 'private') => ({ ownerId: me.id, visibility });

const COLS = ['projectTemplates', 'moduleTemplates', 'workflows', 'taskTemplates'];
/** The state as one person may see it: team templates plus their own private ones. */
export function visibleState(state, me) {
  const out = { ...state };
  COLS.forEach((c) => { out[c] = (state[c] || []).filter((t) => canSee(t, me)); });
  return out;
}

/** Every box under this one (modules, milestones, tasks), as {kind,id} pairs. Used to share a whole tree at once. */
export function descendants(kind, id, state) {
  const out = [];
  const seen = new Set();
  const add = (k, i) => { const key = `${k}:${i}`; if (!seen.has(key)) { seen.add(key); out.push({ kind: k, id: i }); return true; } return false; };
  const wf = (wid) => {
    if (!add('workflows', wid)) return;
    state.workflows.find((w) => w.id === wid)?.tasks.forEach((t) => t.ref && add('taskTemplates', t.ref));
  };
  const mod = (mid) => {
    if (!add('moduleTemplates', mid)) return;
    state.moduleTemplates.find((m) => m.id === mid)?.items.forEach((i) => wf(i.workflow));
  };
  if (kind === 'projectTemplates') state.projectTemplates.find((p) => p.id === id)?.items.forEach((i) => mod(i.module));
  else if (kind === 'moduleTemplates') mod(id);
  else if (kind === 'workflows') wf(id);
  return out.filter((d) => !(d.kind === kind && d.id === id));
}

/** Team templates that use this box, i.e. what stops it from going private. */
export function teamParents(kind, id, state) {
  const team = (list) => list.filter((t) => !isPrivate(t));
  if (kind === 'taskTemplates') return team(state.workflows).filter((w) => w.tasks.some((t) => t.ref === id));
  if (kind === 'workflows') return team(state.moduleTemplates).filter((m) => m.items.some((i) => i.workflow === id));
  if (kind === 'moduleTemplates') return team(state.projectTemplates).filter((p) => p.items.some((i) => i.module === id));
  return [];
}
