# Sports OMS v19 — Department Workflow Integration

Built on v18.

## Integrated frontend workflows
- Verticals screen now exposes a Manage members drawer: list assigned members, add active users, assign MEMBER/LEAD/DEPUTY_LEAD responsibility, and remove members.
- Event detail now exposes Accountability & POCs: list event assignments, add named role assignments, optionally associate a department vertical, and remove assignments.
- Existing event and vertical create/edit functions remain in place.
- React Query invalidation refreshes the affected membership/assignment views after mutations.

## Backend/API and data model
Uses v18 API and migration 0005 (`vertical_members`, `event_assignments`); no additional schema migration introduced in v19.

## Verification
- `PYTHONPATH=. python -m pytest -q`: 36 passed.
- `python -m compileall -q festops`: passed.
- `npm ci` timed out in this environment; frontend TypeScript/Vite build and browser E2E were not executed. Review/build in CI or a network-enabled environment before deploying.
- No Neon database or Vercel deployment was changed by this package.

## Deployment
1. Backup Neon.
2. If production is not at revision 0005, run `python -m alembic upgrade head` with production `DATABASE_URL`.
3. Build frontend (`cd frontend; npm ci; npm run build`).
4. Deploy and verify Verticals > Manage members and Event detail > Accountability & POCs with permitted and non-permitted roles.
