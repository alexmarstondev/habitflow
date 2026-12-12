# ZENTRA — Your Evolution (Home)

The Home page rebuild: a cinematic, atmospheric 3D stage with a real rigged human
character at the centre, whose world grows from **real** progress. Branch
`feat/zentra-evolution-home` (cut from `main` at `f0dae1a`), reported here for
`docs/THIRD_PARTY_ASSETS.md`'s model entry and for whoever touches Home next.

Nothing is merged, nothing is on `main`, no Railway/prod deploy — this ships only
on explicit human approval.

---

## 1. What Home is now

| Before (card wall) | After (one focal stage) |
| --- | --- |
| `TodayHero`, `NextActionCard`, `QuickActions`, `MomentumCard`, `WeeklyRhythm`, `RecentActivity` | `.evolution-stage` — the world + character + one contextual action |
| many equal-weight cards, no focal point | one focal point, small greeting, discreet stage chip, integrated body markers, **exactly one** primary CTA |

Kept untouched: the `.home-header` masthead (WelcomeArt, avatar, greeting,
`سطح N` chip, unread notice, date-nav), the daily note (`DailyNoteCard`), habit
completion, checklists, XP/levels, streaks, notifications, navigation, settings
and every responsive layout. The six removed components' data still lives on the
Activity / Progress / Habits pages — nothing was deleted from the product, only
from Home. The single CTA is still chosen by the pre-existing `nextActionFor`.

Composition (desktop 1440×900): masthead → `[daily note | stage]` → nothing
else. The stage owns the viewport height so the page never scrolls at rest on a
900px-tall window and the CTA never hides behind the fixed radio bar.

## 2. Architecture

```
views/Dashboard.tsx
  └─ lazy(() => import('../components/Evolution/EvolutionStage'))   ← thin entry, no three import
       ├─ webgl.ts                canRenderWebGL() probe (one-shot, cached)
       ├─ evolution.progress.ts   pure mapping layer (state → world), unit-tested
       ├─ HUD (.eh-stage/.eh-streak), .ea-cta action, <section aria-label="جهان تکامل">
       ├─ EvolutionZones.tsx      5 body markers + EvolutionPanel (in-place habit toggles)
       ├─ lazy(() => import('./EvolutionScene'))                    ← the only chunk with three.js
       │    ├─ EvolutionCharacter.tsx   GLB + AnimationMixer (Idle clip)
       │    ├─ EvolutionEnvironment.tsx stage-grown world (seed → tree by stage)
       │    └─ EvolutionEffects.tsx     zone bursts / stage-up flash / streak line
       └─ EvolutionFallback.tsx   2D stage — same markers, panel and HUD DOM
```

Principles that were kept:

- **Isolation**: three.js loads only when Home renders *and* the WebGL probe
  passes. A source guard test asserts three/fiber/drei are imported only from
  `components/Evolution/`, and that Dashboard lazy-imports the stage — so no
  unrelated page ever pays for the engine. jsdom never loads it either (the
  probe short-circuits when `WebGLRenderingContext` is undefined).
- **Rendering cost**: `EvolutionStage` is a lazy chunk behind `Suspense` with a
  `StageSkeleton` that mirrors the real layout (no layout shift). Progress state
  is built once per relevant change (`useMemo` in Dashboard) and the stage
  derives its effects from internal state diffs — no re-render storm, no
  context round-trips.
- **DOM overlay is shared**: markers, panel, HUD and CTA are plain DOM rendered
  identically in 3D and fallback mode, so the interaction contract (and the
  tests) hold in both.
- **No fabricated numbers**: every count on screen is `n/m` today-completions or
  the server's real `checkin_streak`; stage names come from the level curve.
  Percentages are never invented. No backend migration; the browser category
  store `habitflow-habit-categories-v1` (written by the habit wizard) is the only
  new data surface.

### Mapping rules (all real data)

| World element | Source |
| --- | --- |
| Stage (بذر/جوانه/رشد/شکوفه/درخت) | server level curve banded at 1/3/5/8/12 |
| head | categories `learning`, `mindfulness` |
| chest | `health` |
| arms | `productivity` |
| legs | `fitness` |
| whole body | every habit, uncategorised included |
| zone state (dormant/active/bright) | today's completion count `n/m` for that zone |
| world scale / glow | `intensityOf(value, max)` — NaN/poisoned input clamps to 0 |
| streak line | real `checkin_streak`, milestones at 7/14/30/60/100 |

### Interactions

Idle breathing + weight-shift (Idle clip mixer), parallax camera, hover/press on
a body marker → the zone panel opens (categories + today's `n/m` + habit toggles
that complete in place), habit completion → zone burst, level-up → stage flash,
streak milestone → one line of light. All motion honours
`html[data-motion='reduced']` / `prefers-reduced-motion`.

## 3. Dependencies

| Package | Version | Why |
| --- | --- | --- |
| `three` | `^0.187.0` | renderer, GLTF loader, meshopt, AnimationMixer |
| `@react-three/fiber` | `^9.8.2` | declarative scene bound to React 19 |
| `@react-three/drei` | `^10.7.9` | `useGLTF`, lighting/controls primitives |
| `react` | `^19.2.8` | already the app's version (peer of fiber 9) |
| `motion` / `anime.js` | existing | DOM-level micro-motion (unchanged usage) |

No other runtime dependency was added. Icons stay lucide/typographic, colours are
theme tokens only — `designSystem.test.ts` hex budgets stay green (this module
adds **0** hex values).

## 4. Character model

- **File**: `frontend/src/assets/models/soldier.glb` — 782,112 bytes, glTF 2.0,
  `EXT_meshopt_compression` + `KHR_mesh_quantization`.
- **Source**: `Soldier.glb` from the three.js examples (`mrdoob/three.js` r187,
  `examples/models/gltf/Soldier.glb`, 2.16 MB), a Mixamo-origin rigged human.
  Idle/Walk/Run clips are intact; Home plays **Idle** only.
- **Licence**: recorded in `docs/THIRD_PARTY_ASSETS.md` (Mixamo terms via the
  three.js example distribution). Import is a local `?url` import — the build
  emits `dist/assets/soldier-*.glb`; there is **no** external model/texture/font
  URL anywhere (source-guard test).
- Loaded with `useGLTF(url, false, true)` — meshopt, not draco (no decoder
  dependency beyond what meshopt needs).

## 5. Performance (measured on the built output)

| Asset | Raw | Gzip |
| --- | --- | --- |
| `EvolutionScene-*.js` (three + scene, lazy) | 979 KB | 258 KB |
| `soldier-*.glb` (lazy, fetched only by the scene) | 764 KB | — (meshopt already) |
| `EvolutionStage-*.js` (entry) | 8 KB | 3 KB |
| `EvolutionStage-*.css` | 7.8 KB | 2 KB |
| `Dashboard-*.js` (shrank: card wall deleted) | 20 KB | — |
| main `index-*.js` (unchanged by this feature) | 460 KB | 145 KB |

- 3D engine is **never** in the first paint: Home shows `StageSkeleton`
  immediately, the stage chunk and then the scene chunk load behind it.
- `dpr` clamped ≤ 1.75; frameloop switches to `demand` under reduced motion;
  WebGL context loss falls back to the 2D stage instead of a black box.
- Zero network requests for assets: the QA run records exactly one external
  request — the app's pre-existing `telegram.org/js/telegram-web-app.js` — and
  no `pageerror`s from this feature.

## 6. Compatibility

- **Browsers/WebView**: Chromium/Electron/Telegram WebView (all Chromium-class);
  WebGL unavailable or blocked → `EvolutionFallback` (same markers, panel, HUD,
  CTA).
- **Reduced motion**: `prefers-reduced-motion` and the app's own
  `html[data-motion='reduced']` both park the ambient animation and the effects.
- **RTL/numerals**: Persian UI, English numerals (e.g. `0 از 2`, `3 روز`) — the
  repo rule; no Persian digits in assertions.
- **Responsive**: single column ≤1180px; mobile (390×844) keeps all five markers
  and the CTA clear of the stacked fixed bars (78px bottom-nav + 58px radio bar).

## 7. QA evidence (Playwright, local preview `:4173` + API `:8000`)

Seeded through the real API: 6 Persian habits across the five categories, plus
the wizard's category store. Screenshots (committed under
`docs/references/evolution/`):

| File | Mode |
| --- | --- |
| `evolution_desktop.png` | 1440×900, real 3D (canvas present) |
| `evolution_mobile.png` | 390×844, real 3D, all markers + CTA above the bars |
| `evolution_fallback.png` | WebGL blocked → 2D stage, identical DOM contract |

Also captured in the run (not committed): panel reveal, habit-toggle burst,
reduced-motion, mobile scrolled. Verified facts per mode: 5 markers with correct
zone states, one primary button, **zero** dashboard cards, stage chip
`مرحلهٔ بذر`, panel `جزئیات ناحیه ذهن` with real habit names and `0 از 2 امروز`,
toggle flips `legs` → `bright` with `ناحیه تناسب اندام — 1 از 1 امروز`.

Gates on this branch: `npm run lint` 0, `npm run build` 0,
`npx vitest run --testTimeout=30000 --maxWorkers=2` → **285/285**
(31 files; `focusRedesign.test.tsx` is intermittently flaky under full-suite
load — pre-existing, do not weaken).

## 8. Known limitations

1. **Marker press vs. the global button rule** (found & fixed here): the design
   system's `button:active { transform: translateY(1px) }` (specificity 0,1,1)
   overrode the marker's own `translate(-50%, -50%)` centering (0,1,0), so a
   press teleported the pill out from under the pointer and the click landed on
   the overlay. Fixed by restating the centering in `.evolution-marker:active`
   (0,2,0); a regression test asserts the rule exists. Any future absolutely
   -positioned `<button>` needs the same restatement.
2. **Fixed-bar clearance is manual**: the stage height
   (`--ev-viewport-h`) reserves the radio bar (66px desktop / 58px mobile above
   the 78px nav). If the bars' geometry changes, re-measure — the CTA hides
   behind them otherwise.
3. **The global FAB** (`motion.css`: `fixed; right: 18px`) floats over the
   action row's RTL start edge on phones; `.ea-message` reserves a 62px lane for
   it (mobile only). Moving the FAB means re-checking that lane.
4. **Short windows**: at 1280×720 the page is ~105px taller than the fold (the
   masthead + note + stage don't fit); the CTA is reachable by scrolling. At
   1440×900 it fits exactly.
5. **The avatar is a stock rigged human** (Mixamo-origin soldier), not a bespoke
   ZENTRA identity — good proportions, real rig, but stylised. The documented
   replacement path is a MakeHuman/MPFB (CC0) export.
6. **The 2D fallback is symbolic** by design: a token-coloured figure, not a
   fake render — it never pretends to be the 3D scene.
7. **Category coverage**: habits without a category land in the whole-body zone
   only. Zones with zero habits show `0 از 0` and stay dormant rather than
   disappearing (no fabricated activity).
