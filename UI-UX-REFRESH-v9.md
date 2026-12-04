# Sports OMS UI/UX Refresh v9

## Visual direction
The application now uses a light, low-noise operational interface inspired by the supplied mobile healthcare UI reference: generous whitespace, white cards on a pale neutral canvas, crisp dark typography, blue primary actions, rounded surfaces, and restrained status colors. The brand remains Sports OMS rather than copying healthcare-specific content.

## Responsive behavior
- **Phone (<700px):** single-column content, compact header, safe-area-aware floating bottom navigation, touch-friendly controls, condensed cards and forms.
- **Tablet (700–1199px):** icon-rail navigation, two-column content grids where suitable, no bottom dock, expanded workspace.
- **Desktop (1200px+):** full navigation sidebar, sticky top bar, wide content canvas and denser multi-column layouts.
- Respects reduced-motion preferences and keeps light mode consistent across OS color schemes.

## Existing functional modules retained
Command Centre, Overview, Events, Readiness, Tasks, Schedule, Duty roster, Staffing control, Issues & requests, Verticals, People & access, Reports & exports, Activity log, Import data. Registration data is not added to the navigation.

## Validation
- Backend suite: 35 passed.
- Python compile check: passed.
- Frontend production build: not confirmed in this environment; npm dependency installation did not complete within the execution window. Run `npm ci` then `npm run build` locally before deployment.
- No deployment or database migration was performed.
