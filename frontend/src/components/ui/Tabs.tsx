import type { ReactNode } from 'react'
import './ui.css'

type TabsProps<T extends string> = {
  value: T
  tabs: { value: T; label: ReactNode; disabled?: boolean }[]
  onChange: (value: T) => void
  label: string
  className?: string
}

/** Horizontal tabs for desktop; scrolls horizontally on narrow screens. */
export function Tabs<T extends string>({ value, tabs, onChange, label, className = '' }: TabsProps<T>) {
  return <div className={`tabs${className ? ` ${className}` : ''}`} role="tablist" aria-label={label}>
    {tabs.map((tab) => <button
      key={tab.value}
      type="button"
      role="tab"
      aria-selected={tab.value === value}
      className={tab.value === value ? 'active' : ''}
      disabled={tab.disabled}
      onClick={() => onChange(tab.value)}
    >{tab.label}</button>)}
  </div>
}
