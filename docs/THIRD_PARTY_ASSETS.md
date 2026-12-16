# Third-party assets

## Status: 21 wallpapers retained but NOT in use

The 21 files are still committed and fully attributed below. **None of them is
rendered anywhere.** They were built to sit behind the whole content area, which
is not the design Zenstra wants: a landscape photograph behind every route
competes with the data and makes each page the same image with different numbers
on it.

Current art direction puts illustration in exactly one place — the Home welcome
section — via `frontend/src/components/Hero/welcome-mountains.svg`, an inline SVG
authored in-repo. It needs no licence entry because no third-party work is
involved.

- `frontend/src/wallpaper.css` has been **deleted**; it was the full-page layer.
- Its import is gone from `frontend/src/main.tsx`.
- `frontend/src/themes.atmosphere.css` now resolves `--wallpaper: none` for every
  theme. Nothing consumes the token.
- `frontend/src/wallpaper-manifest.json` still lists the files so a test can prove
  no token points at missing art.
- `frontend/src/test/wallpaperSystem.test.ts` asserts the shell, Dashboard and
  the atmosphere sheet contain no `--wallpaper` usage at all.

The files are kept rather than deleted because the licensing work is sound and
the decision to keep or remove them is a product call, not a technical one.
Deleting them would invalidate this inventory; that is a deliberate next step,
not an oversight.

Each retained file is cover-cropped to 1920×1080 and encoded as WebP by
`tools/fetch_wallpapers.py`. `forest`, `frost` and `nature` also ship a
hand-cropped 1080×2340 portrait, because their subject sits centre-frame and a
landscape crop loses it entirely on a phone.

## How an asset gets here

```
tools\wallpaper-plan.json          # per theme: search terms, focal point, tint, scrim, pinned id
tools\fetch_wallpapers.py          # search, screen, crop, encode, write the inventory
tools\wallpaper_candidates.py      # optional: browse candidates and choose one by eye
```

`fetch_wallpapers.py` is **idempotent**: it skips a theme whose file already
exists unless `--force` is passed. That matters because Openverse's relevance
search is not reproducible — a re-run will otherwise replace a chosen asset with
something plausible but wrong. Once a wallpaper has been picked by eye its id is
pinned in the plan.

## Licence policy

Assets must permit commercial use and derivatives:

- **CC0 / Public Domain Mark** — no obligations.
- **CC BY** — permitted, with attribution. Every file below records its source
  page, so the credit is always recoverable.

**Not** acceptable: share-alike terms (`by-sa`, which would reach the whole
bundle), non-commercial or no-derivatives restrictions, scraped copies, images
carrying a third-party watermark, or anything hotlinked at runtime.

The pipeline enforces this rather than trusting the search index:

- the licence filter excludes `by-sa` and every non-commercial variant;
- a host blocklist rejects watermarked preview CDNs (StockSnap, pngtree,
  EnviroPixel and others) that otherwise return as ordinary "large" results;
- artwork, illustration, engraving and book-cover results are rejected by text;
- a crop whose luma spread is too low is rejected, because fog, empty sky and
  blurred gradients render as a grey card behind the shell;
- the inventory stores `openverse_id`, the licence, the licence URL, the
  creator and the retrieval date for every file.

`frontend/src/themes.atmosphere.css` now pins every `--wallpaper` to `none`, and
`wallpaperSystem.test.ts` asserts that no shell or Dashboard stylesheet
references the token — so an accidental re-enable fails loudly rather than
silently repainting every route.

**Licence mix.** 17 of the 21 files are CC0. Four — `cosmic.webp`,
`frost.webp`, `frost-portrait.webp` and `midnight.webp` — are **CC BY** and
require attribution if they are ever used. The table below records the creator,
source page and licence URL for each, so the credit is recoverable. An earlier
commit message described the whole set as CC0/PD; that was wrong for these four
and the table is the accurate record.

## Inventory

| File | Source | Title | Credit | Licence | Retrieved | Direct |
|---|---|---|---|---|---|---|
| `academia.webp` | [page](https://commons.wikimedia.org/w/index.php?curid=71410375) | <div class='fn'> Harewood House The Main Library</div> | Michael D Beckwith | cc0 | 2026-10-10 | [file](https://upload.wikimedia.org/wikipedia/commons/9/9d/Harewood_House_The_Main_Library_%28218492215%29.jpeg) |
| `cosmic.webp` | [page](https://commons.wikimedia.org/w/index.php?curid=14788791) | Panoramic Large and Small Magellanic Clouds | ESO/Y. Beletsky | by | 2026-10-10 | [file](https://upload.wikimedia.org/wikipedia/commons/5/59/Panoramic_Large_and_Small_Magellanic_Clouds.jpg) |
| `cyber-lab.webp` | [page](https://www.rawpixel.com/image/5913365/image-lights-public-domain-technology) | Free power zone image | — | cc0 | 2026-10-10 | [file](https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvcHgxMTM2MTY5LWltYWdlLWt3dndhYThlLmpwZw.jpg) |
| `cyberpunk-2077.webp` | [page](https://www.rawpixel.com/image/3303099/free-photo-image-city-lights-car-traffic) | drone shot neon-soaked streets night | — | cc0 | 2026-10-10 | [file](https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDIyLTA2L3Vwd2s2MTc1MjgyNC13aWtpbWVkaWEtaW1hZ2Uta293cW5rOWQuanBn.jpg) |
| `dark-rpg.webp` | [page](https://wordpress.org/photos/photo/2826540ee8/) | A dimly lit, rustic interior features a large metal stove, rested on a stone foundation, against a blackened wall. The room’s walls are made of dark, aged wooden planks. To the right, wooden benches form a seating area, all hinting at a traditional sauna or smokehouse ambiance. | Javier Casares | cc0 | 2026-10-09 | [file](https://pd.w.org/2023/10/2826540ee85265489.73330813-2048x1540.jpg) |
| `duolingo-dark.webp` | [page](https://www.rawpixel.com/image/3298280/free-photo-image-astronomy-cc0-creative-commons) | Original public domain image Wikimedia | — | cc0 | 2026-10-09 | [file](https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDIyLTA2L3Vwd2s2MjA3NTgwOS13aWtpbWVkaWEtaW1hZ2Uta293bzNxMmYuanBn.jpg) |
| `duolingo.webp` | [page](https://www.rawpixel.com/image/5913771/image-public-domain-tree-green) | Free overview green grass field | — | cc0 | 2026-10-09 | [file](https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9zdGF0aWMvaW1hZ2Uvd2Vic2l0ZS8yMDIyLTA0L2xyL3B4MTA5NjU3My1pbWFnZS1rd3Z3YmM4MS5qcGc.jpg) |
| `forest-portrait.webp` | [page](https://wordpress.org/photos/photo/71268a76f7/) | Low-angle shot of a large tree canopy with sunlight filtering through vibrant green leaves. Great for concepts like eco-friendly living, summer shade, or peaceful woodland scenes. | Pixelium, Inc. | cc0 | 2026-10-10 | [file](https://pd.w.org/2025/08/71268a76f7c2d8198.25175363-2048x1365.jpg) |
| `forest.webp` | [page](https://wordpress.org/photos/photo/71268a76f7/) | Low-angle shot of a large tree canopy with sunlight filtering through vibrant green leaves. Great for concepts like eco-friendly living, summer shade, or peaceful woodland scenes. | Pixelium, Inc. | cc0 | 2026-10-10 | [file](https://pd.w.org/2025/08/71268a76f7c2d8198.25175363-2048x1365.jpg) |
| `frost-portrait.webp` | [page](https://commons.wikimedia.org/w/index.php?curid=74048921) | <div class='fn'> Luna Of The City</div> | Dawid Madziała | by | 2026-10-10 | [file](https://upload.wikimedia.org/wikipedia/commons/7/79/Luna_Of_The_City_%28135394373%29.jpeg) |
| `frost.webp` | [page](https://commons.wikimedia.org/w/index.php?curid=74048921) | <div class='fn'> Luna Of The City</div> | Dawid Madziała | by | 2026-10-10 | [file](https://upload.wikimedia.org/wikipedia/commons/7/79/Luna_Of_The_City_%28135394373%29.jpeg) |
| `love.webp` | [page](https://wordpress.org/photos/photo/461621d4ed/) | A scenic landscape featuring a sunset with vibrant rays extending from the horizon, illuminating the sky with warm colors. | Rafel Jesús | cc0 | 2026-10-10 | [file](https://pd.w.org/2022/02/461621d4edf4b7440.82049911-2048x1536.jpg) |
| `midnight.webp` | [page](https://commons.wikimedia.org/w/index.php?curid=16053617) | Snow at Paranal Observatory | ESO/Y. Beletsky | by | 2026-10-10 | [file](https://upload.wikimedia.org/wikipedia/commons/f/fa/Snow_at_Paranal_Observatory.jpg) |
| `nature-portrait.webp` | [page](https://www.rawpixel.com/image/3370099/free-photo-image-meadow-cc0-countryside) | Vincennes. Original public domain image | — | cc0 | 2026-10-09 | [file](https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvd2s3MTMxODA4NC1pbWFnZS1rcHFqOGp1Yy5qcGc.jpg) |
| `nature.webp` | [page](https://www.rawpixel.com/image/3370099/free-photo-image-meadow-cc0-countryside) | Vincennes. Original public domain image | — | cc0 | 2026-10-09 | [file](https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvd2s3MTMxODA4NC1pbWFnZS1rcHFqOGp1Yy5qcGc.jpg) |
| `ocean.webp` | [page](https://wordpress.org/photos/photo/45369d815a/) | A panoramic sea view from a rocky cliff in Quepos, with deep blue waves crashing against dark rocks and a cloudy horizon. | Magdalena Aguilar-Álvarez | cc0 | 2026-10-10 | [file](https://pd.w.org/2026/04/45369d815a0a21001.52898756-2048x956.jpg) |
| `pastel.webp` | [page](https://wordpress.org/photos/photo/8136a70e3d/) | Sky at sunset with a mixture of pastel colors and soft clouds | kendallcalderon14 | cc0 | 2026-10-10 | [file](https://pd.w.org/2026/08/8136a70e3db771209.24289879-2048x1536.jpeg) |
| `pixel.webp` | [page](https://wordpress.org/photos/photo/3069993d4c/) | Traditional Japanese “namako” wall featuring raised white plaster lines and dark tiles forming a geometric diamond pattern. | Sayaka Kosugi | cc0 | 2026-10-09 | [file](https://pd.w.org/2026/02/3069993d4cd7c1c2.09537422-2048x1536.jpg) |
| `rose-quartz.webp` | [page](https://wordpress.org/photos/photo/922664f1ef/) | A stunning sunset over a mountainous landscape. The sky is awash with soft hues of pink, orange, and purple, creating a serene and picturesque scene. The mountains are silhouetted against the vibrant sky, with their dark, rolling forms providing a beautiful contrast to the bright, colorful clouds above. The trees at the base of the mountains are ba | Shalin Shah | cc0 | 2026-10-10 | [file](https://pd.w.org/2024/05/922664f1ef5aad4f9.67485122-2048x1152.jpg) |
| `spotify.webp` | [page](https://wordpress.org/photos/photo/80469de45c/) | A cluster of small green buds sits among rich dark green leaves. The tightly packed buds are spherical and in early growth. A dark background highlights the fresh foliage. | Mutebi Ivan Junior | cc0 | 2026-10-10 | [file](https://pd.w.org/2026/04/80469de45c8e32e01.21776918-2048x1151.jpg) |
| `tokyo-night.webp` | [page](https://www.rawpixel.com/image/5939817/restaurant-night-tokyo-japan) | Restaurant at Night, Tokyo, Japan | — | cc0 | 2026-10-10 | [file](https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvc2sxMDY0MC1pbWFnZS1rd3luc2FqcS5qcGc.jpg) |

## Radio music (CC BY 4.0)

Bundled music for Zentra Radio (`frontend/public/audio/music/`), shipped with
the app — no runtime hotlinking, no third-party streams. All 13 tracks are by
**Kevin MacLeod (incompetech.com)** under **CC BY 4.0** (commercial use
allowed, attribution required — credited in the station panel, Focus › رادیوی
۲۴ ساعته and Settings → درباره). Each file is trimmed to a ~110s excerpt with a
3s fade-out and transcoded to ~112 kbps stereo MP3 with title/artist tags via
`ffmpeg` (from the `imageio-ffmpeg` wheel — no system ffmpeg needed).

| File | Title | Station | Source |
|---|---|---|---|
| `airport-lounge.mp3` | Airport Lounge | relaxed | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Airport%20Lounge.mp3) |
| `bossa-antigua.mp3` | Bossa Antigua | relaxed | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Bossa%20Antigua.mp3) |
| `easy-lemon.mp3` | Easy Lemon | relaxed | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Easy%20Lemon.mp3) |
| `carefree.mp3` | Carefree | bright | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Carefree.mp3) |
| `life-of-riley.mp3` | Life of Riley | bright | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Life%20of%20Riley.mp3) |
| `sneaky-snitch.mp3` | Sneaky Snitch | bright | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Sneaky%20Snitch.mp3) |
| `electrodoodle.mp3` | Electrodoodle | night | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Electrodoodle.mp3) |
| `rhinoceros.mp3` | Rhinoceros | night | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Rhinoceros.mp3) |
| `severe-tire-damage.mp3` | Severe Tire Damage | night | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Severe%20Tire%20Damage.mp3) |
| `blue-sizzle.mp3` | Blue Sizzle | night | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Blue%20Sizzle.mp3) |
| `gymnopedie-no-2.mp3` | Gymnopedie No. 2 | dream | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Gymnopedie%20No%202.mp3) |
| `dreamy-flashback.mp3` | Dreamy Flashback | dream | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Dreamy%20Flashback.mp3) |
| `dream-culture.mp3` | Dream Culture | dream | [page](https://incompetech.com/music/royalty-free/mp3-royaltyfree/Dream%20Culture.mp3) |

Official CC BY attribution text (shown in-app as links):

> "{title}" Kevin MacLeod (incompetech.com)
> / Licensed under Creative Commons: By Attribution 4.0 License
> / http://creativecommons.org/licenses/by/4.0/

## Themes

| Theme id | Atmosphere | Focal point |
|---|---|---|
| `midnight` | dark night landscape, distant peaks | `50% 42%` |
| `cyberpunk-2077` | neon city at night, aerial | `50% 38%` |
| `cyber-lab` | server racks, rack lights | `50% 45%` |
| `ocean` | deep water, low horizon | `50% 50%` |
| `forest` | canopy from below | `50% 46%` |
| `nature` | sunlit trees, light through leaves | `50% 48%` |
| `frost` | snowfield and winter ridge | `50% 40%` |
| `academia` | library interior, shelves | `50% 52%` |
| `tokyo-night` | dense signage, rain | `50% 44%` |
| `cosmic` | star field, no horizon | `50% 35%` |
| `dark-rpg` | dark timber interior | `50% 50%` |
| `spotify` | deep green foliage | `50% 45%` |
| `love` | sun rays over open field | `50% 48%` |
| `rose-quartz` | sunset sky, soft pink | `50% 48%` |
| `pixel` | dark geometric lattice | `50% 50%` |
| `duolingo` | rolling green field | `50% 40%` |
| `duolingo-dark` | night sky over hills | `50% 40%` |
| `pastel` | pastel sunset sky | `50% 44%` |
