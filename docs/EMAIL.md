# Email setup

DART sends two kinds of email from a small server-side piece (Firebase Cloud Functions, in `functions/`):

| Email | When |
|---|---|
| **Right away** | A notification appears and the person's settings say "right away". By default that is: a task assigned to them, a task ready for them, a blocker reported. People who chose "every notification" get all of them. |
| **Daily recap** | Each weekday, at the time the person chose (default 8:00, in the time zone below). Lists what happened since the last recap, their overdue and due-today tasks and, for project managers, open blockers on their projects. Nothing to say means no email. |

Chat messages are never emailed. Recipients always come from the People list, never from anything typed into the app.

Until this is deployed, nothing is sent: the in-app "email preview" still works but is only a preview.

## 1. Upgrade the Firebase project to Blaze (pay as you go)

Cloud Functions need it. A tool this size normally stays inside the free monthly allowance, but you do need a billing account.

1. [Firebase console](https://console.firebase.google.com/) → project **salt-dart3** → **Upgrade** (bottom left) → Blaze.
2. In the Google Cloud console, **Billing → Budgets & alerts**: create a budget (for example USD 5) with email alerts, so a mistake cannot become a surprise.

## 2. Check where your database lives

Firebase console → **Firestore Database** → the location is shown at the top (for example `nam5 (United States)` or `asia-southeast1`).

The functions must run in the matching region. `functions/index.js` has `const REGION = 'asia-east1'`, which is the region this project's database uses. If yours is different, change that line:

| Firestore location | `REGION` |
|---|---|
| `nam5` (United States) | `us-central1` |
| `asia-east1` (Taiwan) | `asia-east1` |
| `eur3` (Europe) | `europe-west1` |
| `asia-southeast1` (Singapore) | `asia-southeast1` |

## 3. Choose where mail is sent from

You need an SMTP login. Two realistic options:

**A. A Google Workspace mailbox (simplest).** Create a mailbox such as `dart@yourorg.edu`.
1. Sign in to it, turn on 2-Step Verification.
2. Go to <https://myaccount.google.com/apppasswords>, create an app password named "DART", copy the 16 characters.
3. Use host `smtp.gmail.com`, port `587`, user `dart@yourorg.edu`, and that app password.
4. If the app-passwords page is missing, your Workspace admin has switched it off: ask IT to allow it, or use option B.
5. Workspace allows about 2,000 messages a day per mailbox, far more than you need.

**B. A mail service (SendGrid, Mailgun, Resend, Office 365...).** Use its SMTP host, port and credentials. To send "from" your own domain, IT must add the SPF/DKIM records the service gives you; otherwise messages land in spam.

## 4. Deploy (on your own computer, once)

You need Node 20 or newer on your computer (the functions themselves run on Node 22 at Google). Then:

```bash
npm install -g firebase-tools
git clone https://github.com/salt-studiohub/salt-dart.git
cd salt-dart/functions
npm install
cp env.example .env
```

Edit `functions/.env` (it is ignored by git; this repository is public): your SMTP host, port, user, the "from" line, your site address (`APP_URL`) and the time zone.

```bash
firebase login
firebase use salt-dart3
firebase functions:secrets:set SMTP_PASS
firebase deploy --only functions
```

`SMTP_PASS` is asked for interactively and stored in Google Secret Manager. Never put it in a file or in chat. The first deploy may ask to enable some Google Cloud services (say yes) and can fail once while permissions settle: run the deploy again.

## 5. Check that it works

- **Right away:** from a second account, assign yourself a task. The email should arrive within a minute.
- **Recap:** open DART → account menu → **Email settings**, set the daily time to a few minutes ago (weekday), then wait up to 15 minutes. A recap is sent in the three hours after the chosen time, once a day.
- **Logs:** Firebase console → **Functions** → each function → **Logs**, or `firebase functions:log`.

## Good to know

- **Weekends:** no recap on Saturday or Sunday. Right-away emails still go out.
- **Time zone:** one for everyone, the `TIMEZONE` setting (default `Asia/Manila`).
- **Wrong or no mail?** Check the logs first. Usual causes: wrong app password, a "from" address the SMTP account may not send as, or messages in spam.
- **Switching it off:** `firebase functions:delete emailOnNotification dailyRecap --region us-central1` (use your region, `asia-east1` for this project).
- **Cost:** the recap job wakes every 15 minutes and reads the user list, and reads tasks only when someone's recap is due.
