import { actions, rerender, toast, ui } from '../ui.js';
import { icon } from './icons.js';

// Installable app + offline shell. The service worker is only registered on the real site (not in `npm run dev` or the demo).
let applyUpdate = null, installEvent = null;

export const updateReady = () => !!applyUpdate;
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const KEY = 'dart.installBannerOff', QUIET_DAYS = 30;
const quiet = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < QUIET_DAYS * 864e5; } catch { return true; } };

/** A dismissible "get the app" card for My Work, shown on phones only (CSS hides it on wide screens) and never once installed. */
export function installBanner() {
  if (installed() || quiet()) return '';
  const android = !!installEvent, apple = iOS();
  if (!android && !apple) return '';
  return `<aside class="install-banner" aria-label="Install DART">
    <span class="ib-ico">${icon('download', 22)}</span>
    <div class="ib-text"><b>Get DART on your home screen</b>
      ${android ? '<span>Opens full screen, like an app.</span>'
        : '<span>In Safari, tap <b>Share</b> <span class="ib-share" aria-hidden="true">⬆︎</span> then <b>Add to Home Screen</b>.</span>'}</div>
    ${android ? '<button class="btn btn-primary small-btn" data-action="app.install">Install</button>' : ''}
    <button class="icon-btn" data-action="install.dismiss" aria-label="Not now">${icon('close', 16)}</button>
  </aside>`;
}

export const canInstall = () => !!installEvent && !matchMedia('(display-mode: standalone)').matches;

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh() { applyUpdate = () => update(true); toast('A new version of DART is ready. Open your account menu and choose “Update now”.'); rerender(); },
    });
  }).catch(() => { /* no service worker: the site still works */ });
}

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; rerender(); });
addEventListener('appinstalled', () => { installEvent = null; toast('DART is installed'); rerender(); });

Object.assign(actions, {
  'install.dismiss': () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* private mode */ } rerender(); },
  'app.update': () => { ui.meOpen = false; applyUpdate?.(); },
  'app.install': async () => {
    ui.meOpen = false;
    const e = installEvent; if (!e) return;
    installEvent = null; e.prompt(); await e.userChoice.catch(() => {}); rerender();
  },
});
