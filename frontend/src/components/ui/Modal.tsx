import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from './IconButton'
import { dragOffset, shouldDismiss } from '../../lib/sheetGesture'
import { prefersReducedMotion } from '../../lib/viewTransition'
import './ui.css'

type ModalProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  className?: string
}

/**
 * The one dialog primitive.
 *
 * On narrow viewports it is a bottom sheet — grip, slide-up entrance, and
 * swipe-down to dismiss from the header/grip only (never the body, so content
 * keeps its normal touch scrolling). From 720px up it is a centred floating
 * surface where dragging is disabled, because swipe-dismiss is the wrong
 * affordance for a centred dialog.
 *
 * Keyboard and focus: Escape, backdrop click, body scroll lock, initial focus
 * and focus restore. Gesture maths lives in lib/sheetGesture so it is tested.
 */
export function Modal({ open, onClose, title, children, footer, className = '' }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const dragRef = useRef<{ id: number | null; startY: number; lastY: number; lastT: number; dy: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [offset, setOffset] = useState(0)
  const [dismissing, setDismissing] = useState(false)

  // Reset on reopen so a dismissed dialog does not animate back in mid-drag.
  // Adjusting state during render is React's sanctioned pattern for reacting
  // to a prop change; doing it in an effect causes an extra render pass.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setOffset(0)
      setDragging(false)
      setDismissing(false)
    }
  }

  // The open/close choreography keys on `open` alone. Callers pass inline
  // onClose arrows, and re-running this effect per parent render would steal
  // focus from inputs on every keystroke of a controlled form.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  useEffect(() => {
    if (!open) return
    restoreRef.current = document.activeElement as HTMLElement | null
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.requestAnimationFrame(() => panelRef.current?.focus())
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflow
      restoreRef.current?.focus?.()
    }
  }, [open])

  if (!open) return null

  const dismiss = () => {
    const el = panelRef.current
    setDismissing(true)
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      onClose()
    }
    if (el && !prefersReducedMotion()) {
      const onEnd = (event: AnimationEvent) => {
        if (event.target !== el) return
        el.removeEventListener('animationend', onEnd)
        done()
      }
      el.addEventListener('animationend', onEnd)
      window.setTimeout(done, 400)   // fallback when the animation never runs
    } else {
      done()
    }
  }

  /** Only a touch/pen drag on a phone-width, bottom-anchored sheet dismisses. */
  const canDrag = (event: React.PointerEvent) =>
    event.pointerType !== 'mouse' && !window.matchMedia?.('(min-width: 720px)').matches

  const onPointerDown = (event: React.PointerEvent) => {
    if (!canDrag(event)) return
    if ((event.target as HTMLElement).closest('button')) return   // clicks still work
    // Capture, otherwise the pointer events stop the moment the finger
    // leaves the grip/header and the sheet is left stuck mid-drag.
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // jsdom has no pointer capture; the events already target the grip.
    }
    dragRef.current = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp, dy: 0 }
    setDragging(true)
  }

  const onPointerMove = (event: React.PointerEvent) => {
    const d = dragRef.current
    if (!d || d.id !== event.pointerId) return
    d.dy = event.clientY - d.startY
    d.lastY = event.clientY
    d.lastT = event.timeStamp
    setOffset(dragOffset(d.dy))
  }

  const onPointerUp = (event: React.PointerEvent) => {
    const d = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (!d || d.id !== event.pointerId) return
    const dt = Math.max(1, event.timeStamp - d.lastT || 1)
    const velocity = (event.clientY - d.lastY) / dt
    if (shouldDismiss(d.dy, panelRef.current?.offsetHeight ?? 0, velocity)) dismiss()
    else setOffset(0)
  }

  const grip = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <div
      ref={panelRef}
      className={[
        'modal-panel',
        className,
        dragging ? 'is-dragging' : '',
        dismissing ? 'is-dismissing' : '',
      ].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={offset ? { transform: `translateY(${offset}px)` } : undefined}
    >
      <div className="modal-grabber" aria-hidden="true" {...grip} />
      <header className="modal-head" {...grip}>
        <h2 id={titleId}>{title}</h2>
        <IconButton label="بستن" onClick={onClose}><X size={16} /></IconButton>
      </header>
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-foot">{footer}</footer>}
    </div>
  </div>
}
