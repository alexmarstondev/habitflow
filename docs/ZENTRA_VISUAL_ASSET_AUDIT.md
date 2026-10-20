# Zentra Visual Asset Audit & Plan

Status: Phase 1 audit complete; implementation started against the real repo at
`aec86f9` (working tree intentionally dirty while this pass is in progress).

## 0. Scope correction (important)

The visual brief supplied for this pass describes **Zentra as a Persian digital
publication** — articles, categories, article covers, author profiles, search
results over articles. **That is not this repository.** The real product is a
Persian habit / focus / progress application: habits, checklist, focus sessions,
calories, leaderboard, groups, achievements, progress, settings, admin.

Following the brief's own rule — "create only the assets that have a genuine
use" and "do not assume a component exists just because it is mentioned" — the
publication-specific rows below are marked **N/A (no such feature)**. No article,
category or author assets were invented, and no fake editorial pages were built.

## 1. Confirmed visual system

- **Framework:** React 19 + Vite 8 + TypeScript; hand-written CSS token layers
  (`design-system.css`, `themes.css`, `themes.atmosphere.css`, `os.css`,
  `ui.css`, `motion.css`). No Tailwind.
- **Themes:** 18 themes via `data-theme` on `<html>`; `THEMES` in
  `src/lib/theme.ts` marks each as `dark` or `light`. Theme changes dispatch
  `THEME_CHANGED_EVENT`.
- **Image use today:**
  - `SettingsPage.tsx` — 18 theme-preview WebPs (the only photographic consumer).
  - `Brand.tsx` — the official wolf logo PNG.
  - `Profile.tsx` — user avatar crop preview.
  - `Dashboard.tsx` → `WelcomeArt` — the inline mountain SVG.
  - Everything else is CSS: gradients, token surfaces, SVG icons, grain-free.
- **Branding:** official wolf logo preserved. No logo was redrawn or generated.
- **No image-generation service is available in this environment.** No raster
  asset is claimed as AI-generated. The one new raster (Open Graph) was composed
  as HTML/SVG and captured with the real browser, not synthesized.

## 2. Asset inventory

| ID | Exact file | Page / component | Purpose | Dimensions / ratio | Theme behaviour | Decision |
|---|---|---|---|---|---|---|
| HERO-D | `frontend/src/components/Hero/welcome-mountains.svg` | Home header (`WelcomeArt`) | Dark-theme greeting artwork | 1600×560 viewBox (~2.86:1), rendered 232px tall | Shown on dark themes | **Reuse + corrected** (was invisible; redrawn, scrim eased) |
| HERO-L | `frontend/src/components/Hero/welcome-mountains-light.svg` | Home header (`WelcomeArt`) | Light-theme greeting artwork | 1600×560 viewBox | Shown on light themes; separate art direction, not inverted | **Created** |
| UI-01 | `frontend/src/components/Illustrations/empty-search.svg` | Command Center (Cmd/Ctrl+K) | Empty search result mark | 96×96, rendered 84px | `currentColor` follows theme | **Created + integrated** |
| UI-07 | `frontend/public/images/zentra/social/zentra-og-default.png` | `index.html` meta | Open Graph / Twitter card | 1200×630 | Static dark brand card | **Created + integrated** |
| BR-01 | `frontend/public/logo-512.png` | Manifest, loading screen | Official brand mark | 512×512 | n/a | **Reuse** |
| BR-02 | `frontend/public/favicon.png` | Browser tab | Favicon | 32×32 | n/a | **Reuse** |
| BR-03 | `frontend/public/apple-touch-icon.png` | iOS home screen | Touch icon | 180×180 | n/a | **Reuse** |
| BR-04 | `frontend/src/assets/brand/zentra-logo.png` | `Brand.tsx` | In-app logo | raster | n/a | **Reuse** |
| TH-01..18 | `frontend/public/wallpapers/*.webp` | Settings → Appearance | Theme gallery previews | varying; card 104px tall | Per-theme photo | **Reuse** (never a backdrop) |
| AUD-01..09 | `frontend/public/audio/*.mp3` | Focus soundscapes | Audio | n/a | n/a | **Reuse** |
| BG-03/04 | — | Global shell | Page texture | — | CSS gradients + tokens already do this | **Not created** (CSS is the right tool) |
| UI-03 | — | 404 | Not-found art | 1200×800 | — | **Not integrated**: the app has no 404 route; unknown paths intentionally fall back to Home. Asset prompt supplied for a future route. |
| HOME-01/02 | — | Articles | Featured story / thumbnails | 16:9 / 4:3 | — | **N/A** — no articles exist |
| CAT-01..06 | — | Categories | Category covers | — | — | **N/A** — no editorial categories exist |
| UI-02 | — | Empty category | — | — | — | **N/A** — no categories exist |
| UI-06 | — | Author profile | — | — | — | **N/A** — avatars already exist; no author profiles |

## 3. Existing assets that are unused

These are real files but have no consumer. They were **not deleted** (the
standing rule is to flag unflagged removals, not perform them silently):

- `frontend/src/assets/hero.png`
- `frontend/src/assets/react.svg`
- `frontend/src/assets/vite.svg`
- `frontend/src/assets/brand/habitflow-logo.png`
- `frontend/public/icons.svg`

Recommendation: remove in a separate, explicit cleanup commit after confirming
the legacy `App.css` route is not used.

## 4. What changed in this pass

1. **Home hero corrected** — the artwork container was anchored 430px below the
   greeting, so only its dark sky was visible. It now fills the header; ridges
   were redrawn as large asymmetric peaks; scrims were eased.
2. **Light artwork added** — `WelcomeArt` selects a separately art-directed
   sunrise scene for `kind === 'light'` themes and swaps live on theme change.
3. **Command Center empty state** — now shows an inline, theme-aware search
   illustration alongside the existing Persian message.
4. **Open Graph image** — a real 1200×630 PNG composed from HTML/SVG and
   captured with Edge; `og:*` and `twitter:*` tags added to `index.html`.

## 5. Constraints and honest gaps

- No image-generation tool: photographic hero/global variants are specified as
  prompts in `docs/ZENTRA_IMAGE_GENERATION_PROMPTS.md`, not fabricated.
- `og:image` is a relative path. It resolves on the deployed origin, but the
  absolute production URL must be confirmed before external crawlers are tested.
- The app has no public landing page separate from the authenticated app; the
  brief's "Homepage hero" maps to the in-app Home greeting.
- All text stays real HTML; no text is baked into the SVG artwork.
