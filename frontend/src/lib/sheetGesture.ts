/**
 * Swipe-to-dismiss geometry for bottom sheets.
 *
 * Kept separate from the component so the threshold maths is unit-testable
 * without a DOM, and so the same numbers can be reused by any sheet.
 */

/** Below this vertical travel (px) we treat the gesture as a scroll, not a dismiss. */
export const DISMISS_SLOP = 12

/** Fraction of the panel height that must be dragged before release dismisses. */
export const DISMISS_RATIO = 0.3

/** A flick faster than this (px/ms) dismisses regardless of distance. */
export const DISMISS_VELOCITY = 0.5

/**
 * Decide whether a released drag should dismiss the sheet.
 *
 * @param dy       vertical travel in px (positive = dragged down)
 * @param height   sheet height in px
 * @param velocity px/ms at release (positive = moving down)
 */
export function shouldDismiss(dy: number, height: number, velocity = 0): boolean {
  if (dy <= DISMISS_SLOP) return false
  if (velocity >= DISMISS_VELOCITY) return true
  if (height <= 0) return false
  return dy >= height * DISMISS_RATIO
}

/**
 * How far the sheet should follow the finger. Resistance is applied past the
 * slop threshold so the sheet never feels stuck, and a downward drag is damped
 * slightly to read as "peel this away" rather than "scroll the page".
 */
export function dragOffset(dy: number): number {
  if (dy <= 0) return dy * 0.35
  if (dy <= DISMISS_SLOP) return dy * 0.25
  return DISMISS_SLOP * 0.25 + (dy - DISMISS_SLOP) * 0.9
}
