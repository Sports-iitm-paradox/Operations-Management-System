# Integrated Operational Modules

This repository has the extension fully wired into the FastAPI app rather than left as a copy-in patch.

- `festops/models_ext.py`: extension SQLAlchemy models
- `festops/services_ext.py`: readiness scoring and milestone helper
- `festops/routes_ext.py`: `/api/v1` router for verticals, tasks, readiness, documents, teams, participants, winners
- `festops/main.py`: imports extension models (metadata registration) and mounts `api_ext`
- `festops/security.py`: deny-by-default policy additions
- `migrations/versions/0003_ops_modules.py`: PostgreSQL migration after revision `0002`
- `tests/test_ext.py`: extension API/permission tests

## Migration

Run `alembic upgrade head` against the deployment database before deploying the router. Rollback of revision 0003 removes the added module tables and their data, so take a backup and only downgrade intentionally.

## Added endpoints

```text
GET/POST/PATCH /api/v1/verticals
GET/POST/PATCH /api/v1/tasks (detail, status, comments, dependencies endpoints included)
GET /api/v1/events/{id}/readiness
POST /api/v1/events/{id}/milestones/{kind}/complete
GET/POST/PATCH /api/v1/documents (detail and versions endpoints included)
GET/POST /api/v1/events/{id}/teams
GET/POST /api/v1/events/{id}/participants
GET/POST /api/v1/events/{id}/winners
```

Read `festops/routes_ext.py` for the exact method/path/body contracts and `POLICY` in `festops/security.py` for role gates.
