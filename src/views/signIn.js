import { actions, esc, rerender, inputs, ui } from '../ui.js';
import { tryGoogleSignIn } from '../session.js';
import { data } from '../data/index.js';
import { themePicker } from '../theme.js';
import { logoMark } from '../components/icons.js';

let denied = false;
let showDemo = false;

export function signInView(state) {
  const demo = state.users.filter((u) => u.active);
  return `
  <main class="signin">
    <div class="signin-card">
      <div class="logo big">${logoMark()}</div>
      <h1>DART</h1>
      ${themePicker(true)}
      <p class="muted">Design &amp; Development Accountability and Responsibility Tracker</p>
      <button class="btn btn-google" data-action="signin.google">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 010-9.4l-7.9-6.1a24 24 0 000 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
        Sign in with Google
      </button>
      ${state.auth?.denied ? `<p class="error">That Google account isn't on the allowlist. Ask an admin to add you.</p>` : ''}
      ${showDemo && !state.auth ? `
      <div class="demo-box">
        <p class="small muted"><b>Prototype only.</b> The real app uses your Google account. Pick a demo person to see their view:</p>
        <div class="demo-list">
          ${demo.map((u) => `<button class="demo-user" data-action="signin.as" data-email="${esc(u.email)}">
              <b>${esc(u.name)}</b><span class="muted small">${esc(u.roleType)} · ${esc(u.permission)}</span></button>`).join('')}
        </div>
        <form class="try-other" data-form="signin.other">
          <label class="small muted" for="other-email">Or try an account that is not on the list</label>
          <div class="row"><input id="other-email" name="email" type="email" placeholder="someone@gmail.com" required>
          <button class="btn btn-ghost" type="submit">Try</button></div>
          ${denied ? `<p class="error">That account isn't on the allowlist. Ask an admin to add you.</p>` : ''}
        </form>
      </div>` : ''}
      <p class="signin-credit">Developed with Claude Sonnet 5.5 by the Ateneo SALT Institute</p>
    </div>
  </main>`;
}

Object.assign(actions, {
  'signin.google': () => { if (data.auth) data.auth.signInWithGoogle().catch((e) => console.error('Sign-in failed:', e.code || e)); else { showDemo = true; rerender(); } },
  'signin.as': ({ email }) => { tryGoogleSignIn(email); denied = false; location.hash = ''; rerender(); window.scrollTo(0, 0); },
});
Object.assign(inputs, {
  'signin.other': (form) => {
    const r = tryGoogleSignIn(form.email.value);
    denied = !r.ok;
    rerender();
    if (r.ok) window.scrollTo(0, 0);
  },
});
