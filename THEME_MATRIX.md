# Zentra Premium Theme Matrix

## Concepts

| Theme | Product direction | Signature visual language |
| --- | --- | --- |
| Cyber Lab | Data-driven focus | Teal neon, technical grid, mono type, sharp controls |
| Academia | Deep study | Warm paper, serif display, ruled texture, bookish shadows |
| Dark RPG | Progression and motivation | Violet night, quest-like contrast, tactile action buttons, star particles |

## Theme x Surface

| Theme | Home | Calendar | Checklist | Focus | Profile | Settings |
| --- | --- | --- | --- | --- | --- | --- |
| Cyber Lab | Grid-backed telemetry cards | Neon completion cells | Dense scan-list rows | Instrument-panel timer | Diagnostic identity panel | Token preview and reduced motion |
| Academia | Paper dashboard and editorial hierarchy | Ledger-like heatmap | Notebook rows and calm dividers | Study-desk timer | Library-card profile | Paper swatches and typography preview |
| Dark RPG | Progression cards and level emphasis | Quest heatmap with glow | Quest rows and reward states | Boss-bar timer and tactile actions | Character-sheet hierarchy | Quest palette preview and reduced motion |

## Token coverage audit

The shared shell, cards, buttons, sidebar, Calendar, Focus timer and Settings
surfaces consume semantic tokens. The remaining exceptions are legacy styles
that still use literal colors and should be migrated in a later pass:

- `frontend/src/App.css`: legacy auth and mobile shell decoration
- `frontend/src/ui.css`: legacy mobile/dashboard utility rules
- `frontend/src/views/CaloriesPage.css`: chart-specific colors
- `frontend/src/views/Habits.css`: a few legacy habit status colors
- `frontend/src/views/Dashboard.css`: older dashboard accents
- `frontend/src/views/Profile.css`: profile avatar/status accents
- inline SVG/image assets: cannot consume CSS variables without an adapter

No premium theme changes data contracts, navigation, habit completion, or
payment behavior.
