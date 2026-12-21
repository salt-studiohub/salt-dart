# Google Calendar link and Google Drive picker

Two small features, set up separately.

## 1. "Add to Google Calendar" (My Work)

Each person turns on a private calendar link in **My Work → Add to Google Calendar**. Google Calendar subscribes to it and shows their open tasks (start date to due date) next to the rest of their week. Google re-reads the link every few hours.

How it works: the link points at the `calendarFeed` Cloud Function. It holds a long random token that is stored in `calFeeds/{userId}`, which only that person can read or change. "Make a new link" replaces the token (the old link stops working); "Turn off" deletes it.

### Publish it (once)

From your computer, in the repo folder, signed in as the project owner:

```bash
firebase deploy --only firestore:rules,functions
```

The rules add `calFeeds`. The functions deploy adds `calendarFeed` (public URL, but useless without a valid token). It uses the same `APP_URL` setting as the emails.

The app builds the link as `https://asia-east1-salt-dart3.cloudfunctions.net/calendarFeed?t=…`. If the deploy prints a different URL for `calendarFeed`, tell me and I will point the app at it (it can be overridden with `VITE_CALENDAR_FEED_URL`).

Anyone holding a person's link can read the titles of their tasks, so tell people to treat it like a password.

## 2. "Choose from Drive" (task link field)

A button next to a task's link box opens Google's own file picker. The chosen file's link is filled in. DART uses the narrow `drive.file` permission, so it only ever sees files people pick, never the rest of their Drive. Teammates still need the file shared with them in Drive to open it.

The button stays hidden until these two public values exist. Set them once:

1. Open <https://console.cloud.google.com/> and choose the **salt-dart3** project.
2. **APIs & Services → Library**: enable **Google Picker API** and **Google Drive API**.
3. **APIs & Services → OAuth consent screen**: if asked, choose **Internal** (only ateneo.edu accounts). Under *Data access*, choose **Add or remove scopes**, paste `https://www.googleapis.com/auth/drive.file` into **Manually add scopes** (the full address; a shortened one is rejected as invalid), then **Add to table**, **Update** and **Save**. Enable the Google Drive API first.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Add under *Authorized JavaScript origins*: `https://salt-studiohub.github.io` (your Pages address, no path). Copy the **Client ID**.
5. **Create credentials → API key**. Restrict it: *Websites* = `https://salt-studiohub.github.io/*`, and *API restrictions* = Google Picker API. Copy the key.
6. On GitHub: **repo → Settings → Secrets and variables → Actions → Variables → New repository variable**. Add `GOOGLE_CLIENT_ID` and `GOOGLE_API_KEY` with those values.
7. Re-run the latest **Deploy** workflow (or push anything to `main`).

Both values are public by design (they are visible in any website using the picker); the restrictions above are what protect them.
