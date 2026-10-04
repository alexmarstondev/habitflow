import { flushSync } from 'react-dom'

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> }
}

export function prefersReducedMotion(): boolean {
  return document.documentElement.dataset.motion === 'reduced'
    || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

export function updateWithViewTransition(update: () => void): void {
  const doc = document as ViewTransitionDocument
  if (prefersReducedMotion() || !doc.startViewTransition) {
    update()
    return
  }

  let updateRan = false
  const root = document.documentElement
  try {
    // `view-transition-name` is scoped to `.os-content` by design-system.css and
    // may only be present while a transition runs: the name makes that element a
    // stacking context, so at rest every fixed overlay it contains (modals, the
    // habit wizard, onboarding, toasts) is capped beneath `.bottom-nav` (z:50)
    // and cannot be tapped.
    root.classList.add('is-view-transitioning')
    const transition = doc.startViewTransition(() => {
      updateRan = true
      flushSync(update)
    })
    void transition.finished
      .catch(() => undefined)
      .finally(() => root.classList.remove('is-view-transitioning'))
  } catch (error) {
    root.classList.remove('is-view-transitioning')
    if (updateRan) throw error
    update()
  }
}
