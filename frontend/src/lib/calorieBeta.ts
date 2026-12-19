import type { View } from './nav'

/**
 * Calorie tracker — public Beta gate (unified brief section H).
 *
 * The tracker implementation, the `/api/nutrition/*` endpoints and every
 * stored record stay intact. What is gated is the *door*: while the beta is
 * being hardened, regular users land on the read-only CalorieBeta preview
 * instead of a working tracker, so an unfinished log never gets presented as
 * a finished one. Admins keep the real page open for QA and curation.
 *
 * Flip `CALORIE_BETA_PUBLIC` once the catalog and target math are ready to
 * open to everyone.
 */
export const CALORIE_BETA_PUBLIC = false

export function canUseCalorieTracker(isAdmin: boolean, publicBeta: boolean = CALORIE_BETA_PUBLIC): boolean {
  return publicBeta || isAdmin
}

/** The view an unavailable /calories route sends a regular user back to. */
export const CALORIE_BETA_RETURN_VIEW: View = 'dashboard'
