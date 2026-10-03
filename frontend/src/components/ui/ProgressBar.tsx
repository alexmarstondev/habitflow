import { clampPercent, formatPercent } from '../../lib/format'
import './ui.css'

type ProgressBarProps = {
  /** 0–100; values outside the range are clamped, never rendered as overflow. */
  value: number
  label?: string
  showValue?: boolean
  size?: 'sm' | 'md'
  className?: string
}

export function ProgressBar({ value, label, showValue = false, size = 'md', className = '' }: ProgressBarProps) {
  // clampPercent, not Math.min/Math.max: Math.min(100, NaN) is NaN, which would
  // put "NaN٪" in the label and width:NaN% on the fill (Section 0.9).
  const safe = clampPercent(value)
  return <div className={`progressbar ${size === 'sm' ? 'sm' : ''} ${className}`.trim()}>
    {(label || showValue) && <div className="progressbar-head">
      {label && <span>{label}</span>}
      {showValue && <b>{formatPercent(safe)}</b>}
    </div>}
    <div
      className="progressbar-track"
      role="progressbar"
      aria-valuenow={Math.round(safe)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'درصد پیشرفت'}
    >
      <span className="progressbar-fill" style={{ width: `${safe}%` }} />
    </div>
  </div>
}
