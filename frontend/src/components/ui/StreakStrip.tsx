import { toFaDigits } from '../../lib/format'
import './ui.css'

const DAY_LABEL = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'short', day: 'numeric' })

type StreakStripProps = {
  /** One entry per day, oldest first. */
  days: { date: string; active: boolean }[]
  className?: string
}

/** Compact 14-day momentum strip (Appendix A.5). Active state is not color-only. */
export function StreakStrip({ days, className = '' }: StreakStripProps) {
  return <div className={`streakstrip ${className}`.trim()}>
    {days.map((day) => {
      const label = DAY_LABEL.format(new Date(`${day.date}T00:00:00`))
      return <span
        key={day.date}
        className={`streakstrip-cell${day.active ? ' is-active' : ''}`}
        title={`${label}${day.active ? ' · فعال' : ''}`}
        aria-label={`${label} ${day.active ? 'فعال' : 'بدون فعالیت'}`}
        role="img"
      >{toFaDigits(day.date.slice(-2))}</span>
    })}
  </div>
}
