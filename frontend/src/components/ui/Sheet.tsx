import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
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
 * Mobile bottom sheet. On narrow viewports it slides up from the bottom edge
 * and can be dismissed by dragging it down; from `sheetBreakpoint` up it
 * behaves as a centred modal, where swipe-dismiss would be wrong.
 *
 * The drag maths lives in lib/sheetGesture so it is unit-tested.
 */
export function Sheet({ open, onClose, title, children, footer, className = '' }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null)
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

  if (!open) return null

  const finish = () => {
    setClosing(true)
    const done = () => onClose()
    const el = panelRef.current
    if (el && !prefersReduced()) {
      let settled = false
      const once = () => { if (!settled) { settled = true; done() } }
      el.addEventListener('zentra-sheet-dismissed', once, { once: true })
      window.setTimeout(once, 320)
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

  return <div className="zentra-sheet-layer" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <div
      ref={panelRef}
      className={[
        'zentra-sheet',
        dragging ? 'is-dragging' : '',
        closing ? 'is-closing' : '',
        className,
      ].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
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
        <button type="button" className="zentra-sheet-close" aria-label="بستن" onClick={onClose}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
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
