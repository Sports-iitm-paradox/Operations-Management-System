# v17 — Event-authored Readiness Checklists

## Feature
Core, Deputy Core and Super Coordinators can create, sign off/reopen, and delete custom readiness checks per event. Existing eight standard checkpoints remain intact. Custom items are included in the aggregate completion score with equal weight.

## API
- `POST /api/v1/events/{event_id}/readiness/checks` — create `{title, description?}`
- `PATCH /api/v1/events/{event_id}/readiness/checks/{check_id}` — edit title/description and/or completion state
- `DELETE /api/v1/events/{event_id}/readiness/checks/{check_id}` — remove custom check
- Existing `GET /api/v1/events/{event_id}/readiness` returns fixed and custom items and dynamic total/completed/score.

## Authorization
- CORE, DEPUTY_CORE, SUPER_COORDINATOR: custom checklist authoring and management.
- Existing standard fixed milestone completion policy remains CORE/DEPUTY_CORE (`event.write`).
- Coordinators and Volunteers cannot author/delete custom checklist items.
- Super Coordinator can sign off custom checks; this does not grant global event-write privileges.

## Migration
Alembic revision `0004` creates `event_readiness_checks`. Deploy code and run `python -m alembic upgrade head` against the same Neon `DATABASE_URL` configured for production. Verify `python -m alembic current` reports `0004`.

## Alignment with Paradox 2027 department PDF
The document defines Core (strategy, stakeholders, tech, facilities, governance) and Deputy Core (event operations, progress, POCs, scheduling, execution), with Event Operations & Data Management, Facilities & Requirements, Competition Operations, Technology & Systems, and Stakeholder Coordination verticals. Checklist authorship is granted to Core, Deputy Core, and Super Coordinators as requested, without elevating Coordinator/Volunteer privileges.

PDF manpower arithmetic: the five verticals allocate 18 function positions (2 SC, 6 Coordinators, 10 Volunteers); adding Core and Deputy Core gives 20. The final distribution table's displayed 19 subtotal includes Deputy Core but omits the Core row, so it is not the full department headcount.

## Validation
- Backend pytest: 36 passed.
- Python compileall: passed.
- Alembic upgrade smoke test on disposable SQLite: revision 0004 reached head.
- Production Neon migration not run by this package build.
- Frontend production build not run because frontend dependencies are not installed in this build environment.
