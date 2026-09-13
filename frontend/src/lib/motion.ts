/**
 * HabitFlow — Motion system (single source of truth for timing/easing).
 *
 * Tokens are consumed by motion.css via CSS custom properties and by React
 * components that need to read them at runtime (e.g. staggered lists).
 *
 * All values respect `prefers-reduced-motion` — see motion.css.
 */

export const MOTION = {
  // micro: 120–180ms  — hover, press, toggle, tab indicator
  micro: '140ms',
  // standard: 180–260ms — modal, sheet, card hover, input focus
  standard: '220ms',
  // page: 260–420ms — page enter/exit, shell boot
  page: '320ms',
  // loading: calm, purposeful
  loading: '1.4s',
} as const

export const EASING = {
  standard: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  emphasized: 'cubic-bezier(0.2, 0.9, 0.2, 1)',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  // a gentle ease-out for page transitions
  page: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
} as const

export type MotionToken = keyof typeof MOTION
export type EasingToken = keyof typeof EASING

/** Read a motion token as a number (ms) for JS-driven animations. */
export function motionMs(token: MotionToken): number {
  return Number(MOTION[token].match(/\d+/)?.[0] ?? 0)
}
