import type { KeyboardEvent, MouseEvent } from 'react'
import './ui.css'

type CompletionCheckProps = {
  checked: boolean
  size?: number
  label?: string
  /** When provided the check becomes a real control: clickable and focusable. */
  onToggle?: (event: MouseEvent<HTMLSpanElement> | KeyboardEvent<HTMLSpanElement>) => void
}

/**
 * Completion check (Appendix A.4): a brief, subtle confirmation used by
 * Checklist and Habits. No confetti, no looping glow.
 */
export function CompletionCheck({ checked, size = 24, label, onToggle }: CompletionCheckProps) {
  return <span
    className={`completion-check${checked ? ' is-checked' : ''}`}
    style={{ width: size, height: size }}
    role="checkbox"
    aria-checked={checked}
    aria-label={label ?? (checked ? 'انجام شد' : 'انجام نشده')}
    tabIndex={onToggle ? 0 : undefined}
    onClick={onToggle}
    onKeyDown={(event) => {
      if (!onToggle) return
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        onToggle(event)
      }
    }}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 13l4 4L19 7" fill="none" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
}
