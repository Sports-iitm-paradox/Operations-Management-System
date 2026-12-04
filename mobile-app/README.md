# Sports OMS — Mobile (Expo / React Native)

Companion app for the [Paradox Sports Operations Management
System](https://github.com/Sports-iitm-paradox/Operations-Management-System).
Built by reading the actual backend source line by line, not by guessing
routes.

**Integration status:** the companion mobile app is included in this repository, and its corresponding backend modules (Tasks, Verticals, Event Readiness, Documents, and Registration & Data Management) are now merged into `festops/`, mounted in `festops/main.py`, secured through `festops/security.py`, and covered by Alembic revision `0003`. See `../docs/OPS_MODULES.md`.

## What's in the mobile app

**Field-worker core** (all roles):
- **Login**, **My Duties** (acknowledge/check-in/check-out), **Issues**
  (browse/report/photo attachments/status actions driven by the server's
  own `allowed` list), **Tasks** (now a tab for everyone — non-managers
  automatically see only tasks assigned to them), **Notifications** (under
  More for everyone, so the tab bar stays small).

**Management views** (Core/Deputy Core/Super Coordinator/Coordinator —
hidden for Volunteers since the backend would 403 them):
- **Dashboard**, **Events** (create, lifecycle transitions, sessions),
  **Duty roster** (assign/reassign/correct-attendance/cancel), **Calendar**,
  **Team** (role changes, deactivate/reactivate, reset password — Core/
  Deputy Core only), **Add member**, **Audit log**.

**New in this pass — requires the backend extension to actually work:**
- **Tasks** — list (filtered by status), detail (status changes + threaded
  comments, permission-gated to the assignee or a manager), create (title,
  description, priority, optional assignee/vertical/event/deadline).
- **Verticals** (Module 6) — list, create (Core/Deputy Core), shows each
  vertical's lead. Reachable from More.
- **Readiness Tracker** (Module 5) — a score and an 8-milestone checklist
  shown on the Event Detail screen; tapping an incomplete milestone marks
  it done (manager-only server-side).
- **Document Repository** (Modules 2 & 8 combined — rulebooks, FAQs,
  guidelines, event descriptions, website content, operational docs) —
  list filtered by kind, detail view with inline editing and full version
  history, create. Reachable from More.
- **Registration & Data Management** (Module 7) — Teams / Participants /
  Winners in three tabs on one screen, reached from an event's detail page.

### Navigation

To keep the bottom tab bar usable on a phone as the app has grown:
**Dashboard** (managers only), **My Duties**, **Issues**, **Tasks**, **More**.
Everything less-frequently-used (Events, Calendar, Team, Verticals, Audit,
Documents, Notifications, Add member, Sign out) lives behind **More**, with
manager-only items hidden there too.

## Running it

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go (iOS/Android), or press `a` / `i` for an
emulator. The app points at `https://sports-oms.vercel.app/api/v1` by
default (`app.json` → `expo.extra.apiBaseUrl`) — change that to a local
backend's LAN IP (not `localhost`) to test against your own server,
and validate the deployed API after applying the migration and merged backend.

Before the new modules work on the live Vercel deployment, apply migration `0003_ops_modules` to the production PostgreSQL database and deploy this merged repository.

## Backend integration

The extension is already merged into this repository. Do not copy a sibling extension folder; apply the Alembic migration and deploy. Details: [`docs/OPS_MODULES.md`](../docs/OPS_MODULES.md).

## What's deliberately still out of scope

- Cycle detection on task dependencies (stored as a plain edge list; the
  UI doesn't try to validate or visualize a dependency graph).
- Readiness milestones can only be marked complete, not un-done, from the
  app (the backend route itself also has no "uncomplete" action).
- CSV/XLSX exports and the workbook-import preview/commit flow.
- Editing an existing event's core details or a session's time/stage.

## Notes on the backend contract (original + extension)

- RBAC is enforced server-side; the app hides UI it knows would 403, but
  never relies on that hiding for security.
- `GET /issues`, `GET /audit-logs`, and the paginated list endpoints return
  `{ total, items }`; most others return bare arrays — check each
  endpoint's actual shape in `src/api/endpoints.ts` rather than assuming.
- Issue status transitions are driven by the server's per-issue `allowed`
  list; event status is a fixed one-way flow the app hardcodes safely.
- Attachment upload is raw bytes with `?filename=` as a query param, not
  multipart form data.
- The extension's Document edits snapshot the previous content into a
  version-history table before applying changes — the detail screen's
  "Version history" section reads that.
- The extension's Task list auto-scopes to "assigned to me" for anyone who
  isn't a manager — same pattern as the original backend's
  `visible_events()` helper.
