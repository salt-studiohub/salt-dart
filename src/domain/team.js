// A project's team: who is on it, in which role. The FIRST person listed for a role is that role's default:
// tasks of that role go to them unless someone overrides a task by hand.
// (roleMap, { LD: userId }, is kept in sync as "the default per role" for older code and the projects list.)

/** The team as a list of { role, userId }. Older projects only have roleMap. */
export const teamOf = (p) => (p.team || Object.entries(p.roleMap || {}).map(([role, userId]) => ({ role, userId }))).filter((m) => m.userId && m.role);

export function cleanTeam(list) {
  const seen = new Set();
  return list.filter((m) => m.userId && m.role && !seen.has(`${m.role}|${m.userId}`) && seen.add(`${m.role}|${m.userId}`)).map((m) => ({ role: m.role, userId: m.userId }));
}

export function roleMapOf(team) {
  const map = {};
  team.forEach((m) => { if (!map[m.role]) map[m.role] = m.userId; });
  return map;
}

/**
 * What a team edit does to open tasks. Only tasks that belonged to the old arrangement move:
 *   - unassigned tasks of a role that now has a default person
 *   - tasks held by someone who was taken off that role (they go to the role's new default, or become unassigned)
 * A task you assigned to someone by hand stays with them.
 */
export function teamChanges(oldTeam, newTeam, openTasks) {
  const map = roleMapOf(newTeam);
  const wasOn = (role, id) => oldTeam.some((m) => m.role === role && m.userId === id);
  const isOn = (role, id) => newTeam.some((m) => m.role === role && m.userId === id);
  const moves = [];
  openTasks.forEach((t) => {
    if (!t.role) return;
    const target = map[t.role] || null;
    if (!t.assigneeId) { if (target) moves.push({ task: t, to: target }); return; }
    if (wasOn(t.role, t.assigneeId) && !isOn(t.role, t.assigneeId) && target !== t.assigneeId) moves.push({ task: t, to: target });
  });
  return moves;
}

/** The PM role on a project's team grants management of that project (and only that project). */
export const isProjectPM = (project, userId) => !!project && teamOf(project).some((m) => m.role === 'PM' && m.userId === userId);
