# Access control update

- Import workbook pages and preview/commit/job/error APIs are restricted to CORE and DEPUTY_CORE.
- Reports & exports page and the general exports API are restricted to CORE and DEPUTY_CORE.
- Import and export navigation entries are hidden from all other roles.
- Verticals can be viewed by all authenticated users.
- Creating, editing, and deleting verticals are CORE-only (vertical.manage policy).
- Core and Deputy Core can manage vertical memberships; other roles have read-only access.
- Vertical cards display Lead, Deputy lead, and Members separately.

Validation: `python -m pytest -q` (49 passed); `python -m compileall -q festops` passed.
Frontend production build was not run because frontend/node_modules is not installed in this environment.
