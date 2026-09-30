import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from './IconButton'
import { dragOffset, shouldDismiss } from '../../lib/sheetGesture'
import './ui.css'

type SheetProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  className?: string
}

/**
 * Mobile bottom sheet: slides up from the bottom edge and can be dismissed by
 * dragging it down. From 720px up it renders as a centred floating surface,
 * where dragging is disabled because swipe-dismiss is the wrong affordance for
 * a centred dialog.
 *
 * Keyboard and focus behaviour matches `Modal` — Escape, backdrop click,
 * scroll lock, initial focus and focus restore. The drag maths lives in
 * lib/sheetGesture so it is unit-tested rather than guessed.
 */
export function Sheet({ open, onClose, title, children, footer, className = '' }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const dragRef = useRef<{ id: number | null; startY: number; lastY: number; lastT: number; dy: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [offset, setOffset] = useState(0)
  const [closing, setClosing] = useState(false)

  // Reset when the sheet reopens, so a dismissed sheet does not animate back
  // in mid-drag. Adjusting state during render is React's sanctioned pattern
  // for reacting to a prop change; doing it in an effect would cause an extra
  // render pass (and trips react-hooks/set-state-in-effect).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setOffset(0)
      setDragging(false)
      setClosing(false)
    }
  }

  useEffect(() => {
    if (!open) return
    restoreRef.current = document.activeElement as HTMLElement | null
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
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
  }, [open, onClose])

  if (!open) return null

  const finish = () => {
    const el = panelRef.current
    setClosing(true)
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      onClose()
    }
    if (el && !prefersReduced()) {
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

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.pointerType === 'mouse') return   // mouse users get the close button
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
    if (shouldDismiss(d.dy, panelRef.current?.offsetHeight ?? 0, velocity)) finish()
    else setOffset(0)
  }

  return <div className="zentra-sheet-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <div
      ref={panelRef}
      className={['zentra-sheet', dragging ? 'is-dragging' : '', closing ? 'is-closing' : '', className].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : undefined}
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={offset ? { transform: `translateY(${offset}px)` } : undefined}
    >
      <div className="zentra-sheet-grabber" aria-hidden="true" />
      <header className="zentra-sheet-head">
        <h2>{title}</h2>
        <IconButton label="بستن" className="zentra-sheet-close" onClick={onClose}>
          <X size={16} />
        </IconButton>
      </header>
      <div className="zentra-sheet-body">{children}</div>
      {footer && <footer className="zentra-sheet-foot">{footer}</footer>}
    </div>
  </div>
}

function prefersReduced(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
