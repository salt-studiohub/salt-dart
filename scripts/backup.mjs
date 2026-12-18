// Nightly backup: export every Firestore collection to one JSON file.
// Run by .github/workflows/backup.yml, which commits the file to a PRIVATE backup repository
// (git keeps every version, so you can restore any previous night).
//
//   node scripts/backup.mjs <output-file>
//
// Needs FIREBASE_SERVICE_ACCOUNT (the service-account JSON, stored as a GitHub secret).
// SCAFFOLD: written for the build phase; not run in the offline prototype.

import { readFileSync, writeFileSync } from 'node:fs';
import admin from 'firebase-admin';

const COLLECTIONS = ['users', 'projects', 'milestones', 'tasks', 'notifications', 'activity', 'workflows', 'taskTemplates', 'moduleTemplates', 'projectTemplates', 'messages', 'groups', 'costs'];

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();

const out = { exportedAt: new Date().toISOString(), schemaVersion: 3 };
for (const c of COLLECTIONS) {
  const snap = await db.collection(c).get();
  out[c] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
const settings = await db.doc('settings/main').get();
out.settings = settings.exists ? settings.data() : {};

// Sanity check: refuse to write a backup that looks empty, so a broken export never overwrites a good one.
if (out.users.length === 0 || out.tasks.length === 0) {
  console.error('Backup looks empty. Refusing to write it.');
  process.exit(1);
}
writeFileSync(process.argv[2] || 'dart-backup.json', JSON.stringify(out, null, 2));
console.log(`Backed up ${COLLECTIONS.map((c) => `${out[c].length} ${c}`).join(', ')}`);
