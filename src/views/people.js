import { callName } from '../domain/names.js';
import { actions, avatar, changes, esc, inputs, rerender, roleChip, toast, ui } from '../ui.js';
import { data } from '../data/index.js';
import { currentUser } from '../session.js';
import { createGroup, deleteGroup, markGroupRead, markThreadRead, saveUser, sendGroupMessage, sendMessage, updateGroup, updateTask } from '../services.js';
import { icon } from '../components/icons.js';
import { EMOJIS, QUICK, canDeleteGroup, groupThread, groupsOf, lastBetween, threadBetween, unreadFrom, unreadInGroup } from '../domain/messages.js';
import { timeAgo } from '../ui.js';
import { can } from '../ui.js';
import { ROLES } from '../domain/templates.js';
import { isFinished, isLive } from '../domain/tasks.js';
import { goHref, makeRef, resolveRef, searchRefs } from '../domain/tags.js';

const PERMS = { admin: 'Admin', pm: 'PM', member: 'Member' };

export function peopleView({ state, me }) {
  const online = new Set([...(state.onlineIds || []), me.id]); // you are online by definition
  const open = (id) => state.tasks.filter((t) => isLive(t) && t.assigneeId === id && !isFinished(t)).length;
  const team = state.users.filter((u) => u.active && u.id !== me.id);
  const row = (u) => {
    const last = lastBetween(state.messages, me.id, u.id);
    const unread = unreadFrom(state.messages, me.id, u.id).length;
    return `
    <li class="person ${unread ? 'has-unread' : ''}">
      ${avatar(u, 38)}
      <div class="pmain"><span class="pname">${esc(u.name)}${u.nickname ? ` <span class="nick">“${esc(u.nickname)}”</span>` : ''}${online.has(u.id) ? '<span class="dot-on" title="Online now"></span>' : ''} ${roleChip(u.roleType)}</span>
        <span class="psub">${last ? `${last.fromId === me.id ? 'You: ' : ''}${esc(last.text)}` : `${esc(ROLES[u.roleType]?.label || u.roleType)} · ${open(u.id) || 'no'} open ${open(u.id) === 1 ? 'task' : 'tasks'}`}</span></div>
      ${last ? `<span class="muted small ptime">${timeAgo(last.createdAt)}</span>` : ''}
      <button class="btn ${unread ? 'btn-primary' : ''} small-btn" data-action="chat.open" data-id="${u.id}">${icon('chat', 14)} ${unread ? `${unread} new` : 'Message'}</button>
    </li>`;
  };
  const myGroups = groupsOf(state.groups || [], me.id).map((g) => ({ g, last: groupThread(state.messages, g.id).pop(), unread: unreadInGroup(state.messages, g.id, me.id).length }))
    .sort((a, b) => (b.last?.createdAt || b.g.createdAt) - (a.last?.createdAt || a.g.createdAt));
  const groupRow = ({ g, last, unread }) => {
    const members = g.memberIds.map((id) => state.users.find((u) => u.id === id)).filter(Boolean);
    const who = last && state.users.find((u) => u.id === last.fromId);
    return `
    <li class="person ${unread ? 'has-unread' : ''}">
      <span class="avstack">${members.slice(0, 3).map((u) => avatar(u, 28)).join('')}</span>
      <div class="pmain"><span class="pname">${esc(g.name)} <span class="muted small">${members.length} people</span></span>
        <span class="psub">${last ? `${last.fromId === me.id ? 'You' : esc(callName(who) || '')}: ${esc(last.text)}` : 'No messages yet'}</span></div>
      ${last ? `<span class="muted small ptime">${timeAgo(last.createdAt)}</span>` : ''}
      <button class="btn ${unread ? 'btn-primary' : ''} small-btn" data-action="group.open" data-id="${g.id}">${icon('chat', 14)} ${unread ? `${unread} new` : 'Open'}</button>
    </li>`;
  };
  return `
  <section class="page narrow-ish people-page">
    <header class="page-head"><div><h1>People</h1>
      <p class="lead">Your team. Say thanks, cheer someone on, or nudge a hand-off.</p></div>
      <button class="btn btn-primary" data-action="group.new">${icon('plus', 16)} New group</button></header>
    ${myGroups.length ? `<h2 class="sect">Groups</h2><ul class="people card">${myGroups.map(groupRow).join('')}</ul><h2 class="sect">Everyone</h2>` : ''}
    <ul class="people card">${team.map(row).join('')}</ul>
    ${myGroups.length ? '' : '<p class="muted small groups-hint">Tip: <b>New group</b> starts a chat with several people at once.</p>'}
    ${can.admin(me) ? `
    <h2 class="sect">Manage access</h2>
    <p class="muted small">Only people on this list can sign in with Google. Everyone else is blocked by the database rules.</p>
    <div class="card">
      <table class="table people-table">
        <thead><tr><th>Person</th><th>Email</th><th>Usual role</th><th>Access</th><th>Open tasks</th><th></th></tr></thead>
        <tbody>${state.users.map((u) => `
          <tr class="${u.active ? '' : 'inactive'}">
            <td>${avatar(u, 28)} <b>${esc(u.name)}</b>${u.id === me.id ? ' <span class="muted small">(you)</span>' : ''}${online.has(u.id) ? '<span class="dot-on" title="Online now"></span>' : ''}</td>
            <td class="small">${esc(u.email)}</td>
            <td><select data-change="user.role" data-id="${u.id}">${Object.keys(ROLES).map((r) => `<option ${r === u.roleType ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
            <td><select data-change="user.perm" data-id="${u.id}">${Object.entries(PERMS).map(([k, l]) => `<option value="${k}" ${k === u.permission ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
            <td>${open(u.id) || '–'}</td>
            <td>${u.active
              ? `<button class="btn btn-ghost small-btn" data-action="user.deactivate" data-id="${u.id}">Deactivate</button>`
              : `<button class="btn btn-ghost small-btn" data-action="user.activate" data-id="${u.id}">Reactivate</button>`}</td>
          </tr>`).join('')}</tbody>
      </table>
      <p class="muted small">People are deactivated, never deleted, so their history stays intact. Access levels: <b>Admin</b> manages people, templates, backups and trash · <b>PM</b> creates projects and sees the portfolio · <b>Member</b> works on assigned tasks.</p>
    </div>

    <div class="card">
      <h3>Add a person</h3>
      <form class="inline-form" data-form="user.add">
        <input name="name" placeholder="Full name" required>
        <input name="email" type="email" placeholder="name@yourorg.edu" required>
        <select name="roleType" aria-label="Usual role" title="Their usual role. Each project can give them a different one.">${Object.keys(ROLES).map((r) => `<option>${r}</option>`).join('')}</select>
        <select name="permission">${Object.entries(PERMS).map(([k, l]) => `<option value="${k}" ${k === 'member' ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn btn-primary" type="submit">Add to allowlist</button>
      </form>
    </div>
    ` : ''}
  </section>`;
}

export function peopleModal(state) {
  const m = ui.modal;
  if (m?.type === 'chat') return chatDrawer(state, m.id);
  if (m?.type === 'group') return groupDrawer(state, m.id);
  if (m?.type === 'groupform') return groupForm(state, m.id);
  if (m?.type !== 'deactivate') return '';
  const u = state.users.find((x) => x.id === m.id);
  const open = state.tasks.filter((t) => isLive(t) && t.assigneeId === u.id && !isFinished(t));
  const candidates = state.users.filter((x) => x.active && x.id !== u.id).sort((a, b) => (b.roleType === u.roleType) - (a.roleType === u.roleType));
  return `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog" role="dialog">
    <h2>Deactivate ${esc(u.name)}?</h2>
    <p>They won't be able to sign in. Their history stays.</p>
    ${open.length ? `<p><b>${open.length} open ${open.length === 1 ? 'task' : 'tasks'}</b> will be reassigned so nothing is left orphaned:</p>
      <label>Reassign to <select id="reassign-to">${candidates.map((c) => `<option value="${c.id}">${esc(c.name)} (${c.roleType})</option>`).join('')}</select></label>` : '<p class="muted">They have no open tasks.</p>'}
    <div class="form-actions"><button class="btn btn-primary" data-action="user.deactivate.confirm" data-id="${u.id}">Deactivate</button>
      <button class="btn btn-ghost" data-action="modal.close">Cancel</button></div>
  </div>`;
}

const admins = () => data.getState().users.filter((u) => u.active && u.permission === 'admin');

Object.assign(actions, {
  'user.deactivate': ({ id }) => {
    const u = data.getState().users.find((x) => x.id === id);
    if (u.permission === 'admin' && admins().length <= 1) return toast('You need at least one active admin.');
    ui.modal = { type: 'deactivate', id };
    rerender();
  },
  'user.deactivate.confirm': async ({ id }) => {
    const to = document.getElementById('reassign-to')?.value;
    const me = currentUser();
    const state = data.getState();
    if (to) {
      for (const t of state.tasks.filter((x) => isLive(x) && x.assigneeId === id && !isFinished(x))) {
        await updateTask(t.id, { assigneeId: to }, me);
      }
    }
    await saveUser({ ...state.users.find((u) => u.id === id), active: false });
    ui.modal = null;
    toast('Deactivated');
  },
  'user.activate': async ({ id }) => {
    await saveUser({ ...data.getState().users.find((u) => u.id === id), active: true });
    toast('Reactivated');
  },
});

Object.assign(changes, {
  'user.role': async (el) => saveUser({ ...data.getState().users.find((u) => u.id === el.dataset.id), roleType: el.value }),
  'user.perm': async (el) => {
    const u = data.getState().users.find((x) => x.id === el.dataset.id);
    if (u.permission === 'admin' && el.value !== 'admin' && admins().length <= 1) {
      toast('You need at least one admin.');
      return rerender();
    }
    await saveUser({ ...u, permission: el.value });
    toast('Access updated');
  },
});

inputs['user.add'] = async (form) => {
  const fd = new FormData(form);
  const email = String(fd.get('email')).trim().toLowerCase();
  if (data.getState().users.some((u) => u.email.toLowerCase() === email)) return toast('That email is already on the list.');
  await saveUser({
    id: email.split('@')[0].replace(/[^a-z0-9]/g, '') + Math.random().toString(36).slice(2, 4),
    name: fd.get('name'), email, roleType: fd.get('roleType'), permission: fd.get('permission'), active: true,
  });
  toast(`${fd.get('name')} can now sign in`);
};

export { roleChip };

// ---------- tags: a message can point at a course, milestone or task ----------
const REF_ICON = { project: 'projects', milestone: 'flag', task: 'check-circle' };
const REF_NOUN = { project: 'Course', milestone: 'Milestone', task: 'Task' };

/** The link inside a bubble. Shows today's name; if the item has been removed, says so instead of leading nowhere. */
function refLink(state, ref) {
  if (!ref) return '';
  const now = resolveRef(state, ref);
  if (!now) return `<span class="ref-link gone" title="This item was removed">${icon(REF_ICON[ref.type] || 'tag', 14)}<b>${esc(ref.label)}</b><i>removed</i></span>`;
  return `<a class="ref-link" href="${goHref(now)}">${icon(REF_ICON[now.type], 14)}<b>${esc(now.label)}</b></a>`;
}

const pickRows = (state, q) => {
  const rows = searchRefs(state, q);
  if (!rows.length) return `<li class="tag-none">${q ? 'Nothing matches that.' : 'No courses yet.'}</li>`;
  return rows.map((r) => `<li><button type="button" data-action="tag.pick" data-type="${r.type}" data-id="${esc(r.id)}">${icon(REF_ICON[r.type], 15)}<span><b>${esc(r.title)}</b><small>${REF_NOUN[r.type]}${r.sub ? ` · ${esc(r.sub)}` : ''}</small></span></button></li>`).join('');
};

/** The tag button, the picker and the staged chip that sit above the message box. */
function tagBar(state) {
  const staged = ui.chatTag;
  return `${staged ? `<div class="tagchip">${icon(REF_ICON[staged.type], 14)}<span>${esc(staged.label)}</span><button type="button" data-action="tag.clear" aria-label="Remove tag">${icon('close', 12)}</button></div>` : ''}
    ${ui.tagOpen ? `<div class="tag-picker"><input id="tag-q" type="search" placeholder="Find a course, milestone or task" autocomplete="off" value="${esc(ui.tagQ || '')}" aria-label="Find something to tag"><ul id="tag-results">${pickRows(state, ui.tagQ || '')}</ul></div>` : ''}`;
}
const tagBtn = () => `<button type="button" class="icon-btn tag-btn ${ui.tagOpen || ui.chatTag ? 'on' : ''}" data-action="tag.toggle" aria-label="Tag a course, milestone or task" title="Tag a course, milestone or task">${icon('tag', 17)}</button>`;

// ---------- chat ----------
function chatDrawer(state, otherId) {
  const me = currentUser();
  const other = state.users.find((u) => u.id === otherId);
  if (!other) return '';
  const msgs = threadBetween(state.messages, me.id, otherId);
  const first = callName(other);
  return `
  <div class="overlay" data-action="modal.close"></div>
  <aside class="drawer chat" role="dialog" aria-label="Chat with ${esc(other.name)}">
    <header><div class="chat-who">${avatar(other, 38)}<div><h2>${esc(other.name)}</h2><span class="muted small">${esc(ROLES[other.roleType]?.label || other.roleType)}</span></div></div>
      <button class="icon-btn" data-action="modal.close" aria-label="Close">${icon('close')}</button></header>
    <div class="bubbles" id="bubbles">
      ${msgs.length ? msgs.map((m) => `<div class="bubble ${m.fromId === me.id ? 'mine' : 'theirs'}"><span>${esc(m.text)}</span>${refLink(state, m.ref)}<small>${timeAgo(m.createdAt)}</small></div>`).join('')
        : `<div class="empty">No messages yet. Break the ice with one tap below.</div>`}
    </div>
    <div class="quick" aria-label="Quick messages">${QUICK.map((q, i) => `<button class="qchip" data-action="chat.quick" data-i="${i}" data-id="${otherId}"><span>${q.emoji}</span> ${esc(q.text)}</button>`).join('')}</div>
    <form class="chat-form" data-form="chat.send" data-id="${otherId}">
      <div class="emojis" role="group" aria-label="Emoji">${EMOJIS.map((e) => `<button type="button" class="emo" data-action="chat.emoji" data-e="${e}" aria-label="Insert ${e}">${e}</button>`).join('')}</div>
      ${tagBar(state)}
      <div class="chat-row">${tagBtn()}<input name="text" placeholder="Message ${esc(first)}" maxlength="500" autocomplete="off" required>
        <button class="btn btn-primary" type="submit">Send</button></div>
    </form>
  </aside>`;
}

function groupDrawer(state, gid) {
  const me = currentUser();
  const g = (state.groups || []).find((x) => x.id === gid);
  if (!g || !g.memberIds.includes(me.id)) return '';
  const msgs = groupThread(state.messages, gid);
  const members = g.memberIds.map((id) => state.users.find((u) => u.id === id)).filter(Boolean);
  return `
  <div class="overlay" data-action="modal.close"></div>
  <aside class="drawer chat" role="dialog" aria-label="Group chat ${esc(g.name)}">
    <header><div class="chat-who"><span class="avstack">${members.slice(0, 3).map((u) => avatar(u, 30)).join('')}</span><div><h2>${esc(g.name)}</h2>
      <span class="muted small">${esc(members.map((u) => u.id === me.id ? 'You' : callName(u)).join(', '))}</span></div></div>
      <span class="chat-tools"><button class="btn btn-ghost small-btn" data-action="group.edit" data-id="${g.id}">Members</button>
      <button class="icon-btn" data-action="modal.close" aria-label="Close">${icon('close')}</button></span></header>
    <div class="bubbles" id="bubbles">
      ${msgs.length ? msgs.map((m) => { const u = state.users.find((x) => x.id === m.fromId); const mine = m.fromId === me.id;
        return `<div class="bubble ${mine ? 'mine' : 'theirs'}">${mine ? '' : `<b class="bwho">${esc(callName(u) || 'Someone')}</b>`}<span>${esc(m.text)}</span>${refLink(state, m.ref)}<small>${timeAgo(m.createdAt)}</small></div>`; }).join('')
        : `<div class="empty">No messages yet. Say hello to the group.</div>`}
    </div>
    <div class="quick" aria-label="Quick messages">${QUICK.map((q, i) => `<button class="qchip" data-action="group.quick" data-i="${i}" data-id="${g.id}"><span>${q.emoji}</span> ${esc(q.text)}</button>`).join('')}</div>
    <form class="chat-form" data-form="group.send" data-id="${g.id}">
      <div class="emojis" role="group" aria-label="Emoji">${EMOJIS.map((e) => `<button type="button" class="emo" data-action="chat.emoji" data-e="${e}" aria-label="Insert ${e}">${e}</button>`).join('')}</div>
      ${tagBar(state)}
      <div class="chat-row">${tagBtn()}<input name="text" placeholder="Message ${esc(g.name)}" maxlength="500" autocomplete="off" required>
        <button class="btn btn-primary" type="submit">Send</button></div>
    </form>
  </aside>`;
}

/** Create a group, or change the members of one you are in. Anyone on the platform can be added. */
function groupForm(state, gid) {
  const me = currentUser();
  const g = gid ? (state.groups || []).find((x) => x.id === gid) : null;
  const picked = new Set(ui.groupDraft || []);
  const people = state.users.filter((u) => u.active && u.id !== me.id).sort((a, b) => a.name.localeCompare(b.name));
  return `
  <div class="overlay" data-action="modal.close"></div>
  <div class="dialog" role="dialog" aria-label="${g ? 'Group members' : 'New group'}">
    <h2>${g ? 'Group members' : 'New group'}</h2>
    <form data-form="group.save" data-id="${g?.id || ''}">
      <label>Group name <input name="name" value="${esc(g?.name || '')}" placeholder="e.g. Module 4 video crew" maxlength="60" required></label>
      <fieldset class="pick"><legend>Add people <span class="muted small">(${picked.size} chosen)</span></legend>
        <input class="search" type="search" id="pick-q" placeholder="Search people" aria-label="Search people">
        <div class="pick-list">${people.map((u) => `<label class="check-row pick-row" data-n="${esc(u.name.toLowerCase())}"><input type="checkbox" name="m" value="${u.id}" ${picked.has(u.id) ? 'checked' : ''}> ${avatar(u, 24)} <span>${esc(u.name)}</span> ${roleChip(u.roleType)}</label>`).join('')}</div>
      </fieldset>
      <div class="form-actions"><button class="btn btn-primary" type="submit">${g ? 'Save' : 'Create group'}</button>
        <button class="btn btn-ghost" type="button" data-action="${g ? 'group.open' : 'modal.close'}" data-id="${g?.id || ''}">Cancel</button>
        ${g ? `<button class="btn btn-ghost" type="button" data-action="group.leave" data-id="${g.id}">Leave group</button>` : ''}
        ${g && canDeleteGroup(g, me) && !ui.modal.confirm ? `<button class="btn btn-danger-ghost" type="button" data-action="group.delask">Delete group</button>` : ''}</div>
      ${g && ui.modal.confirm ? `<div class="confirm-box"><b>Delete “${esc(g.name)}” for everyone?</b>
        <p class="small">The chat disappears for all ${g.memberIds.length} members. An admin can restore it from Trash.</p>
        <div class="form-actions"><button type="button" class="btn btn-danger" data-action="group.delete" data-id="${g.id}">Yes, delete it</button><button type="button" class="btn btn-ghost" data-action="group.delback">Keep it</button></div></div>` : ''}
    </form>
  </div>`;
}

const scrollBubbles = () => { const b = document.getElementById('bubbles'); if (b) b.scrollTop = b.scrollHeight; };

document.addEventListener('input', (e) => {
  if (e.target.id !== 'pick-q') return;
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll('.pick-row').forEach((r) => { r.hidden = !!q && !r.dataset.n.includes(q); });
});
document.addEventListener('change', (e) => {
  const box = e.target.closest?.('.pick-list input[type=checkbox]');
  if (!box) return;
  ui.groupDraft = [...document.querySelectorAll('.pick-list input:checked')].map((b) => b.value);
  const c = document.querySelector('.pick legend .small'); if (c) c.textContent = `(${ui.groupDraft.length} chosen)`;
});

Object.assign(actions, {
  'tag.toggle': () => { ui.tagOpen = !ui.tagOpen; ui.tagQ = ''; ui.focusTag = ui.tagOpen; ui.focusChat = !ui.tagOpen; rerender(); },
  'tag.pick': ({ type, id }) => {
    const ref = makeRef(data.getState(), type, id);
    if (!ref) { toast('That item no longer exists.'); return; }
    ui.chatTag = ref; ui.tagOpen = false; ui.tagQ = ''; ui.focusChat = true; rerender();
  },
  'tag.clear': () => { ui.chatTag = null; ui.focusChat = true; rerender(); },
  'group.new': () => { ui.groupDraft = []; ui.modal = { type: 'groupform' }; rerender(); },
  'group.edit': ({ id }) => { ui.groupDraft = data.getState().groups.find((g) => g.id === id).memberIds.filter((x) => x !== currentUser().id); ui.modal = { type: 'groupform', id }; rerender(); },
  'group.open': async ({ id }) => {
    ui.modal = { type: 'group', id }; ui.tagOpen = false; ui.chatTag = null;
    await markGroupRead(currentUser().id, id);
    rerender(); scrollBubbles();
  },
  'group.quick': async ({ id, i }) => {
    const g = data.getState().groups.find((x) => x.id === id), q = QUICK[Number(i)];
    await sendGroupMessage(currentUser(), g, `${q.emoji} ${q.text}`);
    rerender(); scrollBubbles();
  },
  'group.delask': () => { ui.modal = { ...ui.modal, confirm: true }; rerender(); },
  'group.delback': () => { ui.modal = { ...ui.modal, confirm: false }; rerender(); },
  'group.delete': async ({ id }) => {
    const ok = await deleteGroup(id, currentUser());
    ui.modal = null; toast(ok ? 'Group deleted. An admin can restore it.' : 'Only the person who made the group, or an admin, can delete it.'); rerender();
  },
  'group.leave': async ({ id }) => {
    if (!confirm('Leave this group? You will stop getting its messages.')) return;
    const g = data.getState().groups.find((x) => x.id === id);
    await updateGroup(id, { memberIds: g.memberIds.filter((x) => x !== currentUser().id) });
    ui.modal = null; toast('You left the group'); rerender();
  },
  'chat.open': async ({ id }) => {
    ui.modal = { type: 'chat', id }; ui.tagOpen = false; ui.chatTag = null;
    await markThreadRead(currentUser().id, id);
    rerender();
    scrollBubbles();
  },
  'chat.quick': async ({ id, i }) => {
    const to = data.getState().users.find((u) => u.id === id);
    const q = QUICK[Number(i)];
    await sendMessage(currentUser(), to, `${q.emoji} ${q.text}`);
    rerender(); scrollBubbles();
  },
  'chat.emoji': ({ e }) => {
    const input = document.querySelector('.chat-form [name=text]');
    if (!input) return;
    input.value += e;
    input.focus();
  },
});

inputs['chat.send'] = async (form) => {
  const to = data.getState().users.find((u) => u.id === form.dataset.id);
  const text = form.text.value;
  if (!text.trim()) return;
  form.text.value = '';
  const ref = ui.chatTag; ui.chatTag = null; ui.tagOpen = false;
  await sendMessage(currentUser(), to, text, ref);
  rerender(); scrollBubbles();
  document.querySelector('.chat-form [name=text]')?.focus();
};

inputs['group.send'] = async (form) => {
  const g = data.getState().groups.find((x) => x.id === form.dataset.id);
  const text = form.text.value;
  if (!text.trim()) return;
  form.text.value = '';
  const ref = ui.chatTag; ui.chatTag = null; ui.tagOpen = false;
  await sendGroupMessage(currentUser(), g, text, ref);
  rerender(); scrollBubbles();
  document.querySelector('.chat-form [name=text]')?.focus();
};
inputs['group.save'] = async (form) => {
  const me = currentUser(), fd = new FormData(form), ids = fd.getAll('m');
  const id = form.dataset.id;
  if (!id) {
    const g = await createGroup({ name: fd.get('name'), memberIds: ids }, me);
    if (!g) return toast('Pick at least one person to chat with.');
    ui.groupDraft = null; toast(`Group “${g.name}” created`);
    return actions['group.open']({ id: g.id });
  }
  await updateGroup(id, { name: fd.get('name'), memberIds: [me.id, ...ids] });
  ui.groupDraft = null; toast('Group updated');
  actions['group.open']({ id });
};

// Typing in the picker only swaps the result list. A full redraw would steal focus on every key.
document.addEventListener('input', (e) => {
  if (!e.target.matches?.('#tag-q')) return;
  ui.tagQ = e.target.value;
  const ul = document.getElementById('tag-results');
  if (ul) ul.innerHTML = pickRows(data.getState(), ui.tagQ);
});
