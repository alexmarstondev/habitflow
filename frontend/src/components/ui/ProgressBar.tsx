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
  const safe = Math.max(0, Math.min(100, value))
  return <div className={`progressbar ${size === 'sm' ? 'sm' : ''} ${className}`.trim()}>
    {(label || showValue) && <div className="progressbar-head">
      {label && <span>{label}</span>}
      {showValue && <b>{Math.round(safe)}٪</b>}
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
