# Third-party assets

## Status: none installed

**No wallpaper has been downloaded.** This file exists so the integration is
unambiguous, not to imply an asset library that does not exist yet.

The wallpaper *system* is implemented and shipped
(`frontend/src/themes.atmosphere.css`, `frontend/src/wallpaper.css`). Every one
of the 18 canonical themes has a `--wallpaper` token, a focal point and a tint.
Those tokens currently resolve to `none`, so the shell renders exactly as it did
before — nothing regresses because an asset is missing.

## How to integrate an asset

1. Place the file at `frontend/public/wallpapers/<theme-id>.webp`.
2. In `frontend/src/themes.atmosphere.css`, change that theme's token:

   ```css
   [data-theme='forest'] {
     --wallpaper: url('/wallpapers/forest.webp');
   }
   ```

That is the whole change. No component, class or layout is touched — the
atmosphere layer, the composition-safe overlays and the portrait crop are already
in place.

## Required assets

One per theme. Desktop ≥ 1920×1080; a separately cropped portrait (≈ 1080×2340)
for `forest`, `frost` and `nature`, where the subject sits centre-frame.

| Theme id | Atmosphere | Focal point |
|---|---|---|
| `midnight` | dark night landscape, distant peaks | `50% 42%` |
| `cyberpunk-2077` | neon city at night, wet street | `50% 38%` |
| `cyber-lab` | dark laboratory / server room | `50% 45%` |
| `ocean` | deep water, low horizon | `50% 50%` |
| `forest` | mist between trunks | `50% 46%` |
| `nature` | open valley, soft light | `50% 48%` |
| `frost` | snowfield, cold sky | `50% 40%` |
| `academia` | dark library, lamp light | `50% 52%` |
| `tokyo-night` | dense signage, rain | `50% 44%` |
| `cosmic` | night sky, no horizon | `50% 35%` |
| `dark-rpg` | dark interior, warm ember | `50% 50%` |
| `spotify` | deep green foliage | `50% 45%` |
| `love` | soft dusk, warm | `50% 48%` |
| `rose-quartz` | pale mineral surface | `50% 48%` |
| `pixel` | abstract grid, very dark | `50% 50%` |
| `duolingo` | bright grass, low sun | `50% 40%` |
| `duolingo-dark` | night grass | `50% 40%` |

## Licence requirements

Assets **must** be:

- Unsplash License or Pexels License (both permit commercial use without
  attribution, though crediting the photographer is good practice), or
- CC0 / public domain.

**Not** acceptable: scraped copies, images with a non-commercial or
no-derivatives restriction, or anything hotlinked at runtime. Every file must
live in the repository so production never depends on a third-party host.

For each file added, record a row below: filename, source URL, photographer,
licence, and retrieval date.

| File | Source | Photographer | Licence | Retrieved |
|---|---|---|---|---|
| _(none yet)_ | | | | |