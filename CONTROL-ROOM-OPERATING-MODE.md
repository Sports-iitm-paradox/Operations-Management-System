# Sports OMS: Control Room operating model

## Recommended deployment on event days

Keep a 2–3 person desk in the control room and venue-based coordinators/volunteers using mobile OMS.

- **Desk lead (Core/Deputy Core):** owns prioritisation, escalations, event-wide decisions and reassignment.
- **Desk operator:** watches the issue queue, confirms ownership and follows up on ageing/unacknowledged issues.
- **Inventory & communications operator (when 3 people):** tracks stock movements, transfers and event POCs; otherwise rotate this duty.
- **Venue coordinator:** raises a concise issue with venue, severity, needed-by time and photo/evidence where useful; accepts assignment and posts updates.
- **Volunteer:** sees only assigned work and event scope; marks accepted, in progress, blocked and completed with evidence.

## Suggested issue lifecycle

`Reported → Acknowledged → Assigned → In progress → Resolved → Verified/Closed`

A reporter should never have to guess whether the control room saw an issue. The desk acknowledges it, names one owner, sets priority and a target time, and escalates overdue/blocked work. Closure should include a resolution note; the reporter or desk lead verifies high-impact issues.

## Control-room rhythm

- Start-of-shift: verify event roster, venue contacts, open issues, stock availability and handover items.
- Live: review urgent/unassigned/overdue issues continuously; make one person accountable per issue; communicate decisions in OMS rather than scattered chats.
- Every 30 minutes (or at a quieter cadence): scan event readiness, issue ageing, staffing gaps and inventory balances.
- Shift handover: list unresolved issues, owner, last update, next action, deadline, stock currently held by teams and any promised response.
- End-of-day: reconcile returns, consumed/damaged/missing items, close verified issues and record lessons.

## Inventory transfers

The `/inventory/transfers` operation is a single database commit with paired source-return and destination-issue custody ledger entries. It requires source event outstanding custody and, for non-Core users, inventory issue permission for both events. If either side fails, neither movement is committed. A transfer is not a stock purchase or replenishment; use catalogue/stock adjustment processes for those.

## Operational safeguards

- Avoid assigning an issue to a group; name one accountable owner and optionally a helper.
- Keep event scope least-privilege; grant access for the specific event and remove it after the event.
- Treat phone/WhatsApp as alerting only; the authoritative status, owner and handover belong in OMS.
- Do not mark an issue resolved merely because someone acknowledged it.
- Reconcile physical stock against the ledger at the beginning and end of each operating day.
