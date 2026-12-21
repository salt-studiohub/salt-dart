import { actions, avatar, esc, rerender, ui } from '../ui.js';
import { icon } from './icons.js';
import { data } from '../data/index.js';
import { currentUser } from '../session.js';
import { goHref, searchRefs } from '../domain/tags.js';

// Universal search: courses, milestones, tasks and people. Opens with the magnifier, "/" or Ctrl/⌘+K.
const ICON = { project: 'projects', milestone: 'flag', task: 'check-circle' };
const NOUN = { project: 'Course', milestone: 'Milestone', task: 'Task', person: 'Person' };

export function searchPeople(state, query, limit = 6) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  return state.users.filter((u) => u.active !== false && !u.deleted && `${u.name} ${u.email} ${u.roleType}`.toLowerCase().includes(q)).slice(0, limit);
}

function rows(state, q, meId) {
  const refs = q.trim() ? searchRefs(state, q, 18) : searchRefs(state, '', 6);
  const people = searchPeople(state, q).filter((u) => u.id !== meId);
  const out = refs.map((r) => `<li><a class="sr-row" href="${goHref(r)}" data-search-go>${icon(ICON[r.type], 16)}<span><b>${esc(r.title)}</b><small>${NOUN[r.type]}${r.sub ? ` · ${esc(r.sub)}` : ''}</small></span></a></li>`);
  people.forEach((u) => out.push(`<li><button type="button" class="sr-row" data-action="search.person" data-id="${esc(u.id)}">${avatar(u, 22)}<span><b>${esc(u.name)}</b><small>Person · ${esc(u.roleType)} · Message</small></span></button></li>`));
  return out.length ? out.join('') : `<li class="tag-none">Nothing matches “${esc(q)}”.</li>`;
}

export function searchDialog(state, me) {
  if (!ui.searchOpen) return '';
  return `<div class="overlay" data-action="search.close"></div>
  <div class="search-pal" role="dialog" aria-label="Search">
    <div class="sp-in">${icon('search', 18)}<input id="gs-q" type="search" placeholder="Search courses, milestones, tasks and people" autocomplete="off" value="${esc(ui.searchQ || '')}" aria-label="Search"><kbd>Esc</kbd></div>
    <ul id="gs-results">${rows(state, ui.searchQ || '', me.id)}</ul>
  </div>`;
}

/** After each redraw: put the cursor back in the box. */
export function mountSearch() {
  const el = document.getElementById('gs-q');
  if (el && document.activeElement !== el) { el.focus(); const n = el.value.length; try { el.setSelectionRange(n, n); } catch { /* ignore */ } }
}

const open = () => { ui.searchOpen = true; ui.searchQ = ''; ui.bellOpen = false; ui.meOpen = false; rerender(); };
const close = () => { ui.searchOpen = false; ui.searchQ = ''; };
Object.assign(actions, {
  'search.open': open,
  'search.close': () => { close(); rerender(); },
  'search.person': ({ id }) => { close(); actions['chat.open']({ id }); },
});

document.addEventListener('input', (e) => {
  if (!e.target.matches?.('#gs-q')) return;
  ui.searchQ = e.target.value;
  const ul = document.getElementById('gs-results');
  if (ul) ul.innerHTML = rows(data.getState(), ui.searchQ, currentUser()?.id);
  ul?.querySelector('.sr-row')?.classList.add('hot');
});
document.addEventListener('click', (e) => { if (e.target.closest?.('[data-search-go]')) close(); }, true);
document.addEventListener('keydown', (e) => {
  const typing = e.target.matches?.('input, textarea, select, [contenteditable]');
  if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !ui.modal)) {
    if (!document.querySelector('.topbar')) return; // signed out
    e.preventDefault(); open(); return;
  }
  if (!ui.searchOpen) return;
  if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); rerender(); return; }
  const list = [...document.querySelectorAll('#gs-results .sr-row')];
  if (!list.length) return;
  let i = list.findIndex((x) => x.classList.contains('hot'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    list[i]?.classList.remove('hot');
    i = (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    list[i].classList.add('hot'); list[i].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && e.target.id === 'gs-q') {
    e.preventDefault(); (list[i] || list[0]).click();
  }
}, true);
