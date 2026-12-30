# Sports OMS

Sports OMS is an operations management system for coordinating events, staff, duties, issues, tasks, inventory, and event information. It includes a web application, a FastAPI backend, and a companion mobile app.

## Applications

| Path | Purpose | Stack |
| --- | --- | --- |
| `festops/` | API, business rules, authentication, and database models | FastAPI, SQLAlchemy |
| `frontend/` | Web application | React, TypeScript, Vite |
| `mobile-app/` | Companion iOS and Android app | Expo, React Native |
| `migrations/` | PostgreSQL schema history | Alembic |
| `tests/` | Backend and workflow tests | pytest |

The API is served under `/api/v1`. Vercel routes the frontend and API using `vercel.json`.

## Features

- Events, sessions, calendar, duty assignment, attendance, and staffing
- Issues, escalations, venue dispatch, and inventory workflows
- Task assignment, progress updates, comments, dependencies, reusable templates, and workload views
- Event readiness checklists, documents and version history, teams, participants, and winners
- Announcements, in-app notifications, optional web push, imports, exports, and audit history
- Role and event-scoped access control

## Requirements

- Python 3.12
- Node.js 20 for the web frontend
- PostgreSQL for production; SQLite is supported for local development and tests
- Expo tooling for the optional mobile app

## Local development

### Backend

From the repository root, create and activate a virtual environment, then install the development requirements:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
$env:DATABASE_URL = "sqlite:///./festops.db"
python -m uvicorn festops.main:app --reload
```

The API runs at `http://localhost:8000`. Check `http://localhost:8000/api/v1/health` for API health and `http://localhost:8000/api/v1/ready` for database readiness. SQLite development startup creates the local schema automatically.

### Web frontend

In a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Vite serves the web app at `http://localhost:5173` and proxies `/api` requests to the backend on port 8000.

### Mobile app

```powershell
cd mobile-app
npm install
npx expo start
```

The mobile API URL is `expo.extra.apiBaseUrl` in `mobile-app/app.json`. For a local backend, use a LAN address that the phone can reach; `localhost` on the phone points to the phone itself.

## Configuration and secrets

Set configuration through environment variables or your hosting provider. `.env.example` documents the available variables. Never commit `.env.local`, `.env`, database URLs, JWT secrets, cron secrets, or VAPID private keys.

Production requires:

- `DATABASE_URL`: Neon PostgreSQL connection string; use the pooled connection string for serverless deployments.
- `JWT_SECRET`: a unique secret, for example from `openssl rand -hex 32`.
- `CRON_SECRET`: a separate unique secret used to authorize scheduled jobs.
- `ENV=production`.

Optional settings include `EVENT_TZ` (defaults to `Asia/Kolkata`), `JWT_TTL_MIN` (defaults to 720 minutes), `ENABLE_DOCS`, `CORS_ORIGINS`, and the three `VAPID_*` settings for web push. API documentation is disabled by default in production.

## Database migrations

Production PostgreSQL schema changes are migration-managed. Apply migrations before deploying code that requires them:

```powershell
$env:DATABASE_URL = "<your Neon pooled connection string>"
alembic current
alembic upgrade head
alembic current
```

The current revision should be `0018` or later. Do not use `alembic stamp head` to repair a missing schema; it marks revisions as applied without creating their tables or columns. Back up the production database before applying migrations.

Revision `0017` adds task-template deadline offsets. Revision `0018` removes the unused recurrence table and task linkage fields. Existing tasks remain; saved recurrence schedules are removed.

## Vercel and Neon deployment

1. Create a Neon PostgreSQL project and configure its pooled connection string as `DATABASE_URL` in Vercel.
2. Configure `JWT_SECRET`, `CRON_SECRET`, and `ENV=production` in Vercel project settings.
3. From the repository root, run `alembic upgrade head` with `DATABASE_URL` set to the production Neon database.
4. Deploy the repository to Vercel.
5. Verify `https://YOUR-DEPLOYMENT/api/v1/ready` returns `{"status":"ready"}`.
6. Create the first Core account once:

```powershell
$env:BOOTSTRAP_PASSWORD = "<a strong one-time bootstrap password>"
python -m festops.cli bootstrap-core --email you@example.com --name "Your Name"
Remove-Item Env:BOOTSTRAP_PASSWORD
```

### Scheduled jobs

Configure a scheduler to call this endpoint every five minutes:

```text
GET https://YOUR-DEPLOYMENT/api/v1/jobs/escalate
Authorization: Bearer YOUR_CRON_SECRET
```

This endpoint processes issue escalations. The repository does not configure a Vercel Cron job. To publish scheduled announcements, send duty and task deadline reminders, and check venue dispatch SLAs, also call the notification job every five minutes:

```text
POST https://YOUR-DEPLOYMENT/api/v1/internal/notification-jobs
x-cron-secret: YOUR_CRON_SECRET
```

## Testing and verification

Run backend tests:

```powershell
$env:PYTHONPATH = "."
pytest -q
```

Build the frontend:

```powershell
cd frontend
npm ci
npm run build
```

Run browser workflows after installing Playwright's Chromium browser:

```powershell
npx playwright install chromium
npm run e2e
```

GitHub Actions runs backend tests, PostgreSQL migration checks, the frontend build, and browser workflows on pushes and pull requests.

For a staging load check with 25 simulated users:

```powershell
python scripts/loadtest.py https://YOUR-DEPLOYMENT user@example.com "YOUR_TEST_PASSWORD" 25 60
```

Use a dedicated test account and run load tests against staging or during a planned verification window.

## Operations

- The API exposes `/api/v1/health` for a basic health check and `/api/v1/ready` for a database readiness check.
- Screens use bounded polling; responses are gzip-compressed and static assets are cacheable.
- Keep a recent PostgreSQL backup before production migrations. Use Neon point-in-time recovery and a separate `pg_dump` backup for important release windows.
- Review CI and staging results before promoting a deployment. Verify role and event access with representative accounts.
- The mobile app is a companion client and does not replace the Vercel web application.

### Persistent sign-in

The web app stores its bearer token in browser local storage so closing/reopening the browser or installed app does not clear the session. The API token lifetime defaults to 365 days (`JWT_TTL_MIN=525600`). Signing out clears the stored token.

## Central event access and release notes

People & Access (`event_scopes`) is the canonical source for event-level access. A user's event scope is checked by event workspaces, event-scoped tasks, documents, issues, dispatch and inventory event operations. Removing an event from a user's scopes revokes that event access across those modules on the next request. Core and Deputy Core retain global access. The separate Full Inventory Access grant remains available for department-wide inventory administration.

Legacy event assignment and inventory-grant rows are backfilled into `event_scopes` by Alembic revision `0019`. After deploying this release, run `python -m alembic upgrade head` against the correct Neon database.

Task detail/read endpoints continue to conceal inaccessible task existence with HTTP 404. Task status and comment mutation endpoints return HTTP 403 for an existing personal task when the caller is not authorized.
