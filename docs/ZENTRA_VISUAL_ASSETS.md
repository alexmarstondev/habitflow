# ZENTRA Visual Assets — Working Directive

This file preserves the operative requirements of the supplied "Complete Visual
Asset Audit & Implementation" brief for future agents. It is a working
condensed copy, not a claim that the brief's publication premise matches this
repo.

## Hard rules

1. Audit the actual repository before creating anything. Do not assume a page,
   category, article or component exists because the brief names it.
2. Preserve the existing architecture, content, routing, auth, APIs and design
   direction.
3. Never fabricate assets, generated files, tests or integrations.
4. No essential text inside images. All Persian titles, labels and navigation
   stay real HTML in the project's typography.
5. No fake logos, pseudo-Persian lettering, watermarks or fake interface chrome.
6. Keep the official wolf logo; do not redraw it.
7. Use SVG for icons and simple geometry; CSS for gradients/glows; raster only
   for genuine imagery.
8. Create separate light and dark artwork for large backgrounds; do not invert.
9. Integrate every asset that is created. Unused files are a failure.
10. If no image-generation tool exists, write prompts to
    `docs/ZENTRA_IMAGE_GENERATION_PROMPTS.md` and say so. Never pretend.

## Phases

1. **Audit** — framework, routes, components, styles, assets, themes; asset
   inventory with ID, filename, page, purpose, size, description, theme
   behaviour, and generate/reuse/remove decision.
2. **Direction** — intelligent, investigative, premium, calm; consistent
   grading, grain, contrast and negative space. Adapt the supplied navy/cyan
   reference to Zentra's existing near-black/red identity.
3. **Collection** — only assets with a genuine use:
   global backgrounds, hero, real category/article covers, interface states,
   Open Graph, branding.
4. **Generate or specify** — use a real generation tool if present; otherwise
   write individual prompts with subject, palette, lighting, composition,
   negative space, ratio, resolution, exclusions and light/dark variant.
5. **Integrate** — real page/component, theme-aware selection through the
   existing theme system, responsive `object-fit`, lazy-loading below the fold,
   meaningful/empty alt text, no text unreadable over art, no per-card
   full-resolution backgrounds.
6. **Performance/accessibility** — right-sized files, contrast in both themes,
   no flashing/parallax, mobile crop checks, no broken URLs, no dependency
   bloat.
7. **Validate** — build, typecheck, lint, tests, asset paths, theme switching,
   responsive checks, console inspection. Fix what you broke. Never claim a
   check you did not run.

## Deliverables

- Assets actually created, with exact paths and uses.
- Assets reused.
- Assets still requiring manual generation/approval.
- Pages/components updated.
- Build and test results.
- Remaining issues.

## Repo-specific outcome

- `docs/ZENTRA_VISUAL_ASSET_AUDIT.md` — the Phase 1 inventory, corrected for the
  real habit/focus product.
- `docs/ZENTRA_IMAGE_GENERATION_PROMPTS.md` — the ungenerated raster prompts.
- `welcome-mountains.svg` / `welcome-mountains-light.svg` — theme-aware Home art.
- `src/components/Illustrations/empty-search.svg` — Command Center empty state.
- `public/images/zentra/social/zentra-og-default.png` — real 1200×630 OG card.

The brief's article/category/author assets are **not applicable** to this repo
and were deliberately not invented.
