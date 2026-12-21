# Operations Control

The dispatch workspace is presented as **Operations Control** in the page title and navigation. The existing `/dispatch` route is retained so saved links and bookmarks continue to work.

## Workflow
- Active requests are separated from resolved and verified history.
- Each request has a collapsible, request-specific chronological timeline.
- The global all-at-once activity feed is removed from the page to keep the history readable.
- Existing request ownership, status transitions, SLA escalation and audit behaviour remain in place.

## Exports
- `/api/v1/dispatch/export/requests?format=csv|xlsx[&event_id=...]` exports the request register.
- `/api/v1/dispatch/export/activity?format=csv|xlsx[&event_id=...]` exports the chronological activity history.
- Both exports respect event access and write an audit record.

## Inventory
- Serialized assets are opened from the relevant serialized catalogue item using **Manage assets**.
- The asset register is filtered to the selected catalogue item.
- Photo controls distinguish **Upload photos** (file picker) from **Take photo** (camera capture).
- Inventory catalogue, serialized assets and movements support both CSV and XLSX exports.

## Operational limitations
- Queue refresh uses the existing React Query LIVE polling policy, not WebSockets.
- SLA escalation runs when the dispatch queue or feed is requested; there is no independent background worker.
