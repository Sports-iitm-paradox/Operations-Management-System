# Sports OMS v18 — Department operating model foundation

## Scope implemented
This release establishes database/API accountability primitives to align the OMS with the Paradox 2027 department structure, without inventing staffing allocations from the PDF.

### Vertical membership
- Vertical membership is distinct from the vertical's single lead field.
- Users can be assigned to a vertical with responsibility `LEAD`, `DEPUTY_LEAD`, or `MEMBER`.
- Membership is unique per vertical/user pair.
- Core and Deputy Core can add/remove members; membership operations are audit logged.

### Event accountability / POC assignments
- Events can have explicit named assignments such as Event POC, Deputy POC, Competition Lead, Facilities POC, Data POC, or Technology POC. Role labels are deliberately configurable rather than hard-coded to one org chart.
- Assignment may optionally link to a department vertical.
- Duplicate same-event/same-person/same-role assignment is prevented by a database unique constraint.
- Core and Deputy Core administer assignments; all authenticated users may read assignment rosters.
- Assignment changes are audit logged.

## API additions
- `GET /api/v1/verticals/{vid}/members`
- `POST /api/v1/verticals/{vid}/members` body `{user_id, responsibility}`
- `DELETE /api/v1/verticals/{vid}/members/{member_id}`
- `GET /api/v1/events/{eid}/assignments`
- `POST /api/v1/events/{eid}/assignments` body `{user_id, assignment_role, vertical_id?}`
- `DELETE /api/v1/events/{eid}/assignments/{assignment_id}`

All endpoints use authenticated access. Mutations require Core/Deputy Core (`department.assign`) and validate active user and referenced records.

## Migration
Alembic `0005` adds `vertical_members` and `event_assignments`, with foreign keys, uniqueness constraints and indexes. Apply to the configured Neon database only after backup:

`python -m alembic upgrade head`

Confirm `python -m alembic current` reports `0005`.

## Validation
- Existing backend tests: 36 passed.
- Alembic upgrade smoke test against disposable SQLite: reached 0005.
- Python compileall: passed.
- ZIP integrity: checked after packaging.
- Frontend production build and live Neon/Vercel validation: not run here.

## Deliberately not claimed
This is not yet a complete polished UI workflow or role-specific dashboard. It adds tested backend/accountability foundations. The next implementation pass should wire Vertical membership and Event POC assignment management into the existing Verticals and Events screens, then add role-aware dashboards and end-to-end browser tests.
