import { Minus, Plus } from 'lucide-react'
import { toFaDigits } from '../../lib/format'
import './NumberStepper.css'

type NumberValue = number | ''

type NumberStepperProps = {
  value: NumberValue
  onChange: (value: NumberValue) => void
  min?: number
  max?: number
  step?: number
  label?: string
  /** Suffix in the value slot, e.g. a unit. Never part of the editable number. */
  unit?: string
  disabled?: boolean
  /** Shown when nothing has been entered yet. */
  placeholder?: string
  className?: string
}

function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
}

function clamp(value: number, min?: number, max?: number) {
  return Math.min(max ?? value, Math.max(min ?? value, value))
}

/**
 * A number control with no browser spinner in sight.
 *
 * The input is `type="text"` with a numeric input mode, so no white spinner,
 * no native arrows and no scroll-wheel surprise ever render — those were the
 * two ways this control previously looked like a browser default. Buttons and
 * the field are one surface, with hover, press, focus, disabled and touch
 * states carried entirely by theme tokens.
 */
export function NumberStepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  unit,
  disabled = false,
  placeholder,
  className = '',
}: NumberStepperProps) {
  const current = typeof value === 'number' && Number.isFinite(value) ? value : min ?? 0
  const empty = value === ''
  const update = (next: number | '') => onChange(next === '' ? '' : clamp(next, min, max))
  const changeBy = (direction: -1 | 1) => update(current + direction * step)

  const atMin = min !== undefined && current <= min
  const atMax = max !== undefined && current >= max

  return (
    <div className={`number-stepper ${className}`.trim()} data-disabled={disabled || undefined}>
      <button
        type="button"
        className="number-stepper-button is-decrement"
        onClick={() => changeBy(-1)}
        disabled={disabled || atMin}
        aria-label={label ? `کاهش ${label}` : 'کاهش مقدار'}
        tabIndex={-1}
      >
        <Minus size={15} strokeWidth={2.5} aria-hidden="true" />
      </button>

      <div className="number-stepper-field">
        <input
          className="number-stepper-input"
          type="text"
          inputMode="numeric"
          dir="ltr"
          // Kept off `type="number"`: that is what produced the native spinner
          // and the scroll-wheel side effect.
          pattern="[0-9۰-۹٠-٩]*"
          value={empty ? '' : toFaDigits(value as number)}
          placeholder={empty ? (placeholder ?? '') : undefined}
          onChange={(event) => {
            const raw = normalizeDigits(event.target.value).replace(/[^\d]/g, '')
            update(raw === '' ? '' : Number(raw))
          }}
          onBlur={() => {
            // An empty field on blur resolves to the floor rather than staying
            // blank, so the control never presents an ambiguous empty number.
            if (empty) update(min ?? 0)
          }}
          aria-label={label}
          disabled={disabled}
        />
        {unit && <span className="number-stepper-unit" aria-hidden="true">{unit}</span>}
      </div>

      <button
        type="button"
        className="number-stepper-button is-increment"
        onClick={() => changeBy(1)}
        disabled={disabled || atMax}
        aria-label={label ? `افزایش ${label}` : 'افزایش مقدار'}
        tabIndex={-1}
      >
        <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  )
}