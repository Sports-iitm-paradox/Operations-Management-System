# Sports OMS — Operations Management System

Repository includes the existing FastAPI backend and Vite web frontend, the integrated operational modules, and an Expo/React Native companion app.

## Existing web application

- Frontend: `frontend/` (Vite + React)
- Backend: `festops/` (FastAPI + SQLAlchemy)
- API prefix: `/api/v1`
- Deployment: Vercel multi-service configuration in `vercel.json`

## Added backend modules

New routes/models for Verticals, Tasks, Event Readiness milestones, Document Repository/version history, and Event Registration (Teams, Participants, Winners) are integrated in `festops/routes_ext.py` and `festops/models_ext.py`. Their router is included by `festops.main`; policy entries are in `festops/security.py`; PostgreSQL migration is `migrations/versions/0003_ops_modules.py`.

## Database migration

For an existing deployment, set `DATABASE_URL` to the production PostgreSQL connection string and run:

```bash
alembic upgrade head
```

Do this before deploying code that exposes the extension endpoints. SQLite local/test startup uses `Base.metadata.create_all`; production PostgreSQL remains migration-managed.

## Mobile app

The Expo companion application is in `mobile-app/`. See [mobile-app/README.md](mobile-app/README.md). Its API base URL is configured in `mobile-app/app.json` under `expo.extra.apiBaseUrl`.

## Local checks

```bash
pip install -r requirements-dev.txt
PYTHONPATH=. pytest -q
cd frontend && npm install && npm run build
cd ../mobile-app && npm install && npx expo start
```

## Deployment cautions

- Set production `JWT_SECRET` and `DATABASE_URL` in Vercel environment variables.
- Apply Alembic migrations before serving the newly integrated endpoints.
- Validate role-based flows and mobile device permissions on a staging deployment.
- The mobile bundle is a companion app; it does not replace the existing Vercel web frontend.

## UI / routing patch

See [Upgrade Notes v2](docs/UPGRADE_NOTES_V2.md) for the SPA hard-refresh fix, responsive shell improvements, regression test, and deployment smoke-test checklist.
