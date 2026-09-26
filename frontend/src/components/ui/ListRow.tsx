import type { ReactNode } from 'react'
import './ui.css'

type ListRowProps = {
  icon?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  meta?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  className?: string
}

/** Canonical list row used by Activity, History and detail lists. */
export function ListRow({ icon, title, subtitle, meta, trailing, onClick, className = '' }: ListRowProps) {
  const Element = onClick ? 'button' : 'div'
  return <Element
    className={`listrow${onClick ? ' is-clickable' : ''} ${className}`.trim()}
    {...(onClick ? { type: 'button' as const, onClick } : {})}
  >
    {icon && <span className="listrow-icon" aria-hidden="true">{icon}</span>}
    <span className="listrow-body">
      <span className="listrow-title">{title}</span>
      {subtitle && <span className="listrow-sub">{subtitle}</span>}
    </span>
    {meta && <span className="listrow-meta">{meta}</span>}
    {trailing}
  </Element>
}
