import { actions, esc, rerender, toast, ui } from '../ui.js';
import { icon } from './icons.js';
import { data } from '../data/index.js';
import { currentUser } from '../session.js';
import { firebaseConfig } from '../firebase.js';

// "Add to Google Calendar": a private link that calendar apps subscribe to. The link is served by the calendarFeed
// Cloud Function (functions/index.js); the secret in it lives in calFeeds/{userId} and only its owner can read it.
const REGION = 'asia-east1';
const env = import.meta.env || {};
const base = () => env.VITE_CALENDAR_FEED_URL || `https://${REGION}-${firebaseConfig.projectId}.cloudfunctions.net/calendarFeed`;

export const newToken = () => {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const feedUrl = (token) => `${base()}?t=${token}`;
const webcal = (token) => feedUrl(token).replace(/^https?:/, 'webcal:');
export const googleAddUrl = (token) => `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal(token))}`;

export function calendarDialog() {
  if (ui.modal?.type !== 'calfeed') return '';
  const f = ui.calFeed || {};
  const body = f.loading ? '<p class="muted" role="status">Loading…</p>' : f.token ? `
    <p>Your open tasks, from start date to due date, appear in your Google Calendar and stay up to date.</p>
    <a class="btn btn-primary" href="${esc(googleAddUrl(f.token))}" target="_blank" rel="noopener">${icon('calendar', 16)} Add to Google Calendar</a>
    <p class="small muted">Google opens with this calendar ready to add. Using Apple Calendar or Outlook? Copy the link and choose “subscribe to calendar from URL”.</p>
    <label>Your private link<input readonly value="${esc(feedUrl(f.token))}" data-select></label>
    <div class="form-actions" style="justify-content:flex-start">
      <button class="btn btn-ghost" data-action="calfeed.copy">Copy link</button>
      <button class="btn btn-ghost" data-action="calfeed.reset">Make a new link</button>
      <button class="btn btn-ghost" data-action="calfeed.off">Turn off</button></div>
    <p class="small muted">Treat the link like a password: anyone who has it can see the titles of your tasks. If it gets shared by mistake, make a new link and the old one stops working. Google refreshes the calendar every few hours, so a change can take a while to show.</p>`
    : `<p>See your tasks in Google Calendar, next to everything else in your week. DART makes a private link that Google Calendar keeps up to date.</p>
    <button class="btn btn-primary" data-action="calfeed.on">${icon('calendar', 16)} Turn on my calendar link</button>`;
  return `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog" role="dialog" aria-label="Add to Google Calendar">
    <h2>Add your tasks to Google Calendar</h2>${body}
    <div class="form-actions"><button class="btn btn-ghost" data-action="modal.close">Close</button></div>
  </div>`;
}

const load = async () => {
  ui.calFeed = { loading: true }; rerender();
  try { ui.calFeed = { token: await data.calFeed.get(currentUser().id) }; } catch { ui.calFeed = {}; toast('Could not load your calendar link. Have the new rules been published?'); }
  rerender();
};
const save = async (token) => {
  try { await data.calFeed.set(currentUser().id, token); ui.calFeed = { token }; } catch { toast('Could not save. Have the new Firestore rules been published?'); }
  rerender();
};

Object.assign(actions, {
  'calfeed.open': () => { ui.modal = { type: 'calfeed' }; load(); },
  'calfeed.on': () => save(newToken()),
  'calfeed.reset': () => { if (confirm('Make a new link? The old one stops working, so you will need to add the calendar again.')) save(newToken()); },
  'calfeed.off': () => { if (confirm('Turn off your calendar link? Your Google Calendar will stop updating.')) save(null); },
  'calfeed.copy': async () => {
    try { await navigator.clipboard.writeText(feedUrl(ui.calFeed.token)); toast('Link copied'); }
    catch { document.querySelector('[data-select]')?.select(); toast('Press Ctrl+C to copy'); }
  },
});
document.addEventListener('focusin', (e) => { if (e.target.matches?.('[data-select]')) e.target.select(); });
