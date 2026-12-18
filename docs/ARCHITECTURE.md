# DART architecture

Plain JavaScript modules, built with Vite, hosted on GitHub Pages, data in Firebase.
No framework: every screen is a function that returns HTML, so there is little to learn.

## Folders

| Folder | What lives there | Touches the database? |
|---|---|---|
| `src/domain/` | The rules: workdays, dependencies, date cascade, templates, progress, "what happens when a task changes". Pure functions, fully tested (`npm test`). | No |
| `src/data/` | **The data layer.** `index.js` picks an adapter. `adapters/memory.js` (prototype) and `adapters/firebase.js` (build phase) expose the same methods. | Yes, only here |
| `src/services.js` | Glue: calls a domain function, then saves the result through the data layer. | Via `data` |
| `src/views/`, `src/components/` | Screens and reusable pieces. They call services, never the database. | No |
| `scripts/` | Server-side jobs run by GitHub Actions: backup, restore, email delivery, first-admin setup. | Yes (Admin SDK) |
| `firestore.rules` | Who may read and write what. | n/a |
| `.github/workflows/` | Deploy, nightly backup, notification email. | n/a |

## Moving to another database

Rewrite `src/data/adapters/` only. Nothing in `domain/`, `views/` or `services.js` needs to change.

## How a task change flows

1. Someone clicks Done. The view calls `completeTask()` in `services.js`.
2. `changeTask()` (domain, pure) applies it, re-runs `scheduleProject()` to cascade dates, and works out who must be notified.
3. `data.batch()` saves tasks, notifications and an activity entry in one atomic write.
4. Everyone's screen updates live. A scheduled job emails anything not yet emailed.

## Projects, templates, standalone tasks

- A **project** has a `kind` (Course, Event, Training, Other) and is built from a **project template**.
- A **workflow** is a reusable group of tasks (role, target workdays, what it waits for). Each becomes a milestone.
  Tasks and parts may only depend on items listed above them, so loops are impossible.
- A **standalone task** has `projectId: null`: no template, no dependencies, dates set by hand. Anyone can create one
  for themselves; supervisors can assign to anyone. Completing it notifies the creator.

## Safety

- Delete is a soft delete (`deleted` field). Only admins can purge from Trash (`firestore.rules`).
- Every change is in the activity log.
- Nightly export to a private repo (`backup.yml`); `restore.mjs` loads a file back.
- Roles: admin, pm, member. Enforced by Firestore rules, not just hidden buttons.

## Adding things

- **A new template:** use Templates in the app (workflows = groups of tasks, project templates = recipes made of workflows). They are data, stored in `workflows` and `projectTemplates`. Starter ones live in `src/domain/templates.js`.
- **A new role:** Admin > Roles. Roles are data (`settings.roles`).
- **A new colour theme:** add a `:root[data-theme="x"]` block of variables in `src/styles/app.css` and an entry in `src/theme.js`.
- **A new screen:** add `src/views/x.js`, register it in `ROUTES` in `src/main.js`, add a nav entry in `components/shell.js`.
- **A new rule about tasks:** add it in `src/domain/` with a test in `tests/`.

## Templates: three boxes, shared by reference

Project template → module template → milestone template (`workflows`) → tasks. Modules and milestones can repeat
(`repeat`, `stagger`, `after`; titles use `{n}` for the repeat and `{m}` for the module number).
Boxes are referenced by id, so editing "Video" changes every template that uses it for **new** projects.
`instantiateProject` copies everything into the project at creation, so running projects are never touched.
"Make a copy" in the editor gives one template its own private version. Collections: `workflows`,
`moduleTemplates`, `projectTemplates` (backup schemaVersion 3).

Tasks are boxes as well (`taskTemplates`). A milestone's task keeps its fields inline plus `ref`; saving a task template pushes its fields to every milestone using it (`saveTemplateTree`). "Copy" on a task row detaches it with its own template.

## Who owns a template

Anyone active can create templates. Each box has `ownerId` and `visibility` (`private` | `team`; missing = team, the
starter set). Private boxes are visible only to their owner; sharing carries the whole tree below it. You may edit
what you own, or team boxes if you are a PM/admin. Anyone can "make my own copy" (private). A team template can't
depend on a private box, so saving or sharing one promotes the owner's private boxes it uses. Task fields are
resolved from task templates when a project is created, so private milestones never go stale.
Roles can be "N/A" (empty): no staffing row, no assignee.
