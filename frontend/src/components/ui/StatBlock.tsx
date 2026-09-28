import type { ReactNode } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import './ui.css'
import { formatNumber } from '../../lib/format'

type StatBlockProps = {
  label: ReactNode
  value: ReactNode
  /** Signed delta vs the previous period; omit when there is no real comparison. */
  delta?: number
  hint?: ReactNode
  icon?: ReactNode
  className?: string
}

/** Compact stat block: label + value + optional delta. */
export function StatBlock({ label, value, delta, hint, icon, className = '' }: StatBlockProps) {
  const hasDelta = typeof delta === 'number' && Number.isFinite(delta) && delta !== 0
  const up = hasDelta && (delta as number) > 0
  return <div className={`statblock ${className}`.trim()}>
    <span className="statblock-label">{icon}{label}</span>
    <strong className="statblock-value">{value}</strong>
    {hasDelta && <span className={`statblock-delta ${up ? 'up' : 'down'}`}>
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {`${up ? '+' : '−'}${formatNumber(Math.abs(delta as number))}`}
    </span>}
    {hint && <small className="statblock-hint">{hint}</small>}
  </div>
}
