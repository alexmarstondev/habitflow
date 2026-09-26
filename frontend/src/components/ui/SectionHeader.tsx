import type { ReactNode } from 'react'
import './ui.css'

type SectionHeaderProps = {
  title: ReactNode
  /** Small uppercase kicker above the title, e.g. "TODAY". */
  kicker?: ReactNode
  action?: ReactNode
  className?: string
}

export function SectionHeader({ title, kicker, action, className = '' }: SectionHeaderProps) {
  return <header className={`sectionhead ${className}`.trim()}>
    <div>
      {kicker && <span className="sectionhead-kicker">{kicker}</span>}
      <h2>{title}</h2>
    </div>
    {action}
  </header>
}
