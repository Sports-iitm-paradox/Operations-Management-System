# v16: Visual corrections and readiness schema deployment

## Visual fixes
- Removed the remaining green legacy hero treatment from the Overview's next-duty card.
- Explicitly set Command Centre hero heading and supporting text colors for readable contrast.
- Unified Command Centre and Readiness hero surfaces with the navy/blue application palette.
- Replaced green readiness completion styling with restrained blue status styling.

## Readiness API failure: required production check
The repository contains Alembic revision `0003` (`migrations/versions/0003_ops_modules.py`), which creates `event_milestones` and related feature tables. The Readiness endpoint queries `event_milestones`. If production is still at revision `0002` or earlier, the endpoint will fail with a database relation/table-not-found error. The screenshot alone does not prove that this is the exact cause; inspect the server log using the request reference.

Before deploying:
1. Take a database backup/snapshot.
2. Confirm current revision: `alembic current`
3. Inspect pending revisions: `alembic history`
4. Apply the repository migrations: `alembic upgrade head`
5. Confirm revision `0003` is applied and `event_milestones` exists.
6. Smoke-test `GET /events/{event_id}/readiness` and milestone completion using an authorized account.
7. Deploy frontend only after API smoke tests pass.

Do not use `Base.metadata.create_all()` as a production migration mechanism. It is only invoked for SQLite in this codebase; PostgreSQL is explicitly Alembic-managed.

## Important
This package cannot migrate or inspect the hosted production database. The deployment migration must be run against the configured production `DATABASE_URL` by an authorized operator, with backup and log access.
