# Sports OMS PWA and offline shell

This iteration adds installability and an offline-aware app shell while keeping operational data network-only.

## Added
- Web app manifest with standalone display, app metadata, theme and install icons.
- Production service-worker registration.
- Offline fallback page and cached navigation shell.
- Runtime caching for same-origin static assets only.
- Explicit exclusion for `/api/` requests. API responses, authentication and operational records are never cached by this service worker.
- Header connection indicator and install prompt when the browser supports `beforeinstallprompt`.
- Responsive app shell retains existing phone bottom navigation, tablet rail and desktop sidebar.

## Deployment requirements
- Serve the app over HTTPS (localhost is the browser exception).
- Ensure `/sw.js`, `/manifest.webmanifest`, `/offline.html`, and icons are served from the same origin as the app.
- Service worker registration occurs only in production builds.
- Users must sign in online. Offline mode is intentionally limited to cached shell/static assets; mutation and live data actions require connectivity.

## Browser behavior
- Chromium-based browsers expose the install prompt when eligibility criteria are met.
- Safari/iOS may require Share → Add to Home Screen; the browser does not expose the same install prompt event.
- A service worker update takes effect after browser lifecycle activation. Clear site data only if an older deployment is persistently stuck on stale assets.

## Verification note
Backend regression suite is unchanged in this PWA-only patch. A production frontend build could not be completed in this environment because npm dependency installation stalled; run `npm ci` and `npm run build` in `frontend` before deployment.
