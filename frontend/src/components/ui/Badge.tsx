import type { ReactNode } from 'react'
import './ui.css'

type BadgeProps = {
  children: ReactNode
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
  className?: string
}

/** Badge / pill. Status is never conveyed by color alone — always pass a label. */
export function Badge({ children, tone = 'neutral', className = '' }: BadgeProps) {
  return <span className={`badge badge-${tone} ${className}`.trim()}>{children}</span>
}
