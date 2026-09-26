import { useId } from 'react'
import type { ReactNode } from 'react'
import './ui.css'

type SwitchProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
  className?: string
}

/** Canonical switch. Replaces default checkboxes; real `role="switch"` button. */
export function Switch({ checked, onChange, label, description, disabled, className = '' }: SwitchProps) {
  const id = useId()
  return <div className={`switch-row${disabled ? ' is-disabled' : ''} ${className}`.trim()}>
    <span className="switch-text">
      <label className="switch-label" htmlFor={id}>{label}</label>
      {description && <small className="switch-desc">{description}</small>}
    </span>
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={typeof label === 'string' ? label : undefined}
      className={`switch${checked ? ' on' : ''}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <i aria-hidden="true" />
    </button>
  </div>
}
