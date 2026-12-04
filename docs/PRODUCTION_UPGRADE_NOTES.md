# OMS Production Upgrade Notes

This increment adds guarded DELETE operations for verticals, tasks, documents, teams,
participants and winner records. Deletions are manager-authorized and append an audit
record. Relationship guards return HTTP 409 rather than silently cascading operational
records. Existing PATCH routes remain the supported edit mechanism for tasks/documents,
and existing event/user/session editing routes remain available.

## Deployment gate (do not skip)
- Configure a persistent PostgreSQL DATABASE_URL and production secrets; never deploy with
  SQLite or development credentials.
- Apply Alembic migrations to the target database before switching traffic.
- Verify a least-privilege Core/Deputy/Coordinator/Volunteer matrix with real test accounts.
- Run `pytest -q`, `npm ci`, `npm run build`, and Playwright E2E in CI.
- Verify Vercel API service routing and SPA fallback on direct refresh of `/calendar`,
  `/duties`, `/issues`, `/events`, `/team`, `/more`.
- Confirm backup/restore, log retention, rate limits, upload size/type checks, and
  monitoring/alerting for 5xx and database saturation.
- Do not treat this ZIP as production-certified: a full npm install/build and browser
  E2E could not be completed in this execution environment.

## Known scope gaps against the Platform Specification
The specification calls for event-team portal accounts, request/approval workflows,
attachment-backed documents, registration import/export, readiness inputs across all
milestones, vertical-specific dashboards, real-time alerting, archive lifecycle, and
complete activity history. Current codebase includes some related data/API primitives,
but not all are fully surfaced as end-user workflows. Validate and finish these before
claiming complete feature parity.
