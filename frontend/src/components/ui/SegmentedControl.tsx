import type { ReactNode } from 'react'
import './ui.css'

type SegmentedOption<T> = { value: T; label: ReactNode; disabled?: boolean }

type SegmentedControlProps<T> = {
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  label?: string
  className?: string
}

/** Canonical segmented control (tabs-like switch between 2+ options). */
export function SegmentedControl<T>({ value, options, onChange, label, className = '' }: SegmentedControlProps<T>) {
  return <div className={`segmented${className ? ` ${className}` : ''}`} role="tablist" aria-label={label}>
    {options.map((option) => <button
      key={String(option.value)}
      type="button"
      role="tab"
      aria-selected={option.value === value}
      className={option.value === value ? 'active' : ''}
      disabled={option.disabled}
      onClick={() => onChange(option.value)}
    >{option.label}</button>)}
  </div>
}
