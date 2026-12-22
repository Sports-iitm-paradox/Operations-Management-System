# Full operations improvement release

## Naming and mobile navigation
- Department-wide dashboard is now **Department Command Centre** in the page heading, desktop navigation and quick actions.
- Dispatch workspace is now **Venue Operations** in the page heading, navigation and quick actions.
- Existing `/` and `/dispatch` routes are retained.
- Notifications are removed from the mobile bottom navigation and moved to a bell action in the top navigation, with an unread count.

## Tasks and team management
- Added workload analytics by assignee and by vertical, including open, completed, overdue and completion-rate metrics.
- Added reusable task templates and interval-based recurring task schedules.
- Due-soon (24 hour) and overdue task notifications are created idempotently when the task API is accessed; overdue alerts also notify the task creator.
- Task completion is blocked while prerequisite tasks remain incomplete.
- Existing task audit history continues to record edits and reassignment events.

## Event readiness
- Custom readiness checkpoints now support operational area and criticality.
- Readiness page groups checkpoints by Venue, Equipment, Staffing, Technical, Safety, Operations and Communications.
- Critical incomplete checkpoints are called out separately and make the event show as at risk.
- Dashboard Action Required surfaces critical readiness gaps.

## Notifications
- Notifications carry category and priority metadata.
- Inbox supports category and priority filters and retains individual / bulk read actions.
- Legacy general notifications are heuristically categorised in the inbox based on their text.
- Top navigation bell shows unread count.

## Dashboard and reporting
- Added department health and Action Required summary across tasks, staffing, issues, dispatch and readiness.
- Added dispatch queue indicators and team workload summary.
- Added Excel/CSV reports for team workload and event readiness.

## Migration and deployment
- New Alembic migration: `0010_task_readiness_notifications.py`.
- Run `alembic upgrade head` before deploying the updated application.
- Existing backend test suite: 16 passed.

## Known implementation boundaries
- Recurring task generation and task reminders currently run when the task API is accessed. Exact-time background execution requires a scheduled worker/cron integration; this repository does not currently have a reliable worker process.
- Notification preferences and daily digest delivery are not yet implemented.
- Temporary, expiring, read-only module grants and a full access-history management UI are not yet implemented; current role and event access controls remain in force.
- Venue Operations is not yet a single end-to-end transaction across dispatch, issue tracking and inventory custody. Those integrations need a deliberate shared workflow and audit model.
- Mobile QR scanning, push notifications, offline queueing, image compression, backup/recovery automation and production monitoring require separate infrastructure work.
- Frontend production build was not run in this environment because frontend dependencies are not installed. Run `npm ci` and `npm run build` before deployment.
