import { MODULE_TEMPLATES, PROJECT_TEMPLATES, WORKFLOWS, withTaskTemplates } from '../../domain/templates.js';
// Prototype adapter: keeps everything in this browser's localStorage.
// It implements the same interface as the Firebase adapter, so the rest of the app
// never knows (or cares where) the data lives. See docs/ARCHITECTURE.md.

import { buildSeed } from '../seed.js';

const KEY = 'dart-proto-v3';
const COLLECTIONS = ['users', 'projects', 'milestones', 'tasks', 'notifications', 'activity', 'groups', 'workflows', 'taskTemplates', 'moduleTemplates', 'projectTemplates', 'messages'];

export function createMemoryAdapter() {
  let state = load();
  const subs = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        COLLECTIONS.forEach((c) => { if (!saved[c]) saved[c] = c === 'messages' ? buildSeed().messages : []; }); // older saves lack new collections
        { // starter templates added in later versions appear for existing saves too
          const clone = (x) => JSON.parse(JSON.stringify(x));
          const newWf = WORKFLOWS.filter((w) => !saved.workflows.some((x) => x.id === w.id));
          if (newWf.length) { const d = withTaskTemplates(clone(newWf), saved.taskTemplates); saved.workflows.push(...d.workflows); saved.taskTemplates = d.taskTemplates; }
          saved.moduleTemplates.push(...clone(MODULE_TEMPLATES.filter((m) => !saved.moduleTemplates.some((x) => x.id === m.id))));
          saved.projectTemplates.push(...clone(PROJECT_TEMPLATES.filter((p) => !saved.projectTemplates.some((x) => x.id === p.id))));
        }
        if (!saved.taskTemplates.length) { const d = withTaskTemplates(saved.workflows); saved.workflows = d.workflows; saved.taskTemplates = d.taskTemplates; }
        return saved;
      }
    } catch {
      /* fall through to fresh seed */
    }
    return buildSeed();
  }
  function commit() {
    localStorage.setItem(KEY, JSON.stringify(state));
    subs.forEach((fn) => fn(state));
  }
  const upsert = (collection, docs) => {
    const list = state[collection];
    for (const doc of docs) {
      const i = list.findIndex((d) => d.id === doc.id);
      if (i >= 0) list[i] = doc;
      else list.push(doc);
    }
  };

  return {
    name: 'memory (offline prototype)',
    calFeed: {
      async get(userId) { return localStorage.getItem(`dart.calfeed.${userId}`); },
      async set(userId, token) { if (token) localStorage.setItem(`dart.calfeed.${userId}`, token); else localStorage.removeItem(`dart.calfeed.${userId}`); },
    },

    /**
     * Current snapshot. `workflows` and `projectTemplates` hide trashed ones; the `all*` versions
     * include them (for the Trash screen). The Firebase adapter returns a cached snapshot kept live by listeners.
     */
    getState: () => ({
      ...state,
      workflows: state.workflows.filter((w) => !w.deleted),
      taskTemplates: state.taskTemplates.filter((w) => !w.deleted),
      allTaskTemplates: state.taskTemplates,
      moduleTemplates: state.moduleTemplates.filter((w) => !w.deleted),
      projectTemplates: state.projectTemplates.filter((w) => !w.deleted),
      allModuleTemplates: state.moduleTemplates,
      allWorkflows: state.workflows,
      allProjectTemplates: state.projectTemplates,
    }),
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },

    /** Create or replace documents. */
    async put(collection, docs) {
      upsert(collection, docs);
      commit();
    },
    /** Several writes at once, all-or-nothing in Firestore (batched write). */
    async batch(ops) {
      for (const [collection, docs] of Object.entries(ops)) upsert(collection, docs);
      commit();
    },
    /** Change only the listed fields of existing documents: { collection: [{ id, field: value }] }. */
    async patch(ops) {
      for (const [collection, changes] of Object.entries(ops)) {
        for (const { id, ...fields } of changes) { const d = state[collection].find((x) => x.id === id); if (d) Object.assign(d, fields); }
      }
      commit();
    },
    /** Soft delete: the document stays, marked as deleted. Nothing is lost. */
    async remove(collection, id, byUserId) {
      const d = state[collection].find((x) => x.id === id);
      if (d) d.deleted = { at: Date.now(), by: byUserId };
      commit();
    },
    async restore(collection, id) {
      const d = state[collection].find((x) => x.id === id);
      if (d) delete d.deleted;
      commit();
    },
    /** Permanent delete. Only reachable from the admin Trash screen. */
    async purge(collection, id) {
      state[collection] = state[collection].filter((x) => x.id !== id);
      commit();
    },

    async saveSettings(settings) {
      state.settings = settings;
      commit();
    },
    async saveMeta(meta) {
      state.meta = { ...state.meta, ...meta };
      commit();
    },

    // ---- backup / restore ----
    exportAll() {
      const out = { exportedAt: new Date().toISOString(), schemaVersion: 3, settings: state.settings };
      COLLECTIONS.forEach((c) => (out[c] = state[c]));
      return out;
    },
    async importAll(json) {
      if (!json || json.schemaVersion !== 3) throw new Error('This is not a DART backup file.');
      const next = { ...state, settings: json.settings };
      COLLECTIONS.forEach((c) => (next[c] = json[c] || []));
      if (!next.taskTemplates.length) { const d = withTaskTemplates(next.workflows); next.workflows = d.workflows; next.taskTemplates = d.taskTemplates; }
      state = next;
      commit();
    },
    async reset() {
      state = buildSeed();
      commit();
    },
  };
}
