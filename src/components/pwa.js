import { actions, rerender, toast, ui } from '../ui.js';

// Installable app + offline shell. The service worker is only registered on the real site (not in `npm run dev` or the demo).
let applyUpdate = null, installEvent = null;

export const updateReady = () => !!applyUpdate;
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
  'app.update': () => { ui.meOpen = false; applyUpdate?.(); },
  'app.install': async () => {
    ui.meOpen = false;
    const e = installEvent; if (!e) return;
    installEvent = null; e.prompt(); await e.userChoice.catch(() => {}); rerender();
  },
});
