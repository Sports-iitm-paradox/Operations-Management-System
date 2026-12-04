# Sports OMS v14 — Navigation and UI consistency

## Navigation decision
- Desktop (>=700px): left sidebar is the sole primary navigation. The redundant top bar is hidden; content begins with consistent workspace padding.
- Tablet (700–1199px): compact icon sidebar is the sole primary navigation; top header hidden.
- Mobile (<700px): compact contextual top header plus bottom destination dock. Desktop sidebar is hidden.

## Accessibility and consistency
- Forced one light palette across browser OS preferences to avoid contrast flips.
- Shared readable text and surface tokens, stronger form labels and visible keyboard focus.
- Responsive page-head wrapping and table overflow handling.

## Known QA boundary
Backend suite: 35 passed. Python compile passed. ZIP validated.
A browser-level visual regression run across all routes, screen widths, and authenticated states has not been performed here. The app still needs route-by-route QA, particularly legacy pages with inline style overrides. This is a focused correction, not a guarantee that all bugs are resolved.
