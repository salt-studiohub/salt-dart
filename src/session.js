// Prototype sign-in. In the real app this is Firebase Auth (Google) and the user is
// looked up by email in the allowlist (users/{email}). Same shape, so views don't change.
import { data } from './data/index.js';

const KEY = 'dart-user';

export const session = {
  signIn(id) { sessionStorage.setItem(KEY, id); },
  signOut() { if (data.auth) data.auth.signOut(); else sessionStorage.removeItem(KEY); },
};

export const currentUser = () => {
  if (data.auth) { // Firebase: the signed-in Google account, matched to the allowlist
    const email = data.getState().auth.email;
    return (email && data.getState().users.find((u) => u.email.toLowerCase() === email && u.active)) || null;
  }
  const id = sessionStorage.getItem(KEY);
  return data.getState().users.find((u) => u.id === id && u.active) || null;
};

/** Mirrors the allowlist rule: only active people on the list may sign in. */
export function tryGoogleSignIn(email) {
  const e = email.trim().toLowerCase();
  const user = data.getState().users.find((u) => u.email.toLowerCase() === e);
  if (!user || !user.active) return { ok: false };
  session.signIn(user.id);
  return { ok: true, user };
}
