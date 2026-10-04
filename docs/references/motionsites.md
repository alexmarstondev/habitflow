# Motion choreography — reference notes

The ZENTRA brief shipped a set of motion / marketing-site references as
**choreography material only** (composition, timing, restraint). No third-party
artwork, code or brand was copied — every pattern below is re-implemented with
ZENTRA's own tokens.

## Patterns adopted

1. **Staged entrance, then masked line reveal (landing only)** — one timeline on
   mount: brand → nav links → nav CTA → eyebrow → headline lines rise from
   behind their own clip (`overflow: hidden` + `translateY(112% → 0)`, ~160ms
   apart, ~0.85s each, `fill: both`) → subtitle → CTAs → trust row → preview.
   Armed by `.is-ready` added in a layout effect (pre-paint, no flash), then
   completely static. Implemented in `pages/Landing/LandingPage.{tsx,css}`.
2. **Staggered list entry** — 45–60ms per child, ≤ 8 children, small travel
   (≤ 10px) and short duration (≤ 400ms). CSS side: `.stagger` in `motion.css`;
   JS side: `animatePageEnter` for lists CSS doesn't cover (Home activity feed).
3. **Number transitions, not teleports** — progress/counter text counts through
   the change (`useCountThrough` / `animateNumber`) instead of jumping.
4. **One-shot success feedback** — a quick scale pop (≤ 500ms total) on
   completion; never looping, never on every render.
5. **Page transitions stay native** — `startViewTransition` adapter for
   route/layout changes; anime is never used for pages.
6. **Atmosphere, not spectacle** — landing background = layered `radial-gradient`
   + `color-mix` on theme tokens with one slow (56s) drift on `.lh-page::before`;
   no video, no hotlinked art, no constant motion elsewhere.
7. **Scroll is free** — no scroll-hijacking. The landing gives each section one
   IntersectionObserver reveal (`rootMargin: 0 0 -12% 0`, unobserved after the
   first intersection, `.in-view` added to sections already on screen before
   `.is-ready`). In-app views use no observers.

## Restraint rules (Section: motion discipline)

- No animation theatre in data-dense views (analytics, history, forms).
- No permanent movement: if it loops, it must mean something (loaders only).
- Hover = CSS. Layout = View Transitions. Micro = Anime.js. One owner per element.
- Everything respects `prefers-reduced-motion` **and** the in-app
  «کاهش انیمیشن‌ها» toggle (`<html data-motion="reduced">`).

## Where each pattern landed

| Pattern | Location |
| --- | --- |
| Staged hero entrance | `pages/Landing/LandingPage.css` (`.lh-page.is-ready` timeline) |
| Section rise on scroll | `pages/Landing/LandingPage.tsx` (one-shot IntersectionObserver) |
| Atmosphere drift | `pages/Landing/LandingPage.css` (`.lh-page::before`, 56s) |
| List stagger | `motion.css .stagger` (Habits) + `animatePageEnter` (Home feed) |
| Count-through | `useCountThrough` across Dashboard, Habits, Focus, Achievements, Challenges, Leaderboard, Profile, Calories, Checklist |
| Success pop | Checklist check, Habits check glyph, Achievements XP chip, Challenges completion chip, Leaderboard rank, Profile avatar |
| Page/layout | `lib/viewTransition.ts` (pre-existing, kept as owner) |
