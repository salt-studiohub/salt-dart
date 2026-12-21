import { callName } from './names.js';
// Team messages: pure logic. One message = one person to one person.
// Threads are not stored; a thread is just "every message between A and B".

import { newId } from './instantiate.js';
import { sanitizeRef } from './tags.js';

/** One-tap messages. Fun on purpose: the old DART won people over with its playfulness. */
export const QUICK = [
  { emoji: '🎉', text: 'Congrats, that was a big one!' },
  { emoji: '🙏', text: 'Thank you, you saved me!' },
  { emoji: '☕', text: 'Coffee break? My treat.' },
  { emoji: '💪', text: "You've got this." },
  { emoji: '🚀', text: "It's ready for you. Go go go!" },
  { emoji: '👀', text: 'Could you take a quick look?' },
  { emoji: '🧠', text: 'Big idea, can we chat?' },
  { emoji: '🙌', text: 'Great work today.' },
];

export const EMOJIS = ['😀', '😂', '🎉', '🙌', '👏', '🔥', '💡', '☕', '🙏', '🚀', '💪', '👀', '✅', '🌟', '🍕', '🫶'];

export const threadBetween = (messages, a, b) =>
  messages
    .filter((m) => (m.fromId === a && m.toId === b) || (m.fromId === b && m.toId === a))
    .sort((x, y) => x.createdAt - y.createdAt);

export const unreadFor = (messages, userId) => messages.filter((m) => m.toId === userId && !m.read);
export const unreadFrom = (messages, userId, fromId) => messages.filter((m) => m.toId === userId && m.fromId === fromId && !m.read);

/** The newest message in a thread, for the preview line. */
export const lastBetween = (messages, a, b) => threadBetween(messages, a, b).pop() || null;

/** Returns the message plus a bell notification for the recipient. */
export function buildMessage({ from, to, text, ref = null, now = Date.now(), idFn = newId }) {
  const body = String(text || '').trim().slice(0, 500);
  if (!body) return null;
  const id = idFn('m');
  const tag = sanitizeRef(ref);
  return {
    message: { id, fromId: from.id, toId: to.id, text: body, createdAt: now, read: false, ...(tag ? { ref: tag } : {}) },
    notification: {
      id: idFn('n'), userId: to.id, type: 'message', taskId: null, projectId: null, fromId: from.id,
      text: `${callName(from)}: ${body.length > 70 ? `${body.slice(0, 67)}…` : body}`,
      createdAt: now, read: false, emailed: true, // in-app only; chat is not emailed
    },
  };
}

// ---------- group chats ----------
// A group is { id, name, memberIds, createdBy, createdAt }. Its messages carry groupId instead of toId and
// `readBy` (everyone who has seen it), since "read" is per person here.

export function buildGroup({ name, memberIds, creator, now = Date.now(), idFn = newId }) {
  const title = String(name || '').trim().slice(0, 60);
  const ids = [...new Set([creator.id, ...memberIds])];
  if (!title || ids.length < 2) return null;
  return { id: idFn('g'), name: title, memberIds: ids, createdBy: creator.id, createdAt: now };
}
export const groupsOf = (groups, userId) => groups.filter((g) => !g.deleted && g.memberIds.includes(userId));
/** Deleting a group chat for everyone: the person who made it, or an admin. Anyone else can leave. */
export const canDeleteGroup = (g, me) => g.createdBy === me.id || me.permission === 'admin';
export const groupThread = (messages, groupId) => messages.filter((m) => m.groupId === groupId).sort((a, b) => a.createdAt - b.createdAt);
export const unreadInGroup = (messages, groupId, userId) => messages.filter((m) => m.groupId === groupId && m.fromId !== userId && !(m.readBy || []).includes(userId));
export const unreadGroupsFor = (messages, groups, userId) => groupsOf(groups, userId).reduce((n, g) => n + unreadInGroup(messages, g.id, userId).length, 0);

/** A group message plus a bell notification for every other member (in-app only, like direct messages). */
export function buildGroupMessage({ from, group, text, ref = null, now = Date.now(), idFn = newId }) {
  const body = String(text || '').trim().slice(0, 500);
  if (!body) return null;
  const tag = sanitizeRef(ref);
  const preview = body.length > 60 ? `${body.slice(0, 57)}…` : body;
  return {
    message: { id: idFn('m'), groupId: group.id, fromId: from.id, text: body, createdAt: now, readBy: [from.id], ...(tag ? { ref: tag } : {}) },
    notifications: group.memberIds.filter((id) => id !== from.id).map((userId) => ({
      id: idFn('n'), userId, type: 'message', taskId: null, projectId: null, fromId: from.id, groupId: group.id,
      text: `${group.name} · ${callName(from)}: ${preview}`, createdAt: now, read: false, emailed: true,
    })),
  };
}
