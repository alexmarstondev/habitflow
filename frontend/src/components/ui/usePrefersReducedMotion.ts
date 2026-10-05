import { useSyncExternalStore } from 'react'
import { prefersReducedMotion } from '../../lib/viewTransition'

const QUERY = '(prefers-reduced-motion: reduce)'

function subscribe(callback: () => void) {
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', callback)
  // The app's Settings toggle lives on <html data-motion>, not in the OS
  // preference, so watch it too — otherwise a component keeps animating after
  // the user asked for less motion.
  const observer = new MutationObserver(callback)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] })
  return () => {
    media.removeEventListener('change', callback)
    observer.disconnect()
  }
}

/**
 * Whether motion should be reduced — reactive. The answer itself comes from
 * the one canonical check in `lib/viewTransition` (app toggle first, then the
 * OS preference), so this hook and every non-hook caller can never disagree.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false)
}
