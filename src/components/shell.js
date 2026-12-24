import { canInstall, updateReady } from './pwa.js';
import { callName } from '../domain/names.js';
import { themePicker } from '../theme.js';
import { actions, avatar, can, esc, rerender, timeAgo, toast, ui } from '../ui.js';
import { icon, logoMark } from './icons.js';
import { markGroupRead, markRead, markThreadRead, saveEmailPrefs } from '../services.js';
import { unreadFor, unreadGroupsFor } from '../domain/messages.js';
import { MODES, clock, emailPlan, prefsOf } from '../domain/emailPrefs.js';
import { currentUser, session } from '../session.js';
import { data } from '../data/index.js';

const NAV = [
  { id: 'my-work', label: 'My Work', icon: 'check-circle', show: () => true },
  { id: 'projects', label: 'Projects', icon: 'projects', show: () => true },
  { id: 'portfolio', label: 'Portfolio', icon: 'chart', show: can.manage },
  { id: 'templates', label: 'Templates', icon: 'templates', show: () => true },
  { id: 'people', label: 'People', icon: 'people', show: () => true },
  { id: 'admin', label: 'Admin', icon: 'settings', show: can.admin },
];

export function shell({ state, me, route, body, extras }) {
  const mine = state.notifications.filter((n) => n.userId === me.id).sort((a, b) => b.createdAt - a.createdAt);
  const unread = mine.filter((n) => !n.read).length;
  const unreadMsgs = unreadFor(state.messages, me.id).length + unreadGroupsFor(state.messages, state.groups || [], me.id);
  return `
  <header class="topbar">
    <a class="brand" href="#/"><span class="logo">${logoMark()}</span><span class="brand-name">DART</span></a>
    <nav class="nav" aria-label="Main">
      ${NAV.filter((n) => n.show(me)).map((n) => `<a href="#/${n.id}" title="${n.label}" aria-label="${n.label}" class="${route.name === n.id || (n.id === 'projects' && route.name === 'project') ? 'active' : ''}">${icon(n.icon)}<span class="nl">${n.label}</span>${n.id === 'people' && unreadMsgs ? `<span class="nav-dot">${unreadMsgs}</span>` : ''}</a>`).join('')}
    </nav>
    <div class="top-right">
      <button class="icon-btn" data-action="search.open" title="Search (press /)" aria-label="Search">${icon('search', 20)}</button>
      ${themePicker()}
      <button class="icon-btn sound" data-action="sound.toggle" title="${ui.sound ? 'Mute sounds' : 'Unmute sounds'}" aria-label="Toggle sound">${icon(ui.sound ? 'volume' : 'volume-off', 20)}</button>
      <div class="bell-wrap">
        <button class="icon-btn bell" data-action="bell.toggle" aria-label="Notifications" aria-expanded="${ui.bellOpen}">${icon('bell', 20)}${unread ? `<span class="badge">${unread}</span>` : ''}</button>
        ${ui.bellOpen ? bellPanel(mine, state, me) : ''}
      </div>
      <div class="me"><div class="me-wrap"><button class="me-btn" data-action="me.toggle" aria-label="Account menu" aria-expanded="${ui.meOpen}" aria-haspopup="true">${avatar(me, 30)}</button>${ui.meOpen ? mePanel(me) : ''}</div><div class="me-text"><b>${esc(callName(me))}</b><span>${esc(me.roleType)}${me.permission === 'admin' ? ' · admin' : ''}</span></div>
        <button class="btn btn-ghost small-btn" data-action="signout">Sign out</button></div>
    </div>
  </header>
  <main id="main">${body}</main>
  ${extras}
  ${ui.toast ? `<div class="toast" role="status">${esc(ui.toast.text)}</div>` : ''}
  <footer class="foot">${data.auth ? '' : '<span class="foot-note">Prototype · data stored in this browser only</span>'}<span class="foot-credit">Developed with Claude Sonnet 5.5 by the Ateneo SALT Institute</span></footer>`;
}

/** Where this notification goes by email, for the small grey line under it. */
function emailNote(me, n) {
  const prefs = prefsOf(me), plan = emailPlan(prefs, n.type);
  if (plan === 'none') return '';
  return plan === 'now' ? ' · emailed' : ` · in your ${clock(prefs.dailyTime)} recap`;
}

function mePanel(me) {
  return `
  <div class="me-panel" role="menu" aria-label="Account">
    <div class="mp-who">${avatar(me, 40)}<div><b>${esc(me.name)}</b><span>${esc(me.email)}</span><span>${esc(me.roleType)}${me.permission === 'admin' ? ' · admin' : ''}</span></div></div>
    ${updateReady() ? '<button class="btn btn-primary" role="menuitem" data-action="app.update">Update now</button>' : ''}
    <button class="btn btn-ghost" role="menuitem" data-action="avatar.open">Make my avatar</button>
    ${canInstall() ? '<button class="btn btn-ghost" role="menuitem" data-action="app.install">Install app</button>' : ''}
    <button class="btn btn-ghost" role="menuitem" data-action="tour.start">Take a tour</button>
    <button class="btn btn-ghost" role="menuitem" data-action="signout">Sign out</button>
  </div>`;
}

function bellPanel(mine, state, me) {
  // New things only: once you have read them they leave the list. "Show earlier" brings them back.
  const unread = mine.filter((n) => !n.read);
  const shown = ui.bellAll ? mine : unread;
  const earlier = mine.length - unread.length;
  const typeIcon = { ready: icon('play', 16), moved: icon('calendar', 16), assigned: icon('user', 16), done: icon('check', 16), message: icon('chat', 16), blocker: icon('clock', 16) };
  return `
  <div class="bell-panel" role="dialog" aria-label="Notifications">
    <div class="bp-head"><b>Notifications</b>
      <span>${unread.length ? '<button class="link" data-action="bell.readall">Mark all read</button>' : ''}</span></div>
    <ul>${shown.slice(0, 12).map((n) => `
      <li class="${n.read ? '' : 'unread'}" data-action="bell.open" data-id="${n.id}" data-task="${n.taskId || ''}" data-from="${n.groupId ? '' : n.fromId || ''}" data-group="${n.groupId || ''}">
        <span class="ni">${typeIcon[n.type] || '•'}</span><span>${esc(n.text)}<small>${timeAgo(n.createdAt)}${emailNote(me, n)}</small></span></li>`).join('') || `<li class="empty-li">${mine.length ? 'You are all caught up.' : 'No notifications yet. They appear here when it\'s your turn.'}</li>`}</ul>
    <div class="bp-foot"><button class="link" data-action="email.prefs">Email settings</button>${earlier ? `<button class="link" data-action="bell.earlier">${ui.bellAll ? 'Hide earlier' : `Show earlier (${earlier})`}</button>` : ''}<button class="link" data-action="email.preview">Preview my emails</button></div>
  </div>`;
}

/** What the emails would look like, split the way this person chose: sent right away vs. in the daily recap. */
export function emailModal(state, me) {
  if (ui.modal?.type === 'emailprefs') return emailPrefsDialog(me);
  if (ui.modal?.type !== 'email') return '';
  const prefs = prefsOf(me);
  const mine = state.notifications.filter((n) => n.userId === me.id && n.type !== 'message');
  const fresh = mine.filter((n) => !n.read);
  const pool = fresh.length ? fresh : mine.slice(0, 3);
  const now = pool.filter((n) => emailPlan(prefs, n.type) === 'now').slice(0, 6);
  const recap = pool.filter((n) => emailPlan(prefs, n.type) === 'recap').slice(0, 8);
  const frame = (subject, intro, items, foot) => `
    <div class="email-frame">
      <div class="email-head"><span class="muted small">From: DART &lt;dart@yourorg.edu&gt;</span><br><span class="muted small">To: ${esc(me.email)}</span><br><b>${subject}</b></div>
      <div class="email-body"><p>Hi ${esc(me.name.split(' ')[0])},</p><p>${intro}</p>
        ${items.map((n) => `<div class="email-item">${esc(n.text)}</div>`).join('')}
        <p><span class="btn btn-primary">Open My Work</span></p><p class="muted small">${foot}</p></div>
    </div>`;
  return `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog email" role="dialog">
    ${now.length ? frame(`${now.length === 1 ? 'A task needs you' : `${now.length} tasks need you`}`, 'Sent right away:', now, 'Sent within a few minutes of the change.') : ''}
    ${recap.length ? frame(`Your DART recap · ${clock(prefs.dailyTime)}`, 'Here is what happened since the last recap:', recap, `One email a day at ${clock(prefs.dailyTime)}. Change this in Email settings.`) : ''}
    ${!now.length && !recap.length ? '<p class="muted">You are all caught up. Nothing to email.</p>' : ''}
    <div class="form-actions"><button class="btn btn-ghost" data-action="email.prefs">Email settings</button><button class="btn btn-ghost" data-action="modal.close">Close</button></div>
  </div>`;
}

function emailPrefsDialog(me) {
  const prefs = prefsOf(me);
  const tz = prefs.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog email-prefs" role="dialog" aria-label="Email settings">
    <h2>Email notifications</h2>
    <p class="muted small">Sent to ${esc(me.email)}. Chat messages are never emailed. Changes save as you make them.</p>
    <div class="mode-list" role="radiogroup">${MODES.map((m) => `
      <label class="mode-card ${prefs.mode === m.id ? 'on' : ''}">
        <input type="radio" name="mode" value="${m.id}" data-change="emailpref.mode" ${prefs.mode === m.id ? 'checked' : ''}>
        <span><b>${m.title}</b>${m.tag ? ` <span class="vis is-team static">${m.tag}</span>` : ''}<small>${m.desc}</small></span></label>`).join('')}</div>
    ${prefs.mode === 'instant' ? '' : `<label class="recap-time">Recap time <input type="time" value="${esc(prefs.dailyTime)}" data-change="emailpref.time" aria-label="Recap time"> <span class="muted small">${esc(tz)}</span></label>`}
    <div class="form-actions"><button class="btn btn-primary" data-action="modal.close">Done</button>
      <button class="btn btn-ghost" data-action="email.preview">Preview my emails</button>
      <span class="autosave muted small" aria-live="polite">${esc(ui.emailStatus || '')}</span></div>
  </div>`;
}

Object.assign(actions, {
  'bell.toggle': () => { ui.bellOpen = !ui.bellOpen; ui.meOpen = false; rerender(); },
  'bell.earlier': () => { ui.bellAll = !ui.bellAll; rerender(); },
  'me.toggle': () => { ui.meOpen = !ui.meOpen; ui.bellOpen = false; rerender(); },
  'bell.readall': async () => {
    const me = currentUser();
    try { await markRead(data.getState().notifications.filter((n) => n.userId === me.id && !n.read).map((n) => n.id)); }
    catch (e) { console.error('Mark all read failed:', e); toast('Could not mark them as read. Check your connection and try again.'); }
  },
  'bell.open': async ({ id, task, from, group }) => {
    await markRead([id]);
    ui.bellOpen = false;
    if (task) ui.modal = { type: 'task', id: task };
    if (from) { ui.modal = { type: 'chat', id: from }; await markThreadRead(currentUser().id, from); }
    if (group) { ui.modal = { type: 'group', id: group }; await markGroupRead(currentUser().id, group); }
    rerender();
  },
  'email.prefs': () => { ui.bellOpen = false; ui.emailStatus = ''; ui.modal = { type: 'emailprefs' }; rerender(); },
  'email.preview': () => { ui.bellOpen = false; ui.modal = { type: 'email' }; rerender(); },
  'sound.toggle': () => { ui.sound = !ui.sound; localStorage.setItem('dart-sound', ui.sound ? 'on' : 'off'); rerender(); },
  signout: () => { session.signOut(); ui.modal = null; ui.bellOpen = false; ui.meOpen = false; location.hash = ''; rerender(); },
});

import { changes } from '../ui.js';
Object.assign(changes, {
  'emailpref.mode': async (el) => { await saveEmailPrefs(currentUser().id, { mode: el.value }); ui.emailStatus = 'Saved ✓'; rerender(); },
  'emailpref.time': async (el) => { if (!el.value) return; await saveEmailPrefs(currentUser().id, { dailyTime: el.value }); ui.emailStatus = 'Saved ✓'; rerender(); },
});
