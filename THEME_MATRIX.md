# Zentra Premium Theme Matrix

## Concepts

| Theme | Product direction | Signature visual language |
| --- | --- | --- |
| Midnight | Dark minimal | Charcoal surfaces, restrained red accent, tactile low-profile controls |
| Love | Soft romantic focus | Blush paper atmosphere, rounded controls, subtle heart-like particles |
| Paper | Editorial / retro notebook | Warm ruled paper, serif display type, hard offset button shadows |
| Cosmic | Spatial focus | Deep navy, moonlit nebula, star field and restrained orbit motion |
| Cyber Lab | Data-driven focus | Teal neon, technical grid, mono type, sharp controls |
| Academia | Deep study | Warm paper, serif display, ruled texture, bookish shadows |
| Dark RPG | Progression and motivation | Violet night, quest-like contrast, tactile action buttons, star particles |

## Theme x Surface

| Theme | Home | Calendar | Checklist | Focus | Profile | Settings |
| --- | --- | --- | --- | --- | --- | --- |
| Midnight | Dark minimal dashboard | Restrained red history heatmap | Dense dark rows | Low-distraction timer | Minimal identity panel | Dark token preview |
| Love | Soft rounded progress cards | Blush completion cells | Gentle checklist rows | Calm focus timer | Warm profile panel | Romantic palette preview |
| Paper | Editorial notebook dashboard | Ruled activity ledger | Paper task rows | Study-desk timer | Journal-like profile | Paper swatches and type preview |
| Cosmic | Nebula progress cards | Constellation-like heatmap | Starry activity rows | Orbit-inspired timer | Night-sky identity panel | Cosmic palette preview |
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

## Canonical theme migrations

The gallery intentionally exposes one identity per visual direction:

- `night` is migrated to `midnight`.
- `light` is migrated to `love`.
- `retro` is migrated to `paper`.

The migration happens at startup through `getStoredTheme()`, so existing users
keep their preference without retaining duplicate theme entries in the UI.
