// Create the first admin. Run once, on your own computer, after creating the Firebase project.
//
//   ADMIN_EMAIL=you@yourorg.edu ADMIN_NAME="Your Name" \
//   FIREBASE_SERVICE_ACCOUNT="$(cat serviceAccount.json)" node scripts/bootstrap-admin.mjs
//
// The email comes from the environment, so it is never committed to the (public) repository.
// After this, you sign in with Google and add everyone else from the People screen.
// SCAFFOLD: written for the build phase.

import admin from 'firebase-admin';

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const name = process.env.ADMIN_NAME || 'Admin';
if (!email) { console.error('Set ADMIN_EMAIL.'); process.exit(1); }

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
await admin.firestore().doc(`users/${email}`).set({
  id: email.split('@')[0], name, email, roleType: 'PM', permission: 'admin', active: true,
});
console.log(`Admin created for ${email}`);
