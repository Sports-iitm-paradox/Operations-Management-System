# Control Room Dispatch Snapshot

This iteration adds a dedicated dispatch snapshot to the existing Command Centre. It is intended for the 2–3 person control-room desk while coordinators and volunteers operate at venue level.

## At-a-glance queues
- **Unassigned:** open issues without an owner, requiring desk assignment.
- **High impact:** open HIGH/CRITICAL issues.
- **In progress:** issues currently being worked.
- **Awaiting verification:** resolutions submitted but not verified/closed.

Each queue card links into the issue desk for detailed triage. The exception strip surfaces low/near-low inventory catalogue items and links to Inventory.

## Operational use
1. Desk lead scans unassigned and high-impact queues and sets priorities.
2. Desk operator ensures every live issue has a named owner and follow-up.
3. Venue owner reports progress and resolution in OMS; desk verifies consequential work.
4. Inventory operator reviews stock exceptions and event custody movements.
5. Use existing escalation queue and event calendar for escalation and staffing coordination.

## Notes / limitations
- The snapshot polls using the existing React Query `LIVE` refresh policy and uses existing issue/inventory APIs; it does not introduce websocket/push realtime.
- Low-stock is currently a heuristic: available quantity at or below max(2 units, 10% of catalogue total). Treat it as a review flag, not a configurable reorder threshold.
- Queue counts are derived from the API result capped at 100 issues, so very large event-wide backlogs should be paginated/aggregated server-side in a future iteration.
