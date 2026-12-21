// DART's server side: sends the emails. Two jobs, both read and write Firestore with the Admin SDK.
//
//   emailOnNotification   a notification was created -> email it right away if this person's settings say so
//   dailyRecap            every 15 minutes: send the morning recap to people whose time has come
//   calendarFeed          a private link that Google Calendar subscribes to: one person's open tasks (see docs/CALENDAR.md)
//
// Nothing here can be reached from the web: both run only when Firestore changes or the clock says so.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onRequest } from 'firebase-functions/v2/https';
import { buildIcs } from './src/ics.js';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { makeMailer } from './src/mail.js';
import { blockersFor, dueTodayFor, emailPlan, localParts, notificationEmail, overdueFor, prefsOf, recapDue, recapEmail } from './src/logic.js';

initializeApp();
const db = getFirestore();

// Where the functions run. Keep it the same region as the Firestore database (see docs/EMAIL.md).
const REGION = 'asia-east1';

const SMTP_HOST = defineString('SMTP_HOST');
const SMTP_PORT = defineString('SMTP_PORT', { default: '587' });
const SMTP_USER = defineString('SMTP_USER');
const MAIL_FROM = defineString('MAIL_FROM');
const APP_URL = defineString('APP_URL');
const TIMEZONE = defineString('TIMEZONE', { default: 'Asia/Manila' });
const SMTP_PASS = defineSecret('SMTP_PASS');

const mailer = () => makeMailer({ host: SMTP_HOST.value(), port: SMTP_PORT.value(), user: SMTP_USER.value(), pass: SMTP_PASS.value(), from: MAIL_FROM.value() });
const userById = async (id) => (await db.collection('users').where('id', '==', id).limit(1).get()).docs[0];

/** A notification appears: email it now when the person's settings say "right away". */
export const emailOnNotification = onDocumentCreated({ document: 'notifications/{id}', region: REGION, secrets: [SMTP_PASS] }, async (event) => {
  const snap = event.data;
  const n = snap?.data();
  if (!n || n.emailed || !n.userId) return;
  const doc = await userById(n.userId);
  const user = doc?.data();
  if (!user?.active || !user.email) return;
  if (emailPlan(prefsOf(user), n.type) !== 'now') return;
  try {
    await mailer()(user.email, notificationEmail(user, n, APP_URL.value()));
    await snap.ref.update({ emailed: true });
  } catch (e) {
    logger.error('notification email failed', { notification: event.params.id, error: String(e) });
  }
});

/** The morning recap: unsent notifications, overdue and due-today tasks, and open blockers for managers. */
export const dailyRecap = onSchedule({ schedule: 'every 15 minutes', timeZone: 'UTC', region: REGION, secrets: [SMTP_PASS] }, async () => {
  const now = new Date();
  const tz = TIMEZONE.value();
  const { ymd } = localParts(now, tz);
  const users = (await db.collection('users').where('active', '==', true).get()).docs;
  const due = users.filter((d) => d.data().email && recapDue(prefsOf(d.data()), now, tz, d.data().lastRecapOn));
  if (!due.length) return;

  const [tasksSnap, projectsSnap] = await Promise.all([db.collection('tasks').get(), db.collection('projects').get()]);
  const tasks = tasksSnap.docs.map((d) => d.data());
  const projects = projectsSnap.docs.map((d) => d.data()).filter((p) => !p.deleted);
  const people = Object.fromEntries(users.map((d) => [d.data().id, d.data().name]));
  const send = mailer();

  for (const doc of due) {
    const user = doc.data();
    try {
      const unsent = (await db.collection('notifications').where('userId', '==', user.id).where('emailed', '==', false).get()).docs
        .filter((d) => emailPlan(prefsOf(user), d.data().type) === 'recap');
      const mail = recapEmail(user, {
        notifications: unsent.map((d) => d.data()), overdue: overdueFor(tasks, user.id, ymd), dueToday: dueTodayFor(tasks, user.id, ymd),
        blockers: blockersFor(user, tasks, projects), ymd, appUrl: APP_URL.value(), nameOf: (id) => people[id],
      });
      if (mail) await send(user.email, mail);
      const batch = db.batch();
      unsent.forEach((d) => batch.update(d.ref, { emailed: true }));
      batch.update(doc.ref, { lastRecapOn: ymd });
      await batch.commit();
    } catch (e) {
      logger.error('recap failed', { user: user.id, error: String(e) });
    }
  }
});

/**
 * Someone's tasks as a calendar. The link carries a long random token that only that person can create
 * (calFeeds/{userId}); resetting it in the app makes the old link stop working. Anyone with the link can see task titles.
 */
export const calendarFeed = onRequest({ region: REGION, invoker: 'public', cors: false }, async (req, res) => {
  const token = String(req.query.t || '');
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) { res.status(404).send('Not found'); return; }
  try {
    const feed = (await db.collection('calFeeds').where('token', '==', token).limit(1).get()).docs[0]?.data();
    const user = feed ? (await userById(feed.userId))?.data() : null;
    if (!user?.active) { res.status(404).send('Not found'); return; }
    const [tasks, projects] = await Promise.all([
      db.collection('tasks').where('assigneeId', '==', user.id).get().then((s) => s.docs.map((d) => d.data())),
      db.collection('projects').get().then((s) => s.docs.map((d) => d.data())),
    ]);
    res.set('Content-Type', 'text/calendar; charset=utf-8').set('Cache-Control', 'private, max-age=600');
    res.status(200).send(buildIcs({ user, tasks, projects, appUrl: APP_URL.value() }));
  } catch (e) {
    logger.error('calendar feed failed', { error: String(e) });
    res.status(500).send('Something went wrong');
  }
});
