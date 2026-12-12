# Sports OMS — Professional UI/UX & Engineering Audit

## Scope
Reviewed repository source (React/Vite frontend, FastAPI backend, role policy, Vercel config, deployment docs, and existing tests). This is source-code review, not a live-site browser review.

## Product assessment
The system has a credible modular foundation: events, readiness, tasks, calendar, duties, staffing, issues, verticals, team/access, imports, exports, audit, documents and event registration. Avoid a rewrite; improve usability and reliability incrementally.

## Findings and recommended changes

### P0 — Release confidence
- Run frontend TypeScript/build and Playwright browser tests in CI. They were not successfully verified in this environment.
- Verify both clean-install and upgrade migration paths against PostgreSQL, including backup/restore.
- Exercise every role's access matrix, including direct API calls and cross-event object access.
- Confirm Vercel routing, deep-link refresh, API rewrites, cron auth, request correlation and error handling on staging.
- Add/verify login rate limits, session revocation/refresh policy and secure token handling. The inspected client stores bearer JWT in sessionStorage; consider HttpOnly Secure SameSite cookies or a carefully designed refresh-token strategy.
- Verify upload content-type/size checks, authorization on retrieval, retention and persistent storage.

### P1 — UX and information architecture
- Command centre should prioritize urgent exceptions, today's schedule, staffing gaps and readiness blockers.
- Keep one primary navigation pattern per breakpoint; role-filter items and ensure “More” is a curated secondary destination rather than a catch-all.
- Improve data tables: responsive horizontal scroll, sticky headers, compact row density, search/filter persistence, clear sorting and bulk operations where workflows justify them.
- Standardize empty, loading, error, retry and success states across modules.
- Make destructive actions reversible where possible; use confirmation and clear consequences.
- Use explicit ownership, deadlines, status and next-action labels in task/issue cards.
- Avoid ambiguous IDs as user-facing assignee labels; resolve display names where possible.
- Check modal focus trapping, escape behavior, keyboard navigation and screen-reader labels.

### P1 — Mobile operational usability
- Keep primary actions within thumb reach and tap targets at least 40–44px.
- Ensure forms don't overflow, long names wrap, and tables have a deliberate mobile strategy.
- Optimize duty check-in and issue logging for poor network conditions.
- Clearly communicate whether changes are saved, pending or failed.

### P2 — Product maturity
- Consider event-scoped notification preferences and escalation acknowledgements.
- Use push/realtime only where it improves operational latency; polling is acceptable if bounded and visibility-aware.
- Move high-volume attachments to object storage with signed URLs instead of growing relational database payloads.
- Add operational metrics: API latency/error rate, migration version, job last-run status and DB saturation.

## Patch included in this refresh
- Login is now a semantic form with email validation and native Enter-to-submit behavior, required fields, and a proper submit button.
- Responsive card grids and mobile spacing are tuned.
- Added focus-visible treatment, touch interaction affordances, horizontal table containment, overflow safeguards and reduced-motion support.
- Added this audit report.

## Validation performed
- Backend tests: **36 passed** with `PYTHONPATH=.`.
- Frontend npm install/build: **not verified**; dependency installation did not complete within the available execution window.
- Playwright E2E, mobile app, live deployment and production database: **not verified**.
- No production credentials or database were used.

## Honest release verdict
The source is a good candidate for continued development, but this refreshed archive should be treated as a tested backend + focused frontend refinement, not as a certified production release. Run `npm ci && npm run build && npm run e2e` and stage the migration/deployment checks before promotion.

## Ground-operations usability pass (December 2026)

Added a persistent, thumb-reachable **Quick actions** launcher throughout the authenticated workspace. It exposes incident capture, staffing control, duty roster, command centre, and schedule in one tap; on mobile it is positioned above the bottom navigation. Incident capture opens the existing issue form directly from the launcher, and its fields now explain what information is needed (event, short summary, location/impact description). This is intentionally a shortcut layer over existing workflows rather than a second, disconnected reporting system.

### Validation
- Backend automated tests: 36 passed.
- Frontend production build: **not verified**. `npm ci` repeatedly timed out in this environment; the partial dependency tree lacks `vite/client`, so `tsc` stops before compiling project code. This is an environment/dependency installation failure, not a successful build.
- ZIP integrity check performed after packaging.

### Ground-use caveat
This pass improves navigation and speed of access, but it does not establish offline-first incident submission, queued writes, push alerts, or guaranteed field connectivity. Use the live deployment in a staging rehearsal with representative accounts and weak-network conditions before relying on it during Paradox.
