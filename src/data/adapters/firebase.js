// Firebase adapter: NOT built yet. This file is the contract the real adapter will fulfil.
//
// It must provide exactly the same methods as adapters/memory.js:
//
//   getState()            -> cached snapshot { users, projects, milestones, tasks, notifications, activity, settings, meta }
//   subscribe(fn)         -> onSnapshot listeners; call fn(state) on every change
//   put(collection, docs) -> setDoc for each doc
//   batch({col: docs})    -> writeBatch (atomic; used for date cascades and project creation)
//   remove / restore      -> set or clear the `deleted` field (soft delete)
//   purge                 -> deleteDoc (admin only; enforced by firestore.rules)
//   saveSettings / saveMeta
//   exportAll / importAll -> used by the Admin screen and by scripts/backup.mjs
//
// Firestore layout (flat collections, queried by field, which keeps reads cheap):
//
//   users/{email}          the document id IS the lowercased email: that is the allowlist
//   projects/{id}
//   milestones/{id}        projectId
//   tasks/{id}             projectId, milestoneId, assigneeId, dependsOn[], status, start, due, ...
//   notifications/{id}     userId, read, emailed
//   activity/{id}          projectId
//   settings/main          { schedule: { workweek, holidays } }
//   costs/{projectId}       reserved: PM-only, added later
//
// To stay inside the free quota, the real adapter subscribes per screen
// (e.g. tasks where assigneeId == me, or where projectId == this project) instead of listening to everything.

export function createFirebaseAdapter() {
  throw new Error('The Firebase adapter is not implemented in the prototype. See src/data/adapters/firebase.js');
}
