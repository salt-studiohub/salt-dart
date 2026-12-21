import { actions, esc, rerender, ui } from '../ui.js';
import { stepsFor, tourKey } from '../domain/tour.js';
import { currentUser } from '../session.js';

// First-run tour. It draws a dimmed layer with a ring around the thing being explained and a small card next to it.
// The layer is part of every redraw (like the search box); mountTour() places the ring and card after each one.
const seen = (id) => { try { return localStorage.getItem(tourKey(id)) === '1'; } catch { return true; } };
const markSeen = (id) => { try { localStorage.setItem(tourKey(id), '1'); } catch { /* private mode */ } };
// The offline demo has many throwaway people, so first-run pop-ups stay off there (VITE_FIRST_RUN=1 turns them on for testing).
const envv = import.meta.env || {};
export const firstRunOff = envv.VITE_DATA_ADAPTER === 'memory' && !envv.VITE_FIRST_RUN;
const demo = firstRunOff;

export function tourLayer(me, route) {
  if (ui.tour === undefined && !demo && route.name === 'my-work' && !ui.modal && !seen(me.id)) ui.tour = { i: 0 };
  if (!ui.tour) return '';
  const steps = stepsFor(me, route.name);
  const i = Math.min(ui.tour.i, steps.length - 1), s = steps[i];
  const last = i === steps.length - 1;
  return `<div class="tour" role="dialog" aria-modal="true" aria-label="Tour">
    <div class="tour-dim"></div><div class="tour-ring" hidden></div>
    <div class="tour-card" data-target="${esc(s.target || '')}">
      <p class="tour-step">${i + 1} of ${steps.length}</p>
      <h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
      <div class="tour-actions">
        ${last ? '<span></span>' : '<button class="btn btn-ghost small-btn" data-action="tour.skip">Skip tour</button>'}
        <span>${i ? '<button class="btn btn-ghost small-btn" data-action="tour.back">Back</button>' : ''}
        <button class="btn btn-primary small-btn" data-action="${last ? 'tour.skip' : 'tour.next'}">${last ? 'Finish' : i === 0 ? 'Start' : 'Next'}</button></span>
      </div></div></div>`;
}

/** After each redraw: find the target, ring it, and put the card on the side with room. */
export function mountTour() {
  const layer = document.querySelector('.tour'); if (!layer) return;
  const card = layer.querySelector('.tour-card'), ring = layer.querySelector('.tour-ring');
  const sel = card.dataset.target;
  const el = sel ? document.querySelector(sel) : null;
  let r = el?.getBoundingClientRect();
  if (el && r.width && r.height) {
    const off = r.top < 0 || r.bottom > innerHeight;
    if (off) { el.scrollIntoView({ block: 'center' }); r = el.getBoundingClientRect(); }
  }
  const vw = innerWidth, vh = innerHeight, cw = Math.min(340, vw - 24);
  card.style.width = `${cw}px`;
  if (!r || !r.width || !r.height) { // nothing to point at: centred
    ring.hidden = true; layer.classList.add('plain');
    card.style.left = `${(vw - cw) / 2}px`; card.style.top = `${Math.max(12, (vh - card.offsetHeight) / 2)}px`; return;
  }
  layer.classList.remove('plain');
  const pad = 6;
  Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  ring.hidden = false;
  const h = card.offsetHeight;
  const below = r.bottom + 14 + h <= vh - 8;
  card.style.top = `${below ? r.bottom + 14 : Math.max(8, r.top - 14 - h)}px`;
  card.style.left = `${Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), vw - cw - 12)}px`;
}

const close = (user) => { if (user) markSeen(user.id); ui.tour = null; };
Object.assign(actions, {
  'tour.start': () => {
    ui.meOpen = false; ui.bellOpen = false; ui.modal = null;
    if (!/^#\/?$/.test(location.hash)) location.hash = '#/'; // the tour begins on My Work
    ui.tour = { i: 0 }; rerender();
  },
  'tour.next': () => { ui.tour.i += 1; rerender(); },
  'tour.back': () => { ui.tour.i = Math.max(0, ui.tour.i - 1); rerender(); },
  'tour.skip': () => { close(currentUser()); rerender(); },
});
document.addEventListener('keydown', (e) => {
  if (!ui.tour) return;
  if (e.key === 'Escape') { e.stopImmediatePropagation(); close(currentUser()); rerender(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); actions['tour.next'](); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); actions['tour.back'](); }
}, true);
addEventListener('resize', () => mountTour());
