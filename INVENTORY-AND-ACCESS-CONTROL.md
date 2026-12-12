# Inventory & event access control (backend foundation)

## Inventory ledger

The inventory catalogue records item code, name, category, unit, tracking mode, owned quantity and active state. Transactions are append-only custody events: `ISSUE`, `RETURN`, `CONSUME`, and `DAMAGE`; every row records event, quantity, actor and timestamp, with optional POC, handover names, condition and notes. Current available quantity is computed from the opening stock and signed ledger, not maintained as a separately editable counter. Event ledgers provide a traceable handover history.

Reusable goods should be issued and returned. Disposable/consumable supplies can be recorded as `CONSUME`. `DAMAGE` removes unusable quantity from availability. Use `SERIALIZED` mode as catalogue metadata for individually tracked units; per-unit serial-number registration is a follow-up schema/UI enhancement, not yet implemented.

## Access model

- `CORE` and `DEPUTY_CORE`: global authority.
- `SUPER_COORDINATOR`, `COORDINATOR`, `VOLUNTEER`: no implicit global event authority. Core/Deputy Core creates explicit event-specific grants (`inventory.view`, `inventory.issue`) for users and the events they are assigned to.
- A user can be scoped to as many event IDs as Core explicitly grants; this supports one-to-three-event coordinator/volunteer assignments without hard-coding a count.
- Grants are currently inventory-specific. The same grant table can later carry other capability keys (e.g. duty assignment, issue triage), but each endpoint must enforce its own permission.

## API

- `POST /api/v1/inventory/items` — Core/Deputy only; create catalogue item.
- `GET /api/v1/inventory/items` — catalogue and computed available stock.
- `POST /api/v1/inventory/grants` — Core/Deputy grants inventory capability for a specific event.
- `GET /api/v1/inventory/events/{event_id}/ledger` — event transaction history for scoped users.
- `POST /api/v1/inventory/transactions` — issue/return/consume/damage ledger entry with availability validation.

## Deployment

Run Alembic upgrade to head (migration `0006_inventory_and_event_grants`) before using these endpoints. The current ZIP includes API/database groundwork; a dedicated frontend inventory screens, serialized-unit IDs, transfer workflow, approval queue and full permission administration UI remain to be built. Avoid manually editing inventory totals after transactions have begun; use a controlled adjustment workflow in a later UI/API iteration.
