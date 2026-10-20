# Zentra Image Generation Prompts

No image-generation service is available in this environment. Nothing below has
been generated, and no file in this list is claimed to exist. These are the
prompts for the raster variants that would genuinely improve the real product;
every one is optional because the shipped artwork is already inline SVG.

Shared art direction for every prompt on this page:

- **Brand:** Iranian Persian-language habit / focus product. Understated,
  investigative, premium, calm.
- **Palette:** near-black `#0a0a0c`, surface `#131317`, accent `#c2413a`,
  bright `#e05a4f`, warm highlight `#ff8657`. Never cyan-dominant: cyan is not
  part of Zentra's identity.
- **Never include:** text, Persian or Latin lettering, logos, watermarks,
  numbers, fake UI chrome, hooded hackers, humanoid robots, crypto imagery,
  neon overload, purple-blue "AI" gradients.
- **Consistency:** same lighting direction, grain, contrast and ridge language
  across every asset. No stock-banner look.

---

## HERO-D — Home greeting artwork, dark (optional photographic alternative)

- **Asset ID / filename:** `zentra-home-hero-dark.webp`
- **Final path:** `frontend/public/images/zentra/hero/zentra-home-hero-dark.webp`
- **Subject:** a mountain range at late dusk, seen from a high, quiet vantage.
  Thin atmospheric haze between four receding ridges. A low, warm sun just
  clipped by the farthest ridge. A faint constellation of distant lights reads
  as a network without becoming a circuit-board cliché.
- **Art direction:** cinematic, restrained, editorial. Real landscape
  photography with a graphic, almost poster-like silhouette. No fantasy glow.
- **Palette:** sky `#120b16` → `#47201f`; ridges `#4d2f3b` → `#080508`; sun
  `#ff8f5e` at low opacity.
- **Lighting:** single low warm source behind the ridges; no fill light; deep
  negative space in the upper sky.
- **Composition:** 16:9. Ridges occupy the lower 55%. The right third stays
  quiet and dark for the RTL Persian greeting; the left third may carry the
  tallest peaks. Focal point around 58% width, 65% height.
- **Negative space:** right 38% must stay visually calm (no bright detail).
- **Ratio / resolution:** 16:9, 2560×1440 minimum.
- **Exclusions:** text, logos, UI, stars that look like pixels, birds, people.
- **Variant:** dark only. Do not produce a light version by inverting this file.

## HERO-L — Home greeting artwork, light (optional photographic alternative)

- **Asset ID / filename:** `zentra-home-hero-light.webp`
- **Final path:** `frontend/public/images/zentra/hero/zentra-home-hero-light.webp`
- **Subject:** the same four-ridge composition at sunrise, in warm off-white and
  muted clay tones. A pale sky, low warm sun, soft haze. Calm enough for dark
  Persian text on top.
- **Art direction:** warm editorial print, not a white void. Same ridge geometry
  as HERO-D so switching themes feels like the same place at a different hour.
- **Palette:** sky `#fbf8f2` → `#efd9ca`; ridges `#e8d8cc` → `#684a41`; sun
  `#e07a4a` at low opacity.
- **Lighting:** soft directional sunrise from behind the ridges; no harsh
  highlights; no pure white.
- **Composition:** identical focal placement to HERO-D; right third calm.
- **Negative space:** right 38% must remain light and low-contrast for dark text.
- **Ratio / resolution:** 16:9, 2560×1440 minimum.
- **Exclusions:** text, logos, UI, birds, people, pure-white clipping.
- **Variant:** light only.

## BG-D — Global page texture, dark (optional)

- **Asset ID / filename:** `zentra-bg-global-dark.webp`
- **Final path:** `frontend/public/images/zentra/backgrounds/zentra-bg-global-dark.webp`
- **Subject:** an almost-flat near-black surface with an extremely subtle
  topographic/contour texture, like dark paper under raking light.
- **Art direction:** must be invisible at a glance; no focal point; no pattern
  that repeats visibly.
- **Palette:** `#0a0a0c` base, contours at 2–4% lighter.
- **Lighting:** even, no vignette.
- **Composition:** seamless/tileable; 1:1.
- **Ratio / resolution:** 2048×2048.
- **Exclusions:** text, objects, strong contrast, visible tiling seams.
- **Variant:** dark only.

## BG-L — Global page texture, light (optional)

- **Asset ID / filename:** `zentra-bg-global-light.webp`
- **Final path:** `frontend/public/images/zentra/backgrounds/zentra-bg-global-light.webp`
- **Subject:** pale cool paper with a barely visible fibre/contour texture.
- **Palette:** `#f7f4ee` base, texture at 2–3% darker.
- **Composition:** seamless/tileable; 1:1.
- **Ratio / resolution:** 2048×2048.
- **Exclusions:** text, high-contrast pattern, visible tiling seams.
- **Variant:** light only.

## OG-ALT — Open Graph alternative (optional)

- **Asset ID / filename:** `zentra-og-default.webp`
- **Final path:** `frontend/public/images/zentra/social/zentra-og-default.webp`
- **Status:** a real PNG already ships at `zentra-og-default.png`; this prompt is
  only for a future photographic re-skin.
- **Subject:** the HERO-D landscape, composed as a 1200×630 social card with a
  clear, high-contrast area on the right for the title and logo to be overlaid
  as real text at render time.
- **Composition:** keep the left 60% free of fine detail; no text baked in.
- **Ratio / resolution:** 1200×630.
- **Exclusions:** text, logos, UI, watermarks.

## NF-01 — 404 artwork (only if a 404 route is added)

- **Asset ID / filename:** `zentra-not-found.webp`
- **Final path:** `frontend/public/images/zentra/interface/zentra-not-found.webp`
- **Subject:** a single path of faint markers that stops mid-air over a dark
  valley; the continuation is implied but absent. Quiet, not whimsical.
- **Palette:** brand dark palette; one warm accent line.
- **Composition:** centered, generous negative space, 3:2.
- **Ratio / resolution:** 1800×1200.
- **Exclusions:** the digits "404", text, logos, question marks.
- **Note:** not integrated, because the app currently has no 404 route.

## AND-01 — Android splash (future wrapper)

- **Asset ID / filename:** `zentra-android-splash.webp`
- **Final path:** `frontend/public/images/zentra/interface/zentra-android-splash.webp`
- **Subject:** the ridge silhouette reduced to a single quiet band behind the
  official wolf mark, centered on near-black.
- **Ratio / resolution:** 1080×1920, plus a 1:1 safe-area crop.
- **Exclusions:** text, Persian lettering, fake UI.
- **Note:** not integrated; no Android/Capacitor wrapper exists yet.

---

## Explicitly not applicable

The supplied brief also asks for homepage featured-story art, secondary story
thumbnails, six category covers, per-article covers, empty-category art and
author-profile art. This repository has **no articles, categories, article
search or author profiles**; those assets are not required and were not
invented. Re-run this section only if the product actually gains a publication
surface.
