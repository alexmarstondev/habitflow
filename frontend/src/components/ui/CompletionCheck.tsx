import './ui.css'

type CompletionCheckProps = { checked: boolean; size?: number; label?: string }

/**
 * Completion check (Appendix A.4): a brief, subtle confirmation used by
 * Checklist and Habits. No confetti, no looping glow.
 */
export function CompletionCheck({ checked, size = 24, label }: CompletionCheckProps) {
  return <span
    className={`completion-check${checked ? ' is-checked' : ''}`}
    style={{ width: size, height: size }}
    role="checkbox"
    aria-checked={checked}
    aria-label={label ?? (checked ? 'انجام شد' : 'انجام نشده')}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 13l4 4L19 7" fill="none" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
}
