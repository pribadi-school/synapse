# Pribadi Synapse

The staff home for Pribadi School: one Google sign-in, every school app, and a personal workspace.

- **Hub and single sign-on.** Synapse is an OpenID Connect provider. Staff sign in once with their school account; connected apps open already signed in. See [docs/SSO.md](docs/SSO.md).
- **Work.** Tasks, delegation with acknowledgment and review, planner with free-slot suggestions, calendar, projects, inbox, quick capture in English and Indonesian.
- **Google Workspace.** Calendar (read and add, with Meet links), Gmail (read-only), Drive (file names only), Tasks (read-only). Each is connected separately by its owner.
- **Personal.** Habits, water, medication, guided breathing, reading room, weekly targets, journal, garden.
- **Management.** Division tree, workload, delegation, reports. Only shared tasks are visible.

## Privacy rules

Personal tasks, habits, medication, journals, reading and spiritual targets are only served to their owner; no role can open them in Synapse. Journal entries, medication names and Google access are encrypted in the database with `APP_KEY`. Someone with full access to the server could still decrypt them. All rules are enforced in `src/state.js` and `src/api.js`, never only in the browser.

## Structure

| Path | What it is |
| --- | --- |
| `app.js`, `src/` | Express server. `state.js` what each person may read, `api.js` changes, `sso.js` sign-in provider, `google.js` Workspace |
| `public/` | The interface, plain JavaScript with no build step |
| `migrations/` | Database schema, applied once each in order |
| `scripts/` | `migrate`, `seed-demo`, `deploy.sh`, `vendor` (fonts and icons) |
| `test/` | API and sign-in tests with a stand-in Google |

## Local development

Needs Node 20.12+ and MySQL or MariaDB.

```bash
npm install
cp .env.example .env      # NODE_ENV=development, BASE_URL=http://localhost:3040, DEV_LOGIN=1, database, APP_KEY
npm run migrate && npm run seed:demo
npm start
```

`TEST_DB_USER=root npm test` creates and removes its own databases (`synapse_test_*`). Set `TEST_DB_SOCKET` or `TEST_DB_PORT` if needed.

Deployment: [docs/DEPLOY.md](docs/DEPLOY.md). Design decisions: [docs/DESIGN.md](docs/DESIGN.md).
