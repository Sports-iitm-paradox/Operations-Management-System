# Sports OMS v6 · Event-day command centre

## What's new
- New `/command-center` operational overview linked from workspace navigation and Quick Jump.
- A polling command dashboard that combines the existing calendar, duty, issue and escalation APIs without duplicating backend state.
- Session horizon selector (24/48/72h), needs-attention filter, coverage counters and role-slot indicators.
- Duty acknowledgement, check-in and check-out actions from session staffing cards, using existing backend workflow endpoints.
- Overdue issue triage, high-priority issue count, escalation queue and escalation acknowledgement.
- Quick links to staffing, roster, readiness and import workflows.
- Responsive two-column command layout, collapses for tablet and mobile; palette uses warm paper, deep ink and copper signal color.

## Architecture notes
- Frontend page is `frontend/src/pages/CommandCenter.tsx`.
- Route and nav registration are in `frontend/src/App.tsx`.
- Styling is namespaced with `.cc-*` in `frontend/src/styles.css`.
- Existing `/calendar`, `/issues`, `/issues/overdue`, `/escalations`, `/duties/{id}/acknowledge`, `/check-in`, `/check-out` and `/escalations/{id}/acknowledge` endpoints are reused.
- Data refresh follows the existing 20-second LIVE polling model. No websocket or fake live state is introduced.
- Authorization remains enforced by backend route dependencies. Escalations unavailable to a role are surfaced as unavailable, not treated as an empty queue.

## Verification
- `PYTHONPATH=. python -m pytest -q`: 33 passed.
- `python -m compileall -q festops`: passed.
- `npm ci --prefer-offline --no-audit --no-fund` timed out in this execution environment. Frontend production build and browser E2E remain unverified and should be run before deployment.
