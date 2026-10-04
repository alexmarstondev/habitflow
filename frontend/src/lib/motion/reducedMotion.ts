/**
 * Single source of truth for "should this move?".
 *
 * Checks the app-wide toggle (Settings → «کاهش انیمیشن‌ها», stored on
 * <html data-motion="reduced">) first, then the OS preference. Every motion
 * helper in lib/motion/ funnels through this before starting an animation.
 */
export { prefersReducedMotion } from '../viewTransition'
