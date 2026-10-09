import { QUALITY_LEVELS, QUALITY_MAX, QUALITY_MIN, normalizeQuality } from '../../lib/focusReview'
import { clampPercent, toFaDigits } from '../../lib/format'
import './QualityScale.css'

/**
 * Quality as a judgement of the part, on 1..5.
 *
 * This replaces a NumberStepper, which made the user count up to ten presses to
 * say "that went badly". No native radio, select or range input is involved —
 * the whole scale is one radiogroup of buttons, so it is keyboard operable,
 * announces its state, and is styled entirely from theme tokens.
 *
 * Nothing is preselected: a rating the user never chose must never appear as
 * one, so the scale renders unselected until they touch it.
 */
type QualityScaleProps = {
  value: number | '' | null | undefined
  onChange: (value: number) => void
  label?: string
  disabled?: boolean
  className?: string
}

export function QualityScale({
  value,
  onChange,
  label = 'کیفیت این پارت',
  disabled = false,
  className = '',
}: QualityScaleProps) {
  const current = normalizeQuality(value ?? '')

  return (
    <div className={`quality-scale ${className}`.trim()} role="radiogroup" aria-label={label} data-disabled={disabled || undefined}>
      <span className="quality-scale__label">{label}</span>
      <div className="quality-scale__track">
        {QUALITY_LEVELS.map((level) => {
          const selected = current === level.value
          const filled = current != null && level.value <= current
          return (
            <button
              key={level.value}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected || (current == null && level.value === QUALITY_MIN) ? 0 : -1}
              disabled={disabled}
              className={`quality-step ${selected ? 'is-selected' : ''} ${filled ? 'is-filled' : ''}`}
              style={{ '--step': level.value / QUALITY_MAX } as React.CSSProperties}
              title={`${level.label} — ${level.hint}`}
              onClick={() => onChange(level.value)}
              onKeyDown={(event) => {
                // Arrow keys move the selection, which is what a radiogroup is
                // expected to do; without this it is four extra tab stops.
                const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1
                  : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0
                if (!step) return
                event.preventDefault()
                const from = current ?? QUALITY_MIN
                const next = Math.min(QUALITY_MAX, Math.max(QUALITY_MIN, from + step))
                onChange(next)
              }}
            >
              <span className="quality-step__dot" aria-hidden="true" />
              <span className="quality-step__label">{level.label}</span>
              <span className="visually-hidden">{toFaDigits(level.value)} از {toFaDigits(QUALITY_MAX)} — {level.hint}</span>
            </button>
          )
        })}
      </div>
      {current != null
        ? <p className="quality-scale__hint">{QUALITY_LEVELS[current - QUALITY_MIN]?.hint}</p>
        : <p className="quality-scale__hint is-muted">اگر دوست داری، کیفیت این پارت را مشخص کن.</p>}
    </div>
  )
}

/** A compact read-only rendering of a stored rating. */
export function QualityBadge({ value, className = '' }: { value: number | null | undefined; className?: string }) {
  const current = normalizeQuality(value ?? '')
  if (current == null) return <span className={`quality-badge is-empty ${className}`.trim()}>ثبت نشده</span>
  const level = QUALITY_LEVELS[current - QUALITY_MIN]
  return (
    <span
      className={`quality-badge ${className}`.trim()}
      style={{ '--fill': clampPercent((current / QUALITY_MAX) * 100) } as React.CSSProperties}
    >
      {level.label}
    </span>
  )
}