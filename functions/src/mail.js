import nodemailer from 'nodemailer';

/** One SMTP connection, built from the function's settings. Works with Google Workspace, SendGrid, Mailgun, Resend, Office 365... */
export function makeMailer({ host, port, user, pass, from }) {
  const transport = nodemailer.createTransport({ host, port: Number(port), secure: Number(port) === 465, auth: { user, pass } });
  return (to, { subject, text, html }) => transport.sendMail({ from, to, subject, text, html });
}
