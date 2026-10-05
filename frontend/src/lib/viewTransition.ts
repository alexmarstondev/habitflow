import { flushSync } from 'react-dom'

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> }
}

const transitionDocument = document as ViewTransitionDocument
const supportsViewTransitions = typeof transitionDocument.startViewTransition === 'function'

if (supportsViewTransitions) {
  document.documentElement.classList.add('view-transitions-supported')
}

export function updateViewWithTransition(update: () => void) {
  const reducedMotion = document.documentElement.dataset.motion === 'reduced'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const startTransition = transitionDocument.startViewTransition

  if (!startTransition || reducedMotion) {
    update()
    return
  }

  startTransition.call(transitionDocument, () => flushSync(update))
}
