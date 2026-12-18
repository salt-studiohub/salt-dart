// Email delivery for notifications. Run by .github/workflows/notify.yml every ~10 minutes.
//
//  1. Finds notifications with emailed == false (written by the app when a task changes)
//  2. Sends ONE email per person listing everything new (so nobody gets ten emails at once)
//  3. Marks them emailed
//  4. Once each weekday morning (MORNING_DIGEST=1), also reminds people of overdue and due-today tasks
//
// Needs: FIREBASE_SERVICE_ACCOUNT, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, APP_URL
// SCAFFOLD: written for the build phase. GitHub's scheduler is best-effort, so expect delivery
// within roughly 5 to 15 minutes, occasionally longer.

import admin from 'firebase-admin';
import nodemailer from 'nodemailer';

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const mail = nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

const users = new Map((await db.collection('users').get()).docs.map((d) => [d.data().id, d.data()]));
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

async function send(user, subject, lines) {
  await mail.sendMail({
    from: process.env.MAIL_FROM, to: user.email, subject,
    html: `<p>Hi ${esc(user.name.split(' ')[0])},</p>${lines.map((l) => `<p style="background:#eef0ff;border-left:3px solid #4f46e5;padding:8px 12px">${esc(l)}</p>`).join('')}
           <p><a href="${process.env.APP_URL}">Open DART</a></p>`,
  });
}

// 1-3: new notifications
const pending = await db.collection('notifications').where('emailed', '==', false).get();
const byUser = new Map();
pending.docs.forEach((d) => byUser.set(d.data().userId, [...(byUser.get(d.data().userId) || []), d]));
for (const [userId, docs] of byUser) {
  const user = users.get(userId);
  if (!user || !user.active) continue;
  await send(user, `You have ${docs.length} new ${docs.length === 1 ? 'update' : 'updates'} in DART`, docs.map((d) => d.data().text));
  const b = db.batch();
  docs.forEach((d) => b.update(d.ref, { emailed: true }));
  await b.commit();
}

// 4: morning reminder
if (process.env.MORNING_DIGEST === '1') {
  const today = new Date().toISOString().slice(0, 10);
  const open = (await db.collection('tasks').where('status', 'in', ['todo', 'inprogress']).get()).docs.map((d) => d.data()).filter((t) => !t.deleted);
  const mine = new Map();
  open.filter((t) => t.due && t.due <= today).forEach((t) => mine.set(t.assigneeId, [...(mine.get(t.assigneeId) || []), t]));
  for (const [userId, tasks] of mine) {
    const user = users.get(userId);
    if (user?.active) await send(user, 'Reminder: tasks due or overdue', tasks.map((t) => `${t.title} (due ${t.due})`));
  }
}
console.log(`Sent updates to ${byUser.size} people.`);
