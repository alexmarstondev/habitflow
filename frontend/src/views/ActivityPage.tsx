import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { getActivity, getMonth, type ActivityRow, type ActivitySummary, type MonthResponse } from '../api'
import Illustration from '../components/Illustration'

const RANGES = [
  [365, 'یک سال'], [180, '۶ ماه'], [90, '۳ ماه'], [30, '۳۰ روز'],
] as const
const WEEKDAYS_FA = ['دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه', 'یکشنبه']
const FA_MONTHS = ['ژانویه', 'فوریه', 'مارس', 'آپریل', 'می', 'ژوئن', 'جولای', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر']
type Metric = 'total' | 'habits' | 'focus'
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
const toFa = (value: number | string) => String(value).replace(/[0-9]/g, (digit) => FA_DIGITS[Number(digit)] ?? digit)

export default function ActivityPage() {
  const [rangeDays, setRangeDays] = useState<number>(365)
  const [metric, setMetric] = useState<Metric>('total')
  const [days, setDays] = useState<ActivityRow[] | null>(null)
  const [summary, setSummary] = useState<ActivitySummary | null>(null)
  const [errored, setErrored] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [activityMonths, setActivityMonths] = useState<MonthResponse[]>([])

  function chooseRange(value: number) {
    setRangeDays(value)
    setDays(null)
    setErrored(false)
  }

  function retry() {
    setDays(null)
    setErrored(false)
    setNonce((n) => n + 1)
  }

  useEffect(() => {
    getActivity(rangeDays)
      .then((data) => { setDays(data.days ?? []); setSummary(data.summary ?? null) })
      .catch((err) => { console.error('Failed to load activity', err); setDays([]); setErrored(true) })
  }, [rangeDays, nonce])

  useEffect(() => {
    const now = new Date()
    const months = Array.from({ length: 3 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - index, 1)
      return { year: date.getFullYear(), month: date.getMonth() + 1 }
    })
    Promise.all(months.map(({ year, month }) => getMonth(year, month)))
      .then(setActivityMonths)
      .catch((err) => console.error('Failed to load monthly habit activity', err))
  }, [nonce])

  function rowMetric(row: ActivityRow): number {
    if (metric === 'habits') return row.total_habits ? Math.round(row.completed / row.total_habits * 100) : 0
    if (metric === 'focus') return Math.min(100, Math.round(row.focus_minutes / 60 * 100))
    return row.score
  }

  const weeks = useMemo(() => {
    if (!days) return []
    const first = new Date(days[0].date + 'T00:00:00')
    const lead = (first.getDay() + 1) % 7          // Saturday-start grid
    const cells: (ActivityRow | null)[] = [...Array(lead).fill(null), ...days]
    while (cells.length % 7 !== 0) cells.push(null)
    const cols: (ActivityRow | null)[][] = []
    for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7))
    return cols
  }, [days])

  /* Month labels: shown on the first week column of each Gregorian month. */
  const monthLabels = useMemo(() => {
    if (!weeks.length) return []
    const labels: { label: string }[] = []
    for (let index = 0; index < weeks.length; index++) {
      const week = weeks[index]
      let entry: { label: string } = { label: '' }
      for (const cell of week) {
        if (cell) {
          const date = new Date(cell.date + 'T00:00:00')
          if (date.getDate() <= 7) {
            const previous = index > 0 ? labels[index - 1] : null
            if (!previous || previous.label !== FA_MONTHS[date.getMonth()]) {
              entry = { label: FA_MONTHS[date.getMonth()] }
            }
          }
          break
        }
      }
      labels.push(entry)
    }
    return labels
  }, [weeks])

  function levelOf(row: ActivityRow | null): number {
    if (!row) return -1
    if (metric === 'total') return row.level
    return rowMetric(row) === 0 ? 0 : rowMetric(row) < 25 ? 1
      : rowMetric(row) < 50 ? 2 : rowMetric(row) < 75 ? 3 : 4
  }

  const habitActivity = useMemo(() => {
    const byId = new Map<string, { name: string; color?: string; days: Record<string, boolean> }>()
    for (const month of activityMonths) {
      for (const habit of month.habits) {
        const existing = byId.get(habit.id) ?? { name: habit.name, color: habit.color, days: {} }
        Object.assign(existing.days, habit.days)
        byId.set(habit.id, existing)
      }
    }
    const end = new Date()
    const cells = Array.from({ length: 90 }, (_, index) => {
      const date = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (89 - index))
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    })
    return [...byId.entries()].map(([id, habit], index) => ({
      id,
      ...habit,
      cells,
      color: habit.color || ['#58cc02', '#1cb0f6', '#ce82ff', '#ff9600', '#ff4b4b'][index % 5],
      completed: cells.filter((date) => habit.days[date]).length,
    }))
  }, [activityMonths])

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">GROWTH ACTIVITY</span><h1>فعالیت <em>من</em></h1></div>
      <div className="range-tabs">
        {RANGES.map(([value, label]) => (
          <button key={value} className={rangeDays === value ? 'active' : ''} onClick={() => chooseRange(value)}>{label}</button>
        ))}
        <span className="metric-sep" />
        {[['total', 'کل'], ['habits', 'عادت'], ['focus', 'فوکوس']].map(([key, label]) => (
          <button key={key} className={metric === key ? 'active' : ''} onClick={() => setMetric(key as Metric)}>{label}</button>
        ))}
      </div>
    </header>

    {!days && <div className="skeleton-view"><div className="skel skel-card tall" /></div>}

    {days && (days.length === 0 ? (errored ? <div className="error-state">
      <Illustration kind="growth" size={130} />
      <p>بارگذاری فعالیت با خطا مواجه شد. اتصال اینترنت رو بررسی کن.</p>
      <button className="btn3d btn3d--ghost" onClick={retry}>تلاش دوباره</button>
    </div> : <div className="empty-illustrated">
      <Illustration kind="growth" size={150} />
      <p>هنوز فعالیتی ثبت نشده. اولین عادتت رو انجام بده تا نقشه اینجا زنده بشه.</p>
    </div>) : <>
      <div className="heatmap-scroll">
        <div className="cg-months" dir="ltr" aria-hidden="true">
          {monthLabels.map((entry, index) => (
            <span key={index} className="cg-month">{entry.label}</span>
          ))}
        </div>
        <div className="contribution-grid" dir="ltr" role="grid" aria-label="نقشه فعالیت روزانه">
          {weeks.map((week, wi) => <div className="cg-col" key={wi} role="row">
            {week.map((row, di) => {
              const lvl = levelOf(row)
              const tip = row
                ? metric === 'focus'
                  ? `${row.date} · فوکوس: ${row.focus_minutes} دقیقه · +${row.xp} امتیاز رشد`
                  : metric === 'habits'
                    ? `${row.date} · ${row.completed}/${row.total_habits} عادت انجام‌شده · +${row.xp} امتیاز رشد`
                    : `${row.date} · امتیاز ${row.score} · ${row.completed} عادت · +${row.xp} امتیاز رشد${row.perfect ? ' · عالی' : ''}`
                : ''
              return <span key={di}
                tabIndex={0}
                role="gridcell"
                aria-label={tip || 'روز خالی'}
                data-tip={tip}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && row) { /* focusable cells expose tooltip to screen readers */ }
                }}
                className={`heat-cell l${lvl}${row?.perfect && metric === 'total' ? ' perfect' : ''}`}
              >{row?.perfect && metric === 'total' ? 'عالی' : ''}</span>
            })}
          </div>)}
        </div>
      </div>

      <div className="heat-legend">
        <small>کمتر</small>
        {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`heat-cell l${l}`} />)}
        <small>بیشتر · روز عالی</small>
      </div>

      {habitActivity.length ? <section className="habit-activity-card">
        <div className="section-head">
          <div><span className="section-label">90 DAY HABIT MAP</span><h2>فعالیت هر عادت</h2></div>
          <small>۹۰ روز اخیر</small>
        </div>
        <div className="habit-activity-list">
          {habitActivity.map((habit) => (
            <div className="habit-activity-row" key={habit.id} style={{ '--habit-color': habit.color } as CSSProperties}>
              <div className="habit-activity-heading"><span className="habit-color-dot" /><b>{habit.name}</b><span>{toFa(habit.completed)} روز</span></div>
              <div className="habit-month-grid habit-90-grid" dir="ltr" aria-label={`${habit.name}: ${habit.completed} روز انجام شده`}>
                {habit.cells.map((date) => <span key={date} className={habit.days[date] ? 'done' : ''} title={date} />)}
              </div>
            </div>
          ))}
        </div>
      </section> : null}

      {summary && <section className="stat-strip">
        <div className="stat-chip"><b></b><div><small>استریک فعالیت</small><b>{summary.current_streak} روز</b></div></div>
        <div className="stat-chip"><b></b><div><small>روزهای فعال</small><b>{summary.active_days}</b></div></div>
        <div className="stat-chip"><b></b><div><small>مجموع امتیاز رشد</small><b>{summary.total_xp.toLocaleString()}</b></div></div>
        <div className="stat-chip"><b></b><div><small>فوکوس کل</small><b>{Math.round(summary.total_focus_minutes / 60 * 10) / 10} ساعت</b></div></div>
        <div className="stat-chip"><b></b><div><small>روزهای عالی</small><b>{summary.perfect_days}</b></div></div>
        {summary.best_day && <div className="stat-chip"><b></b><div><small>بهترین روز</small><b>{summary.best_day.date}</b></div></div>}
        {summary.best_weekday != null && <div className="stat-chip"><b></b><div><small>پرکاربردترین روز هفته</small><b>{WEEKDAYS_FA[summary.best_weekday]}</b></div></div>}
      </section>}
    </>)}
  </div>
}
