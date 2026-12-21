import { actions, esc, rerender, toast, ui } from '../ui.js';
import { icon } from './icons.js';
import { currentUser } from '../session.js';
import { saveProfile } from '../services.js';
import { firstRunOff } from './tour.js';
import { DEFAULT_AVATAR, PARTS, PATTERN_LABELS, avatarSrc, cleanAvatar, labelOf, randomAvatar } from '../domain/avatar.js';

// "Make your avatar": a live preview and rows of small pictures to choose from (Open Peeps style).
const TABS = [
  { k: 'head', label: 'Hair & head', kind: 'shape' },
  { k: 'face', label: 'Face', kind: 'shape' },
  { k: 'facialHair', label: 'Beard', kind: 'shape', none: 'None' },
  { k: 'accessories', label: 'Glasses', kind: 'shape', none: 'None' },
  { k: 'skinColor', label: 'Skin', kind: 'color' },
  { k: 'hairColor', label: 'Hair colour', kind: 'color' },
  { k: 'clothingColor', label: 'Top', kind: 'color' },
  { k: 'pattern', label: 'Pattern', kind: 'shape', none: 'Plain' },
  { k: 'patternColor', label: 'Pattern colour', kind: 'color', list: 'clothingColor' },
  { k: 'backgroundColor', label: 'Background', kind: 'color' },
];

export function avatarDialog() {
  if (ui.modal?.type !== 'avatar') return '';
  const a = ui.avDraft || DEFAULT_AVATAR, tab = TABS.find((t) => t.k === ui.avTab) || TABS[0];
  const tiles = [
    ...(tab.none ? [`<button type="button" class="av-tile none ${a[tab.k] ? '' : 'on'}" data-action="av.set" data-k="${tab.k}" data-v="" title="${tab.none}">${icon('close', 18)}<small>${tab.none}</small></button>`] : []),
    ...PARTS[tab.list || tab.k].map((v) => tab.kind === 'color'
      ? `<button type="button" class="av-tile swatch ${a[tab.k] === v ? 'on' : ''}" data-action="av.set" data-k="${tab.k}" data-v="${v}" style="--sw:#${v}" aria-label="${esc(v)}"></button>`
      : `<button type="button" class="av-tile ${a[tab.k] === v ? 'on' : ''}" data-action="av.set" data-k="${tab.k}" data-v="${v}" title="${esc(PATTERN_LABELS[v] || labelOf(v))}"><img src="${avatarSrc({ ...a, [tab.k]: v })}" alt="${esc(PATTERN_LABELS[v] || labelOf(v))}" draggable="false"></button>`),
  ].join('');
  const first = !!ui.modal.first;
  return `
  <div class="overlay" data-action="${first ? 'av.skip' : 'modal.close'}"></div>
  <div class="dialog avatar-dlg" role="dialog" aria-label="Make your avatar">
    <h2>${first ? 'Welcome! Make your avatar' : 'Make your avatar'}</h2>
    ${first ? '<p class="muted">Pick a look so your team can spot you in chats, projects and task lists. Shuffle until you like it. You can change it any time from your account menu.</p>' : ''}
    <label>Nickname (optional)<input id="av-nick" maxlength="24" autocomplete="off" placeholder="What your team calls you" value="${esc(ui.avNick || '')}"></label>
    <div class="av-top"><img class="av-preview" id="av-preview" src="${avatarSrc(a)}" alt="Your avatar" draggable="false">
      <div class="av-side"><button class="btn btn-ghost small-btn" data-action="av.shuffle">${icon('sparkle', 14)} Shuffle</button>
      <button class="btn btn-ghost small-btn" data-action="av.initials">Use my initials instead</button></div></div>
    <div class="av-tabs" role="tablist">${TABS.map((t) => `<button type="button" role="tab" class="filter ${t.k === tab.k ? 'on' : ''}" data-action="av.tab" data-k="${t.k}">${t.label}</button>`).join('')}</div>
    <div class="av-grid" id="av-grid">${tiles}</div>
    <p class="small muted">Artwork: Open Peeps by Pablo Stanley (public domain).</p>
    <div class="form-actions"><button class="btn btn-ghost" data-action="${first ? 'av.skip' : 'modal.close'}">${first ? 'Skip for now' : 'Cancel'}</button><button class="btn btn-primary" data-action="av.save">Save</button></div>
  </div>`;
}

// New people are asked once, on their first visit to My Work, before the tour starts. Asking is remembered per browser.
const askedKey = (id) => `dart.avatarAsked.${id}`;
const asked = (id) => { try { return localStorage.getItem(askedKey(id)) === '1'; } catch { return true; } };
const markAsked = (id) => { try { localStorage.setItem(askedKey(id), '1'); } catch { /* private mode */ } };
export function maybeAskAvatar(me, route) {
  if (firstRunOff || route.name !== 'my-work' || ui.modal || ui.tour || me.avatar || asked(me.id)) return;
  markAsked(me.id); // once, whatever they do with it
  ui.avTab = 'head'; ui.avDraft = randomAvatar(); ui.avNick = me.nickname || '';
  ui.modal = { type: 'avatar', first: true };
}

const refreshPreview = () => { const el = document.getElementById('av-preview'); if (el) el.src = avatarSrc(ui.avDraft); };

Object.assign(actions, {
  'avatar.open': () => {
    ui.meOpen = false; ui.avTab = 'head';
    ui.avNick = currentUser().nickname || '';
    ui.avDraft = cleanAvatar(currentUser().avatar) || randomAvatar(); // a first-timer starts from a random one rather than a blank
    ui.modal = { type: 'avatar' }; rerender();
  },
  'av.skip': () => { ui.modal = null; rerender(); },
  'av.tab': ({ k }) => { ui.avTab = k; rerender(); },
  'av.set': ({ k, v }, _e, el) => {
    ui.avDraft = { ...ui.avDraft, [k]: v || null };
    document.querySelectorAll('#av-grid .av-tile.on').forEach((b) => b.classList.remove('on')); el.classList.add('on');
    refreshPreview();
    // The pictures in the other rows should show the new look too, so redraw them when the tab changes (cheap).
  },
  'av.shuffle': () => { ui.avDraft = randomAvatar(); rerender(); },
  'av.initials': async () => { await saveProfile(currentUser().id, { avatar: null, nickname: ui.avNick }); ui.modal = null; toast('Back to your initials'); rerender(); },
  'av.save': async () => {
    try { await saveProfile(currentUser().id, { avatar: ui.avDraft, nickname: ui.avNick }); ui.modal = null; toast('Saved'); }
    catch { toast('Could not save. Have the new Firestore rules been published?'); }
    rerender();
  },
});

// Typing the nickname must not redraw the dialog (it would drop focus), so it is just remembered.
document.addEventListener('input', (e) => { if (e.target.matches?.('#av-nick')) ui.avNick = e.target.value; });
