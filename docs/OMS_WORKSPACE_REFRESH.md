# Sports OMS workspace refresh

## What changed

- Reframed the desktop shell as a full-width operations workspace with a fixed department navigation rail and grouped destinations. Small screens retain the compact bottom navigation and use the More screen as the mobile workspace directory.
- Added Quick Jump (Ctrl/Cmd + K) to move between operational workspaces without hunting through menus.
- Added first-class task board, document library, event readiness and vertical directory screens using the existing FastAPI endpoints and persisted entities.
- Task board supports scoped task creation, editing (including event and vertical reassignment), assignee, priority, deadline, status workflow and manager-authorized deletion. Delete conflicts for dependencies remain enforced server-side.
- Document library supports search, creation, editing, status changes, versioned content updates and deletion. Server-side document version snapshots remain authoritative.
- Readiness view displays the eight configured checkpoints and the backend-calculated completion percentage. Sign-off requires a deliberate action and includes a reminder to verify evidence first.
- Vertical directory supports create, edit, lead assignment and guarded deletion. Backend prevents deleting a vertical while tasks reference it.
- Added an event-scoped registration data workspace for teams, participants and winners, including create, edit and delete actions. API validation rejects cross-event team or participant links, and edits are written to the audit log.
- Added workspace destinations to mobile More navigation so new screens are not desktop-only.
- Reworked visual tokens toward an understated forest/stone palette, compact labels, generous whitespace, calm cards and responsive grids. The design intentionally avoids gradient-heavy dashboard patterns.

## Department workflow coverage

The platform now surfaces the operational spine in one navigation structure:

1. Event creation and lifecycle, sessions and event links.
2. Event readiness checkpoints.
3. Task assignment and execution.
4. Vertical ownership.
5. Duty scheduling and calendar.
6. Issues and operational requests.
7. Documents and version history.
8. Team access and roles.
9. Import/export and audit trail.

Event registration records are now surfaced in the web UI. The API continues to enforce manager permissions and dependency-aware deletion.

## Verification

- Python bytecode compilation: passed.
- Backend test suite: 33 passed.
- Frontend TS/TSX transpilation syntax check: passed.
- Full Vite TypeScript production build: not verified in this environment because `npm ci` repeatedly timed out and the installed dependency tree did not contain Vite/React type packages. Run `npm ci && npm run build` in a network-enabled environment before deployment.
- Browser-level responsive and end-to-end verification: not run. Test at 360px, 390px, tablet width and desktop before release.

## Deployment notes

- This ZIP is a local source upgrade. It has not been pushed to GitHub or deployed to Vercel.
- Apply the repository migrations using the existing deployment procedure before running against a production database.
- Keep manager-only DELETE authorization and audit records. Prefer archive/deactivate for durable business records where the workflow needs history.
- Review API permission matrix and perform an authorized-role test pass before exposing the new pages to all roles.
