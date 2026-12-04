# Sports OMS v13 — Unified UI and Contrast

This patch introduces a centralized light design system to reduce page-to-page visual drift and correct low-contrast text/background combinations.

## Palette
- Canvas: cool light grey `#F5F7FA`
- Surfaces: white
- Primary text: deep slate `#17212F`
- Secondary text: slate `#526176`
- Muted text: `#66758A`
- Borders: `#E2E8F0`
- Primary action: blue `#1769D2`
- Semantic statuses: dark enough text on pale status backgrounds

## Coverage
Normalizes global tokens and shared typography, links, cards, forms, placeholders, focus rings, buttons, tables, status/error panels and existing Command Centre components. Forces a consistent light appearance regardless of OS dark-mode preference, preventing dark OS settings from changing page colors unexpectedly.

## Caveat
This is a broad stylesheet normalization. Some legacy page components may use hard-coded inline colors or unique component styles; validate the full page inventory in browser screenshots and replace remaining inline colors with tokens during follow-up QA.
