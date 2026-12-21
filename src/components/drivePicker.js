import { actions, toast } from '../ui.js';
import { icon } from './icons.js';
import { firebaseConfig } from '../firebase.js';

// "Choose from Google Drive": Google's own file picker. It needs two public values (set as GitHub variables, see docs/DRIVE.md):
//   VITE_GOOGLE_CLIENT_ID  an OAuth web client ID      VITE_GOOGLE_API_KEY  an API key restricted to this site
// Without them the button is simply not shown and people paste links as before. The scope is drive.file: DART only ever
// sees the files a person picks, never the rest of their Drive. Shared drives are included for the drives they belong to.
const env = import.meta.env || {};
const CLIENT_ID = env.VITE_GOOGLE_CLIENT_ID || '', API_KEY = env.VITE_GOOGLE_API_KEY || '';
const APP_ID = env.VITE_GOOGLE_APP_ID || firebaseConfig.messagingSenderId; // the Google Cloud project number
const SCOPE = 'https://www.googleapis.com/auth/drive.file';

export const driveEnabled = !!(CLIENT_ID && API_KEY);
export const driveButton = (disabled = false) => driveEnabled
  ? `<button type="button" class="btn btn-ghost small-btn drive-pick" data-action="drive.pick" ${disabled ? 'disabled' : ''}>${icon('link', 14)} Choose from Drive</button>` : '';

const scripts = {};
const loadScript = (src) => (scripts[src] ||= new Promise((ok, fail) => {
  const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => { delete scripts[src]; fail(new Error(src)); };
  document.head.appendChild(s);
}));
let ready;
const prepare = () => (ready ||= Promise.all([loadScript('https://accounts.google.com/gsi/client'), loadScript('https://apis.google.com/js/api.js')])
  .then(() => new Promise((ok) => window.gapi.load('picker', ok))).catch((e) => { ready = null; throw e; }));

/** Called after each redraw: load Google's scripts ahead of the click, so the sign-in popup is not blocked. */
export function mountDrive() { if (driveEnabled && document.querySelector('.drive-pick')) prepare().catch(() => {}); }

let token = null, expires = 0;
const getToken = () => new Promise((ok, fail) => {
  if (token && Date.now() < expires) return ok(token);
  window.google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID, scope: SCOPE,
    callback: (r) => { if (r.error) return fail(new Error(r.error)); token = r.access_token; expires = Date.now() + (Number(r.expires_in) - 60) * 1000; ok(token); },
    error_callback: (e) => fail(new Error(e?.type || 'closed')),
  }).requestAccessToken();
});

const pick = async (el) => {
  const field = el.closest('form')?.querySelector('[name=link]');
  try {
    await prepare();
    const t = await getToken();
    const g = window.google.picker;
    // My Drive and shared drives in one view (people only see the shared drives they belong to), plus "Shared with me".
    const mine = new g.DocsView().setIncludeFolders(true).setSelectFolderEnabled(true).setEnableDrives(true);
    const shared = new g.DocsView().setIncludeFolders(true).setSelectFolderEnabled(true).setOwnedByMe(false);
    new g.PickerBuilder().enableFeature(g.Feature.SUPPORT_DRIVES).addView(mine).addView(shared).addView(new g.DocsUploadView())
      .setOAuthToken(t).setDeveloperKey(API_KEY).setAppId(APP_ID).setTitle('Choose a file or folder')
      .setCallback((d) => {
        if (d.action !== g.Action.PICKED || !d.docs?.[0] || !field) return;
        field.value = d.docs[0].url;
        field.dispatchEvent(new Event('input', { bubbles: true })); // same path as typing, so it is saved like typing
        toast(`Linked “${d.docs[0].name}”. Share it with your team in Drive so they can open it.`);
      }).build().setVisible(true);
  } catch (e) {
    if (String(e.message).includes('closed') || String(e.message).includes('popup')) return;
    toast('Could not open Google Drive. You can still paste a link.');
  }
};
actions['drive.pick'] = (_d, _e, el) => pick(el);
