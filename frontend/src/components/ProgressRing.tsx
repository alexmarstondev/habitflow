import { toFaDigits } from '../lib/format'

type ProgressRingProps = {
  value: number
  size?: number
  label?: string
  className?: string
}

export function ProgressRing({ value, size = 132, label, className = '' }: ProgressRingProps) {
  const radius = 46
  const circumference = 2 * Math.PI * radius
  const safeValue = Math.max(0, Math.min(100, value))

  return <div
    className={`ring ${className}`.trim()}
    style={{ width: size, height: size }}
    role="img"
    aria-label={`${toFaDigits(String(Math.round(safeValue)))}٪ تکمیل${label ? ` · ${label}` : ''}`}
  >
    <svg viewBox="0 0 110 110" aria-hidden="true">
      <circle className="ring-track" cx="55" cy="55" r={radius} />
      <circle
        className="ring-value"
        cx="55"
        cy="55"
        r={radius}
        style={{ strokeDasharray: circumference, strokeDashoffset: circumference - (safeValue / 100) * circumference }}
      />
    </svg>
    <strong>{toFaDigits(String(Math.round(safeValue)))}٪</strong>
    {label && <small>{label}</small>}
  </div>
}
