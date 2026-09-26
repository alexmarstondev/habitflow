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
  try {
    const transition = doc.startViewTransition(() => {
      updateRan = true
      flushSync(update)
    })
    void transition.finished.catch(() => undefined)
  } catch (error) {
    if (updateRan) throw error
    update()
  }
}
