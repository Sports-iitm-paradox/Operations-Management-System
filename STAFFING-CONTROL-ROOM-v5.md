# Sports OMS v5: Staffing Control Room

## Added
- Staffing Control Room route at `/staffing`, linked from the Operations sidebar and More menu.
- Coverage summary based on upcoming calendar sessions and required POC, BACKUP and COORDINATOR slots.
- Coverage heatmap cards with gap status and multi-select.
- Sequential bulk assignment workflow with per-session success/failure report. Backend conflict validation remains authoritative; successful assignments are not rolled back if a later assignment in the batch fails.
- Member roster board with HTML drag-and-drop reassignment. Reassignment uses the existing audited PATCH endpoint and backend overlap checks.
- Responsive breakpoints for desktop, tablet and mobile.

## Safety/consistency
- The UI never bypasses API authorization or conflict checks.
- Bulk assignment reports partial success explicitly rather than claiming atomicity.
- Drag-and-drop errors are surfaced from the API; the original assignment remains unchanged on rejected conflict.

## Verification
- `PYTHONPATH=. pytest -q`: 33 passed.
- Python compileall: passed.
- Frontend production build could not be verified in this environment: `npm ci` timed out and removed the local Vite type package; `npm run build` then stopped at missing `vite/client`. Run `npm ci` followed by `npm run build` in a network-enabled environment before deployment.
