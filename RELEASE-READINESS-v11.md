# Sports OMS v11 — Production Release Readiness

This release consolidates the installable responsive shell (v10) with a reproducible local verification path and deployment smoke check. It does **not** claim a live deployment or verified production database.

## Local Windows verification

From PowerShell in the repository root:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\\scripts\\verify-release.ps1
```

The script creates `.venv` if absent, installs development requirements, compiles Python, runs pytest, performs `npm ci`, and runs the frontend production build. It fails fast on errors.

## API smoke test

Start the API using the project's documented launch method, then:

```powershell
.\\scripts\\health-check.ps1 -BaseUrl http://localhost:8000
```

For a same-origin deployment where frontend and API are served together, optionally:

```powershell
.\\scripts\\health-check.ps1 -BaseUrl https://your-domain.example -CheckFrontend
```

The health endpoint is `/api/v1/health`. A health response confirms process-level reachability only, not database readiness, schema compatibility, authentication, or every dependency.

## Deployment gates

Before promoting to production:

1. Review the target `DATABASE_URL` in the hosting dashboard without printing secrets to logs.
2. Take a database backup or confirm provider point-in-time recovery.
3. Run `python -m alembic current` and inspect migration history.
4. Apply `python -m alembic upgrade head` against the intended database only.
5. Run the health check and authenticate with a least-privileged test account.
6. Smoke-test create/update/delete for event, task, duty, issue, and readiness checkpoint as permitted by role.
7. Check audit entries, logs, and rollback/restore plan.
8. Confirm PWA install and offline fallback on one desktop Chromium and one mobile browser.
9. Verify API responses are never cached by the service worker.
10. Monitor errors after deployment.

Do not use `alembic stamp head` to hide a migration mismatch. Do not run `downgrade base` against production as a verification step.

## CI

GitHub Actions workflow runs backend tests, PostgreSQL migration checks, frontend build, and Playwright workflow. CI results are authoritative only after the workflow actually runs on the repository.

## PWA boundary

The service worker caches only app shell/static assets and excludes `/api/` responses. Offline mode is an explanatory shell, not offline-first record editing. Writes and operational records require connectivity.
