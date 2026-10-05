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
  disabled?: boolean
  className?: string
}

function normalizeDigits(value: string): string {
  return value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
}

function clamp(value: number, min?: number, max?: number) {
  return Math.min(max ?? value, Math.max(min ?? value, value))
}

export function NumberStepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  disabled = false,
  className = '',
}: NumberStepperProps) {
  const current = typeof value === 'number' ? value : min ?? 0
  const update = (next: number | '') => onChange(next === '' ? '' : clamp(next, min, max))
  const changeBy = (direction: -1 | 1) => update(current + direction * step)

  return <div className={`number-stepper ${className}`.trim()} data-disabled={disabled || undefined}>
    <button type="button" className="number-stepper-button" onClick={() => changeBy(-1)}
      disabled={disabled || (min !== undefined && current <= min)} aria-label={label ? `کاهش ${label}` : 'کاهش مقدار'}>
      <Minus size={16} strokeWidth={2.5} />
    </button>
    <input
      className="number-stepper-input"
      type="text"
       inputMode="numeric"
       dir="ltr"
       pattern="[0-9۰-۹٠-٩]*"
      value={value === '' ? '' : toFaDigits(value)}
      onChange={(event) => {
        const raw = normalizeDigits(event.target.value).replace(/[^\d]/g, '')
        update(raw === '' ? '' : Number(raw))
      }}
      aria-label={label}
      disabled={disabled}
    />
    <button type="button" className="number-stepper-button" onClick={() => changeBy(1)}
      disabled={disabled || (max !== undefined && current >= max)} aria-label={label ? `افزایش ${label}` : 'افزایش مقدار'}>
      <Plus size={16} strokeWidth={2.5} />
    </button>
  </div>
}
