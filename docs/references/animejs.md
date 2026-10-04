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
  - `animateProgress(element, value)` — programmatic bar fill (0–1) via inline width. *The app's current bars are CSS-transition owners; this exists for JS-driven surfaces.*
  - `animateReveal(inner, delay?)` — masked line rise (y 110% → 0).
  - `animateSuccess(target|selector)` — one-shot scale pop (checks, chips).
  - `animateSvgPath(path, duration?, delay?)` — geometry-accurate stroke draw via `svg.createDrawable`.
- `motion.ts` — re-exports the View Transition adapter (page/layout ownership, visible as its own module).
- `reducedMotion.ts` — single source of truth: `prefersReducedMotion()` re-exported from `lib/viewTransition`
  (checks `<html data-motion="reduced">` first, then the OS preference).

Every helper no-ops under reduced motion (final state is already painted).

## House easing

`'out(3)'` (power-3 out ≈ cubic-bezier(.22, 1, .36, 1)) — same curve as the
landing hero CSS reveal, so JS and CSS motion share one feel.

## Current call sites

- `views/Dashboard.tsx` — activity feed reveal on data land (`animatePageEnter`).
- `views/ChecklistPage.tsx` — «n/m (٪)» count-through (`animateNumber`) and check-pop on completion (`animateSuccess`).
- Deliberately **not** wired: Habits (CSS `.stagger` + `.flash` already own entry/feedback),
  Achievements (existing `justUnlocked` reveal), all progress bars (CSS transitions),
  Calories rings (Bklit owns chart motion).

## Anime.js v4 notes

- API: `animate`, `stagger`, `svg.createDrawable`, eases as `'out(3)'`, `'inOut(1)'` …
- Keyframes: `scale: [{ value: 1.2, duration: 180 }, { value: 1, duration: 320 }]`.
- Targets may be selectors, elements, or plain proxy objects (used by `animateNumber`).
