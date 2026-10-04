# Motion choreography — reference notes

The ZENTRA brief shipped a set of motion / marketing-site references as
**choreography material only** (composition, timing, restraint). No third-party
artwork, code or brand was copied — every pattern below is re-implemented with
ZENTRA's own tokens.

## Patterns adopted

1. **Masked line reveal (hero only)** — headline lines rise from behind their
   own clip (`overflow: hidden` + `translateY(112% → 0)`), staggered ~160ms,
   ~0.9s each, one-shot with `fill: both`, then completely static.
   Implemented in `pages/Landing/LandingPage.css` (`.lh-mask`).
2. **Staggered list entry** — 45–60ms per child, ≤ 8 children, small travel
   (≤ 10px) and short duration (≤ 400ms). CSS side: `.stagger` in `motion.css`;
   JS side: `animatePageEnter` for lists CSS doesn't cover (Home activity feed).
3. **Number transitions, not teleports** — progress/counter text counts through
   the change (`animateNumber`) instead of jumping.
4. **One-shot success feedback** — a quick scale pop (≤ 500ms total) on
   completion; never looping, never on every render.
5. **Page transitions stay native** — `startViewTransition` adapter for
   route/layout changes; anime is never used for pages.
6. **Atmosphere, not spectacle** — landing background = layered `radial-gradient`
   + `color-mix` on theme tokens; no video, no hotlinked art, no constant motion.
7. **Scroll is free** — no scroll-hijacking, no per-section observers; content
   is readable the moment it paints.

## Restraint rules (Section: motion discipline)

- No animation theatre in data-dense views (analytics, history, forms).
- No permanent movement: if it loops, it must mean something (loaders only).
- Hover = CSS. Layout = View Transitions. Micro = Anime.js. One owner per element.
- Everything respects `prefers-reduced-motion` **and** the in-app
  «کاهش انیمیشن‌ها» toggle (`<html data-motion="reduced">`).

## Where each pattern landed

| Pattern | Location |
| --- | --- |
| Masked hero reveal | `pages/Landing/LandingPage.css` |
| List stagger | `motion.css .stagger` (Habits) + `animatePageEnter` (Home feed) |
| Count-through | `ChecklistPage` progress text |
| Success pop | `ChecklistPage` checkbox |
| Page/layout | `lib/viewTransition.ts` (pre-existing, kept as owner) |
