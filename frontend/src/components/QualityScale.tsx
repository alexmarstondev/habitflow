import './QualityScale.css'

type QualityScaleProps = {
  value: number | ''
  onChange: (value: number) => void
  disabled?: boolean
}

export function QualityScale({ value, onChange, disabled = false }: QualityScaleProps) {
  return (
    <div className="quality-scale" role="radiogroup" aria-label="کیفیت تمرکز از ۱۰" data-disabled={disabled || undefined}>
      <div className="quality-scale-head">
        <span>کیفیت تمرکز</span>
        <strong>{value === '' ? '—' : `${value}/10`}</strong>
      </div>
      <div className="quality-scale-options">
        {Array.from({ length: 10 }, (_, index) => {
          const score = index + 1
          return <button
            key={score}
            type="button"
            role="radio"
            aria-label={`${score} از ۱۰`}
            aria-checked={value === score}
            className={value === score ? 'active' : ''}
            disabled={disabled}
            onClick={() => onChange(score)}
          >{score}</button>
        })}
      </div>
    </div>
  )
}
