# Anime.js — micro-motion layer

## Scope

Anime.js (`animejs@4.5.0`, MIT) owns **micro-interactions only** in ZENTRA.
Everything else keeps its existing owner:

| Owner | Responsibility |
| --- | --- |
| `lib/motion/anime.ts` (Anime.js) | numbers, single-element pops, small list reveals, SVG draws |
| `lib/viewTransition.ts` | page / layout / route transitions (View Transitions API) |
| CSS (`motion.css`, per-view CSS) | hover/focus, list staggers (`.stagger`), progress-bar fills, theme transitions |
| Bklit chart internals (`motion/react`) | chart enter/reveal inside vendored components |

One element = one owner. Never stack two systems on the same node.

## The layer (`src/lib/motion/`)

Pages import helpers, **never `animejs` directly**:

- `anime.ts`
  - `animatePageEnter(selector|elements, {delayStep?, duration?})` — staggered fade/rise for a list.
  - `animateNumber(from, to, element, {duration?, format?, onDone?})` — count through a change with a Persian formatter.
  - `useCountThrough(value | null, selector, format)` — React hook that runs `animateNumber` on change; skips the
    first render (data arrival paints, it never counts from zero) and skips `null` (the «—»/fallback state).
  - `animateProgress(element, value)` — programmatic bar fill (0–1) via inline width. *The app's current bars are CSS-transition owners; this exists for JS-driven surfaces.*
  - `animateReveal(inner, delay?)` — masked line rise (y 110% → 0).
  - `animateSuccess(target|selector)` — one-shot scale pop (checks, chips).
  - `animateSvgPath(path, duration?, delay?)` — geometry-accurate stroke draw via `svg.createDrawable`.
  - `animateDotGrid(grid)` — the post-login bridge's 13×13 dot grid breathing from the centre
    (`createTimeline`, scale `stagger([1.1, .75])` across `grid: [13, 13]`, `inOutQuad`, 200ms per
    grid step; loops with a short rest). Returns a cleanup; no-op (static grid) under reduced motion.
- `motion.ts` — re-exports the View Transition adapter (page/layout ownership, visible as its own module).
- `reducedMotion.ts` — single source of truth: `prefersReducedMotion()` re-exported from `lib/viewTransition`
  (checks `<html data-motion="reduced">` first, then the OS preference).

Every helper no-ops under reduced motion (final state is already painted).

## House easing

`'out(3)'` (power-3 out ≈ cubic-bezier(.22, 1, .36, 1)) — same curve as the
landing hero CSS reveal, so JS and CSS motion share one feel.

## Current call sites

- `views/Dashboard.tsx` — status-percent and hero-ring centre count-through, «n / m» completion line,
  momentum figures (streak / best / weekly), activity feed reveal (`animatePageEnter`).
  The chart line's draw stays with Bklit's own `animationDuration`.
- `views/Habits.tsx` — check-glyph pop on completion (`animateSuccess`, targeted at the SVG so the card's
  CSS hover/transition keeps ownership of `.habit-check`), «n / m» progress label, flashed habit's streak tick.
- `views/ChecklistPage.tsx` — «n/m (٪)» count-through (`animateNumber`) and check-pop on completion (`animateSuccess`).
- `views/FocusPage.tsx` — timer status re-entrance per phase change, report-flow step reveals
  (`.test-result-step`, `.test-result-summary`), today-minutes count-through. The modal shell pop is CSS
  (`motion.css modal-pop`), the ring/arc is CSS.
- `views/AchievementsPage.tsx` — unlocked-count summary count-through and XP-chip pop on a live unlock.
  The card's own reveal stays CSS (`.just-unlocked` / `ach-unlock`, reduced-motion short-circuit included).
- `views/ChallengesPage.tsx` — featured card's progress count-through; «تکمیل شد» chip pops when a refetch
  flips a challenge to completed (`data-challenge` selector).
- `views/Leaderboard.tsx` — only rows the refetch actually moved: XP ticks through and a changed rank pops
  its badge. The rest of the list is deliberately still.
- `views/Profile.tsx` — five stat-tile count-throughs, XP-total count-through, avatar-upload success pop.
- `views/CaloriesPage.tsx` — ring-centre remaining-calories and the three macro count-throughs; the ring arc
  stays Bklit (`animationDuration`), macro bars stay CSS.
- `pages/Landing` — deliberately not anime: the staged entrance and section reveals are CSS + one
  IntersectionObserver (see `motionsites.md`).
- `components/LoadingScreen.tsx` — post-login bridge: the 13×13 dot grid ripples out from the centre
  and loops while data arrives (`animateDotGrid`); wordmark/label settle stays CSS.

Still owned elsewhere: entry staggers (`.stagger`), every bar/ring fill (CSS transitions),
chart internals (Bklit), modal pops (CSS), page/layout (View Transitions).

## Anime.js v4 notes

- API: `animate`, `stagger`, `createTimeline`, `svg.createDrawable`, eases as `'out(3)'`, `'inOut(1)'` …
- Keyframes: `scale: [{ value: 1.2, duration: 180 }, { value: 1, duration: 320 }]`.
- Targets may be selectors, elements, or plain proxy objects (used by `animateNumber`).
