# Venue-aware duty assignments

- Added nullable `event_sessions.venue` (migration `0014`).
- The Online Duty Roster import accepts a `Venue` column and stores the value against the session. Older workbooks without the column remain importable for backwards compatibility.
- The Import Workbook page links to `frontend/public/duty-roster-import-sample.xlsx`, which includes the Venue column.
- Core/Deputy Core duty assignment and edit flows can set or change the exact venue. Venue is visible in My Duties, roster management, calendar and command-centre session summaries.
- Venue belongs to the session, so all staff assigned to the same session see the same location. Editing the venue from one duty assignment updates the shared session venue for all assigned members.

Apply the database change with `alembic upgrade head` before deploying the matching application code.
