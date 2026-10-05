import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Modal keyboard contract in one place (audit §1.2): while `active`, Tab and
 * Shift+Tab cycle inside `ref`, Escape calls `onEscape`, and focus returns to
 * whatever was focused before the dialog opened.
 *
 * `onEscape` is read through a ref so callers may pass an inline arrow without
 * restarting the effect (and dropping focus) on every render. Only for
 * modal dialogs — anchored popovers should not trap Tab.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean, onEscape: () => void) {
  const escapeRef = useRef(onEscape)
  useEffect(() => { escapeRef.current = onEscape })

  useEffect(() => {
    if (!active) return
    const restore = document.activeElement as HTMLElement | null

    // Move focus in on open. A modal that leaves focus on <body> strands
    // keyboard and screen-reader users outside the dialog, so Tab would only
    // reach it after a full document sweep.
    const opened = ref.current
    if (opened) {
      const firstVisible = [...opened.querySelectorAll<HTMLElement>(FOCUSABLE)].find((el) => {
        const style = getComputedStyle(el)
        return style.display !== 'none' && style.visibility !== 'hidden'
      })
      ;(firstVisible ?? opened).focus()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        escapeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const root = ref.current
      if (!root) return
      // getComputedStyle, not layout probes: jsdom has no layout, and a
      // display:none/visibility:hidden control must not receive focus.
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
        const style = getComputedStyle(el)
        return style.display !== 'none' && style.visibility !== 'hidden'
      })
      if (!items.length) {
        event.preventDefault()
        root.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const current = document.activeElement
      const inside = current instanceof HTMLElement && root.contains(current)
      if (event.shiftKey && (!inside || current === first)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (!inside || current === last)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      restore?.focus?.()
    }
  }, [active, ref])
}
