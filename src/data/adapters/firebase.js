// Firebase adapter: same methods as adapters/memory.js, backed by Firestore + Google sign-in.
//
// Layout (flat collections): users/{lowercased email} is the allowlist; every other document is {collection}/{id};
// settings/main holds the working calendar and roles; settings/meta holds backup status. See firestore.rules.
//
// Reads are queries, not whole collections, because security rules are not filters:
// a query that could return something you may not read is rejected outright. So
//   templates   -> visibility == 'team'  plus  ownerId == me   (private boxes are only mine)
//   notifications -> userId == me;  groups -> memberIds contains me;  messages -> from me, to me, or one query per group
//   activity    -> only for PMs and admins
import {
  collection, doc, getDoc, setDoc, deleteDoc, writeBatch, onSnapshot, query, where,
} from 'firebase/firestore';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { getFirebase } from '../../firebase.js';
import { buildSeed } from '../seed.js';
import { MODULE_TEMPLATES, PROJECT_TEMPLATES, WORKFLOWS, withTaskTemplates } from '../../domain/templates.js';

const ONLINE_MS = 150000; // a person counts as online if they pinged in the last 2.5 minutes (pings every minute)
const COLLECTIONS = ['users', 'projects', 'milestones', 'tasks', 'notifications', 'activity', 'groups', 'workflows', 'taskTemplates', 'moduleTemplates', 'projectTemplates', 'messages'];
const TEMPLATE_COLS = ['workflows', 'taskTemplates', 'moduleTemplates', 'projectTemplates'];
const clean = (o) => JSON.parse(JSON.stringify(o)); // Firestore rejects undefined
const idOf = (col, d) => (col === 'users' ? d.email.toLowerCase() : String(d.id));

export function createFirebaseAdapter() {
  const { auth, db } = getFirebase();
  const subs = new Set();
  const defaults = buildSeed().settings;

  let parts = {};          // `${collection}:${source}` -> docs, merged per collection
  let merged = {};         // collection -> docs
  let timers = [], onlineKey = '';
  let settings = defaults, meta = {};
  let authState = { ready: false, email: null, denied: false, usersLoaded: false };
  let unsubs = [], groupUnsubs = [];
  let started = false, seeded = false;
  const firstLoad = new Set();

  const resetData = () => { parts = {}; merged = { presence: [] }; COLLECTIONS.forEach((c) => (merged[c] = [])); settings = defaults; meta = {}; firstLoad.clear(); started = false; seeded = false; };
  resetData();

  let queued = false;
  const emit = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; subs.forEach((fn) => fn(snapshot())); }); };

  function setPart(col, source, docs) {
    parts[`${col}:${source}`] = docs;
    const seen = new Map();
    for (const [k, list] of Object.entries(parts)) if (k.startsWith(`${col}:`)) list.forEach((d) => seen.set(d.id, d));
    merged[col] = [...seen.values()];
  }
  function listen(q, col, source, onFirst) {
    unsubs.push(onSnapshot(q, (snap) => {
      setPart(col, source, snap.docs.map((d) => ({ ...d.data(), id: d.data().id ?? d.id })));
      firstLoad.add(`${col}:${source}`);
      onFirst?.();
      emit();
    }, (err) => console.error(`Firestore listener ${col}/${source}:`, err.code || err)));
  }

  const onlineIds = () => merged.presence.filter((p) => Date.now() - (p.lastSeen || 0) < ONLINE_MS).map((p) => p.id).sort();
  // Heartbeats change every minute for everyone, so only redraw when the *set* of online people changes.
  const refreshOnline = () => { const k = onlineIds().join(','); if (k !== onlineKey) { onlineKey = k; emit(); } };
  const stopTimers = () => { timers.forEach(clearInterval); timers = []; document.removeEventListener('visibilitychange', onVisible); };
  let myPresenceId = null;
  const beat = (lastSeen = Date.now()) => myPresenceId && setDoc(doc(db, 'presence', myPresenceId), { id: myPresenceId, lastSeen }).catch(() => {});
  function onVisible() { if (document.visibilityState === 'visible') beat(); }
  function startPresence(mine) {
    myPresenceId = mine.id;
    unsubs.push(onSnapshot(collection(db, 'presence'), (snap) => {
      setPart('presence', 'all', snap.docs.map((d) => ({ ...d.data(), id: d.data().id ?? d.id })));
      refreshOnline();
    }, () => { /* rules not updated yet: presence just stays empty */ }));
    beat();
    timers.push(setInterval(() => { if (document.visibilityState === 'visible') beat(); }, 60000));
    timers.push(setInterval(refreshOnline, 30000));
    document.addEventListener('visibilitychange', onVisible);
  }

  const me = () => merged.users.find((u) => u.email?.toLowerCase() === authState.email && u.active) || null;

  function startFor(email) {
    authState = { ready: true, email, denied: false, usersLoaded: false };
    unsubs.push(onSnapshot(collection(db, 'users'), (snap) => {
      setPart('users', 'all', snap.docs.map((d) => ({ ...d.data(), id: d.data().id ?? d.id })));
      authState.usersLoaded = true;
      const mine = me();
      if (!mine) { deny(); return; }
      if (!started) { started = true; startRest(mine); }
      emit();
    }, () => deny()));
  }
  function deny() { authState.denied = true; authState.usersLoaded = true; emit(); signOut(auth).catch(() => {}); }

  function startRest(mine) {
    const isManager = ['admin', 'pm'].includes(mine.permission);
    startPresence(mine);
    for (const col of ['projects', 'milestones', 'tasks']) listen(collection(db, col), col, 'all');
    for (const col of TEMPLATE_COLS) {
      listen(query(collection(db, col), where('visibility', '==', 'team')), col, 'team', maybeSeed);
      listen(query(collection(db, col), where('ownerId', '==', mine.id)), col, 'mine', maybeSeed);
    }
    listen(query(collection(db, 'notifications'), where('userId', '==', mine.id)), 'notifications', 'mine');
    if (isManager) listen(collection(db, 'activity'), 'activity', 'all');
    listen(query(collection(db, 'messages'), where('fromId', '==', mine.id)), 'messages', 'from');
    listen(query(collection(db, 'messages'), where('toId', '==', mine.id)), 'messages', 'to');
    unsubs.push(onSnapshot(query(collection(db, 'groups'), where('memberIds', 'array-contains', mine.id)), (snap) => {
      const groups = snap.docs.map((d) => ({ ...d.data(), id: d.data().id ?? d.id }));
      setPart('groups', 'mine', groups);
      groupUnsubs.forEach((f) => f()); groupUnsubs = [];
      Object.keys(parts).filter((k) => k.startsWith('messages:g_')).forEach((k) => delete parts[k]);
      for (const g of groups) {
        groupUnsubs.push(onSnapshot(query(collection(db, 'messages'), where('groupId', '==', g.id)), (ms) => {
          setPart('messages', `g_${g.id}`, ms.docs.map((d) => ({ ...d.data(), id: d.data().id ?? d.id })));
          emit();
        }, (err) => console.error('Firestore group messages:', err.code || err)));
      }
      emit();
    }, (err) => console.error('Firestore groups:', err.code || err)));
    unsubs.push(onSnapshot(doc(db, 'settings', 'main'), (s) => {
      if (s.exists()) settings = { ...defaults, ...s.data() };
      else if (mine.permission === 'admin') setDoc(doc(db, 'settings', 'main'), clean(defaults)).catch(() => {});
      emit();
    }, (err) => console.error('Firestore settings:', err.code || err)));
    unsubs.push(onSnapshot(doc(db, 'settings', 'meta'), (s) => { meta = s.exists() ? s.data() : {}; emit(); }, () => {}));
  }

  // First admin sign-in on an empty project: load the starter templates (written as team boxes owned by that admin).
  function maybeSeed() {
    const mine = me();
    if (seeded || !mine || mine.permission !== 'admin') return;
    if (!TEMPLATE_COLS.every((c) => firstLoad.has(`${c}:team`) && firstLoad.has(`${c}:mine`))) return;
    if (TEMPLATE_COLS.some((c) => merged[c].length)) return;
    seeded = true;
    const copy = (x) => JSON.parse(JSON.stringify(x));
    const d = withTaskTemplates(copy(WORKFLOWS));
    const own = (list) => list.map((x) => ({ ...x, ownerId: mine.id, visibility: 'team' }));
    writeAll({
      workflows: own(d.workflows), taskTemplates: own(d.taskTemplates),
      moduleTemplates: own(copy(MODULE_TEMPLATES)), projectTemplates: own(copy(PROJECT_TEMPLATES)),
    }).catch((e) => { seeded = false; console.error('Could not load starter templates:', e); });
  }

  async function writeAll(ops) {
    const writes = [];
    for (const [col, docs] of Object.entries(ops)) for (const d of docs) writes.push([col, d]);
    for (let i = 0; i < writes.length; i += 450) { // a Firestore batch holds at most 500 writes
      const b = writeBatch(db);
      for (const [col, d] of writes.slice(i, i + 450)) b.set(doc(db, col, idOf(col, d)), clean(d));
      await b.commit();
    }
  }

  onAuthStateChanged(auth, (user) => {
    unsubs.forEach((f) => f()); groupUnsubs.forEach((f) => f()); unsubs = []; groupUnsubs = []; stopTimers(); myPresenceId = null; onlineKey = '';
    const denied = authState.denied && !user;
    resetData();
    if (!user) { authState = { ready: true, email: null, denied, usersLoaded: false }; emit(); return; }
    if (!user.emailVerified) { authState = { ready: true, email: null, denied: true, usersLoaded: false }; signOut(auth); emit(); return; }
    startFor(user.email.toLowerCase());
  });

  const snapshot = () => {
    const pending = !authState.ready || (!!authState.email && !authState.usersLoaded);
    return {
      ...merged, settings, meta, onlineIds: onlineIds(),
      auth: { ready: authState.ready, email: authState.email, denied: authState.denied, pending },
      workflows: merged.workflows.filter((w) => !w.deleted),
      taskTemplates: merged.taskTemplates.filter((w) => !w.deleted),
      allTaskTemplates: merged.taskTemplates,
      moduleTemplates: merged.moduleTemplates.filter((w) => !w.deleted),
      projectTemplates: merged.projectTemplates.filter((w) => !w.deleted),
      allModuleTemplates: merged.moduleTemplates,
      allWorkflows: merged.workflows,
      allProjectTemplates: merged.projectTemplates,
    };
  };
  const find = (col, id) => merged[col].find((x) => x.id === id);

  return {
    name: 'Firebase',
    auth: {
      signInWithGoogle() { authState.denied = false; emit(); return signInWithPopup(auth, new GoogleAuthProvider()); },
      async signOut() { await beat(0); return signOut(auth); }, // leave the online list straight away
    },
    getState: snapshot,
    /** The secret behind a person's calendar link (calFeeds/{userId}): readable and writable only by them. */
    calFeed: {
      async get(userId) { const s = await getDoc(doc(db, 'calFeeds', userId)); return s.exists() ? s.data().token || null : null; },
      async set(userId, token) {
        if (token) await setDoc(doc(db, 'calFeeds', userId), { userId, token, createdAt: Date.now() });
        else await deleteDoc(doc(db, 'calFeeds', userId));
      },
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },

    async put(col, docs) { await writeAll({ [col]: docs }); },
    async batch(ops) { await writeAll(ops); },
    /** Change only the listed fields: { collection: [{ id, field: value }] }. Sends just those fields, which is what the security rules check. */
    async patch(ops) {
      const writes = [];
      for (const [col, changes] of Object.entries(ops)) for (const { id, ...fields } of changes) { const d = find(col, id); if (d) writes.push([col, d, fields]); }
      for (let i = 0; i < writes.length; i += 450) {
        const b = writeBatch(db);
        for (const [col, d, fields] of writes.slice(i, i + 450)) b.update(doc(db, col, idOf(col, d)), clean(fields));
        await b.commit();
      }
    },
    async remove(col, id, byUserId) {
      const d = find(col, id);
      if (d) await setDoc(doc(db, col, idOf(col, d)), clean({ ...d, deleted: { at: Date.now(), by: byUserId } }));
    },
    async restore(col, id) {
      const d = find(col, id);
      if (d) { const { deleted, ...rest } = d; await setDoc(doc(db, col, idOf(col, d)), clean(rest)); }
    },
    async purge(col, id) {
      const d = find(col, id);
      if (d) await deleteDoc(doc(db, col, idOf(col, d)));
    },
    async saveSettings(s) { await setDoc(doc(db, 'settings', 'main'), clean(s)); },
    async saveMeta(m) { await setDoc(doc(db, 'settings', 'meta'), clean(m), { merge: true }); },

    exportAll() {
      const out = { exportedAt: new Date().toISOString(), schemaVersion: 3, settings };
      COLLECTIONS.forEach((c) => (out[c] = merged[c]));
      return out;
    },
    async importAll(json) {
      if (!json || json.schemaVersion !== 3) throw new Error('This is not a DART backup file.');
      const ops = {};
      COLLECTIONS.forEach((c) => (ops[c] = json[c] || []));
      await writeAll(ops);
      if (json.settings) await setDoc(doc(db, 'settings', 'main'), clean(json.settings));
    },
    async reset() { throw new Error('Reset is only available in the offline prototype. Use Trash or restore a backup.'); },
  };
}
