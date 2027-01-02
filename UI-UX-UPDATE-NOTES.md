Sports OMS responsive UI/UX update

Scope:
- Refined the global corporate visual system: navy navigation, white surfaces, slate typography, restrained blue actions and semantic status colours.
- Improved Command Center visual hierarchy, metric cards, readiness/task panels, session cards, operational queues and action controls.
- Added responsive layouts for desktop, tablet and mobile, including touch-friendly controls, single-column session cards, compact KPI grids, and safe-area-aware mobile bottom navigation.
- Added visible keyboard focus treatment and reduced-motion support.

Validation:
- Backend tests: 49 passed.
- Frontend dependency installation did not complete within the available 120-second window, so the frontend production build is not verified.
- No backend source or API behaviour was changed in this UI-only pass.

After extracting, run from the project root:
  cd frontend
  npm ci
  npm run build
  cd ..
  python -m pytest -q
  git diff --check
