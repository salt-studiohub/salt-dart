// Firebase setup. These web-app values are not secrets: they only identify the project.
// Access is protected by firestore.rules and by the Google sign-in allowlist (users/{email}),
// never by hiding this config. Override any value with a VITE_FIREBASE_* variable in .env.local.
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const env = import.meta.env || {};
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyCg0u7tbgnU8jUe6fu82wBMSALl-zySXBQ',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'salt-dart3.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'salt-dart3',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'salt-dart3.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '467139167427',
  appId: env.VITE_FIREBASE_APP_ID || '1:467139167427:web:cc91bb6b1885fcb1410e76',
};

let cached;
export function getFirebase() {
  if (!cached) {
    const app = initializeApp(firebaseConfig);
    cached = { app, auth: getAuth(app), db: getFirestore(app) };
  }
  return cached;
}
