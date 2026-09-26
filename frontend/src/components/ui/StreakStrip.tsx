import './ui.css'

type StreakStripProps = {
  /** One entry per day, oldest first. */
  days: { date: string; active: boolean }[]
  className?: string
}

/** Compact 14-day momentum strip (Appendix A.5). Active state is not color-only. */
export function StreakStrip({ days, className = '' }: StreakStripProps) {
  return <div className={`streakstrip ${className}`.trim()}>
    {days.map((day) => <span
      key={day.date}
      className={`streakstrip-cell${day.active ? ' is-active' : ''}`}
      title={`${day.date}${day.active ? ' · فعال' : ''}`}
      aria-label={`${day.date} ${day.active ? 'فعال' : 'بدون فعالیت'}`}
      role="img"
    >{day.date.slice(-2)}</span>)}
  </div>
}
