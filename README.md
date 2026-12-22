# DART: Design & Development Accountability Tracker (rebuild prototype)

Project management for instructional design teams (and any other team project): editable templates for
courses, events, trainings or anything else, role-based tasks, dependencies that cascade dates and notify
the next person, standalone tasks that belong to no project, and a PM portfolio view.

Six calm colour themes (Aqua Splash by default, Stone, Mist, Peach, Lavender, Midnight) are chosen per person from the top bar.

## Run the prototype (offline, no accounts needed)

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # domain logic tests
```

The prototype keeps demo data in your browser. "Sign in with Google" lets you pick a demo person
to see each role's view. Demo data is fictional. Use Admin > Reset demo data to start over.

See `docs/ARCHITECTURE.md` for how it is organised and how it will connect to Firebase.

## Email

Real emails (instant alerts and the daily recap) come from Cloud Functions in `functions/`. Setup guide: [docs/EMAIL.md](docs/EMAIL.md).

Google Calendar link and Drive file picker: [docs/GOOGLE.md](docs/GOOGLE.md).

Tests: `npm test` runs the fast logic tests. `npm run e2e` drives the real screens in a browser (desktop and phone sizes) against the offline demo; on first use run `npx playwright install chromium`. GitHub runs both before every deploy. The site is installable as an app on phones and computers.
