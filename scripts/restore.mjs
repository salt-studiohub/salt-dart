// Restore a backup file into Firestore. Admin use only, run on your own computer.
//
//   FIREBASE_SERVICE_ACCOUNT='...' node scripts/restore.mjs backups/dart-backup.json
//
// Safe by default: it only WRITES documents from the file (it never deletes anything),
// so restoring an older backup on top of live data can bring back lost items without
// removing newer ones. Add --wipe first to clear the collections (asks you to type RESTORE).
// SCAFFOLD: written for the build phase; to be tested against a throwaway Firebase project before launch.

import { readFileSync } from 'node:fs';
import readline from 'node:readline/promises';
import admin from 'firebase-admin';

const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/restore.mjs <backup.json> [--wipe]'); process.exit(1); }
const backup = JSON.parse(readFileSync(file, 'utf8'));
if (backup.schemaVersion !== 3) { console.error('Not a DART backup file.'); process.exit(1); }

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const COLLECTIONS = ['users', 'projects', 'milestones', 'tasks', 'notifications', 'activity', 'workflows', 'taskTemplates', 'moduleTemplates', 'projectTemplates', 'messages', 'groups', 'costs'];

if (process.argv.includes('--wipe')) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`This deletes ALL current data first, then loads ${file}. Type RESTORE to continue: `);
  rl.close();
  if (answer !== 'RESTORE') process.exit(0);
  for (const c of COLLECTIONS) {
    const snap = await db.collection(c).get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const b = db.batch();
      snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
      await b.commit();
    }
  }
}

for (const c of COLLECTIONS) {
  const docs = backup[c] || [];
  for (let i = 0; i < docs.length; i += 400) {
    const b = db.batch();
    docs.slice(i, i + 400).forEach(({ id, ...rest }) => b.set(db.collection(c).doc(id), rest));
    await b.commit();
  }
  console.log(`restored ${docs.length} ${c}`);
}
if (backup.settings) await db.doc('settings/main').set(backup.settings);
console.log('Done.');
