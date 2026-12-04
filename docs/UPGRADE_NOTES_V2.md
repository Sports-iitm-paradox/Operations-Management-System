# OMS Upgrade Notes — Deep-link and responsive shell patch

## Fixes

- Added a service-scoped Vercel SPA fallback so React Router paths such as `/calendar`, `/duties`, `/issues`, and `/team` serve the Vite application shell on direct navigation and hard refresh. Static asset requests continue to resolve as files before the fallback.
- Added a React Router catch-all redirect for unknown authenticated client-side paths instead of leaving an empty route view.
- Prevents an already authenticated browser session from presenting the login form when `/login` is visited.
- Added a Playwright regression test for authenticated deep-link hard reload.
- Reworked desktop presentation from a narrow centered mobile-frame layout to a responsive application shell with a desktop side navigation; mobile keeps bottom tabs.
- Refined UI tokens to a restrained green/neutral operations palette, reduced visual noise, and added keyboard focus visibility.

## Deploy

1. Push the repository and deploy a Vercel Preview first.
2. Confirm the Vercel project is configured to build the repository as **Services** (the repository uses Vercel Services for the FastAPI + Vite monorepo).
3. Test direct URL entry and hard reload on `/calendar`, `/duties`, `/issues`, `/team`, and `/events`.
4. Verify `/api/v1/health` (or the health endpoint configured by this backend) independently; the frontend fallback must not swallow `/api/*`.
5. Promote only after auth, role access, CRUD workflows, and production DB migration status have been checked.

## Verification

- Backend automated suite: 32 passed.
- Vercel service routing JSON parses.
- Full frontend `npm run build` and Playwright run could not be executed in this environment because dependency installation from npm timed out. Run these in CI or locally before promoting:
  `cd frontend && npm ci && npm run build && npm run e2e`

No claim is made that every production workflow has been exhaustively certified; use a Preview deployment and smoke-test against a staging database before release.
