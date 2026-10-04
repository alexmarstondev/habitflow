/**
 * Page / layout / shared-element transitions — owned by the View Transitions
 * API adapter in lib/viewTransition (not Anime.js). Kept as its own module so
 * the ownership split stays visible: import from `lib/motion/motion` for
 * anything that changes route, layout, sheet or modal, from `lib/motion/anime`
 * for micro-motion on a single element.
 */
export { prefersReducedMotion, updateWithViewTransition } from '../viewTransition'
