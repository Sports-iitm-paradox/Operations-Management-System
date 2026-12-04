# Sports OMS v8 — reliability and control upgrade

This release focuses on operational integrity rather than adding more screens.

## Changes
- Task create/update validates referenced event, vertical and active assignee before writing.
- Task create/update/status/dependency actions emit audit records.
- Dependency creation rejects self-links and transitive cycles, preventing impossible task graphs.
- API errors preserve server error codes and correlation/request IDs; network failures are explicitly distinguished from HTTP errors.
- Readiness handles empty event collections and offers independent retry for event discovery and the selected event's checkpoints.
- Windows PowerShell bootstrap and guarded migration scripts are included so developers do not need to guess venv paths or invoke a globally installed `alembic` command.

## Correct local Windows setup
From the repository root:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\setup-local.ps1
.\scripts\migrate.ps1 -Target local
```

Production migration requires a verified production `DATABASE_URL`, a backup, and explicit typed confirmation:

```powershell
.\scripts\migrate.ps1 -Target production
```

The script deliberately does not use `alembic stamp` and does not auto-migrate on app startup.

## Strong-system architecture direction
1. **Domain integrity:** validate references and lifecycle transitions at the API boundary; DB constraints remain the final guard.
2. **Observability:** request correlation IDs, structured logs, meaningful health/readiness checks, and supportable error references.
3. **Authorization:** role/ownership enforcement on every write, including scoped event visibility; deny by default.
4. **Auditability:** append-only activity records for consequential mutations, with before/after deltas and actor.
5. **Reliability:** explicit migration ownership, backups, rollback/recovery playbooks, no schema mutation during production startup.
6. **Workflow engine:** later phase should formalize event lifecycle, readiness gates, task dependencies, escalation SLAs and immutable sign-offs.
7. **Quality gates:** backend tests, frontend type/build, migration-from-empty and migration-from-previous-version tests, plus browser smoke tests before deployment.

## Release verification status
Backend syntax/tests and frontend production build must be run in the target CI environment. A ZIP or source edit is not evidence that Vercel deployed it. The production database revision and Vercel deployment commit must be checked independently.
