# Deploying Synapse on cPanel

Live address: `https://synapse.pribadidepok.sch.id`. Code: `~/repositories/synapse`. Settings: `~/repositories/synapse/.env` (server only).

## Update

```bash
bash ~/repositories/synapse/scripts/deploy.sh
```

## Turn on Google sign-in (once)

1. [Google Cloud Console](https://console.cloud.google.com/), signed in with a school administrator account. Choose or create a project that belongs to the school organization.
2. **Google Auth Platform → Audience: Internal.** Only school accounts can then sign in, and Google does not require an app review for Gmail access.
3. **APIs & Services → Library:** enable Google Calendar API, Gmail API, Google Drive API and Google Tasks API.
4. **Data access:** add `openid`, `email`, `profile`, `calendar.events`, `gmail.readonly`, `drive.metadata.readonly`, `tasks.readonly`.
5. **Clients → Create client → Web application.** Authorized redirect URI, exactly:
   `https://synapse.pribadidepok.sch.id/auth/google/callback`
6. In cPanel File Manager (show hidden files), edit `repositories/synapse/.env`: fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ADMIN_EMAILS` (your own school address first).
7. Run the update command above. Sign in; Administration appears in the menu.

If the Workspace administrator restricts third-party apps, also allow the client ID under Admin console → Security → API controls.

## URL Whitelist (optional)

See [WHITELIST.md](WHITELIST.md).

## Google weather forecast (optional)

The dashboard uses Open-Meteo until a Google key is set, and falls back to it if Google fails.

1. In the same Google Cloud project, enable billing (Google requires it, with a free monthly allowance) and enable **Weather API**.
2. **APIs & Services → Credentials → Create credentials → API key.** Under *API restrictions*, allow only Weather API.
3. In `.env`, set `GOOGLE_WEATHER_KEY=` to that key, then run the update command.

For Indonesia, Google allows this data for internal use only: keep it on signed-in staff pages.

## First steps as administrator

1. **People:** set roles. Give principals and the head of school *School leadership*.
2. **Organization:** place people in divisions and mark the heads.
3. **Apps & Sign-in:** check the tiles, then connect apps one by one ([SSO.md](SSO.md)).

## Setting up from nothing

1. cPanel → Domains: create the subdomain. Its document root holds only what cPanel puts there.
2. MySQL Databases: a database and its own user with all privileges on it.
3. `git clone https://github.com/pribadi-school/synapse.git ~/repositories/synapse`
4. Setup Node.js App: Node 24, Production, root `repositories/synapse`, startup file `app.js`.
5. `cp .env.example .env`, fill it in, `chmod 600 .env`, then run the update command.

## Keep safe

- `APP_KEY`: without it, journals, medication names and Google connections cannot be read. Store a copy with the school's passwords. Never change it on a live database.
- Back up the database (cPanel → Backup).
- If pages answer 503, look at `stderr.log` and at cPanel → Resource Usage: all school apps share one process limit.
