import { useId } from 'react'
import type { CSSProperties } from 'react'
import './ui.css'

type SliderProps = {
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (value: number) => void
  /**
   * Fired when the user stops dragging (pointer release). Use this to persist,
   * so a drag does not issue a request per pixel.
   */
  onCommit?: (value: number) => void
  /** Visible label; also becomes the accessible name. */
  label?: string
  /** Renders the current value next to the label. */
  showValue?: boolean
  /** Formats the displayed value (defaults to the raw number). */
  format?: (value: number) => string
  disabled?: boolean
  className?: string
}

/**
 * Range slider built on a native `<input type="range">` so keyboard support,
 * screen-reader announcements and touch handling stay correct. The visible
 * track and thumb are drawn with a CSS gradient driven by `--slider-fill`,
 * which is the only reason the input is visually hidden but still focusable.
 */
export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  onCommit,
  label,
  showValue = false,
  format,
  disabled = false,
  className = '',
}: SliderProps) {
  const id = useId()
  const span = max - min || 1
  const ratio = Math.min(100, Math.max(0, ((value - min) / span) * 100))
  const text = format ? format(value) : String(value)

  return <div className={`slider${disabled ? ' is-disabled' : ''} ${className}`.trim()}>
    {(label || showValue) && <div className="slider-head">
      {label && <label htmlFor={id}>{label}</label>}
      {showValue && <b>{text}</b>}
    </div>}
    <input
      id={id}
      className="slider-input"
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(Number(event.target.value))}
      onMouseUp={(event) => onCommit?.(Number(event.currentTarget.value))}
      onTouchEnd={(event) => onCommit?.(Number(event.currentTarget.value))}
      onKeyUp={(event) => onCommit?.(Number(event.currentTarget.value))}
      style={{ '--slider-fill': `${ratio}%` } as CSSProperties}
    />
  </div>
}
