import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Apple, CheckCircle2, Focus, ListChecks, Target, Trophy, Users } from 'lucide-react'
import { getActivity, getMonth, type ActivityEvent, type ActivityRow, type ActivitySummary, type MonthResponse } from '../api'
import Illustration from '../components/Illustration'

const RANGES = [
  [365, 'یک سال'], [180, '۶ ماه'], [90, '۳ ماه'], [30, '۳۰ روز'],
] as const
const WEEKDAYS_FA = ['دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه', 'یکشنبه']
const FA_MONTHS = ['ژانویه', 'فوریه', 'مارس', 'آپریل', 'می', 'ژوئن', 'جولای', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر']
type Metric = 'total' | 'habits' | 'focus'
type EventType = ActivityEvent['type']
const EVENT_RANGES = [['today', 'امروز'], ['yesterday', 'دیروز'], ['week', 'هفته'], ['month', 'ماه'], ['all', 'همه']] as const
const EVENT_TYPES: [EventType, string][] = [
  ['focus', 'فوکوس'], ['habit', 'عادت'], ['checklist', 'چک‌لیست'], ['calorie', 'کالری'],
  ['achievement', 'دستاورد'], ['group', 'گروه'],
]
const EVENT_ICONS = { focus: Focus, habit: Target, checklist: ListChecks, calorie: Apple, achievement: Trophy, challenge: Trophy, group: Users }
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
const toFa = (value: number | string) => String(value).replace(/[0-9]/g, (digit) => FA_DIGITS[Number(digit)] ?? digit)
const jalaliMonth = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' }).formatToParts(date)
  return { year: Number(parts.find((part) => part.type === 'year')?.value), month: Number(parts.find((part) => part.type === 'month')?.value) }
}

export default function ActivityPage() {
  const [rangeDays, setRangeDays] = useState<number>(365)
  const [eventRange, setEventRange] = useState<string>('month')
  const [eventTypes, setEventTypes] = useState<EventType[]>([])
  const [eventCursor, setEventCursor] = useState('')
  const [metric, setMetric] = useState<Metric>('total')
  const [days, setDays] = useState<ActivityRow[] | null>(null)
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [summary, setSummary] = useState<ActivitySummary | null>(null)
  const [errored, setErrored] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [activityMonths, setActivityMonths] = useState<MonthResponse[]>([])
  const [selected, setSelected] = useState<ActivityRow | null>(null)

  function chooseRange(value: number) {
    setRangeDays(value)
    setDays(null)
    setErrored(false)
  }

  function chooseEventRange(value: string) {
    setEventRange(value)
    setEventCursor('')
  }

  function toggleEventType(value: EventType) {
    setEventCursor('')
    setEventTypes((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])
  }

  function retry() {
    setDays(null)
    setEvents([])
    setEventCursor('')
    setErrored(false)
    setNonce((n) => n + 1)
  }

  useEffect(() => {
    getActivity(rangeDays, { range: eventRange, types: eventTypes, cursor: eventCursor || undefined })
      .then((data) => {
        setDays(data.days ?? [])
        setEvents((current) => eventCursor ? [...current, ...(data.events ?? [])] : data.events ?? [])
        setNextCursor(data.next_cursor ?? null)
        setSelected((current) => current ?? data.days?.at(-1) ?? null)
        setSummary(data.summary ?? null)
      })
      .catch((err) => { console.error('Failed to load activity', err); setDays([]); setErrored(true) })
  }, [rangeDays, eventRange, eventTypes, eventCursor, nonce])

  useEffect(() => {
    const now = new Date()
    const months = Array.from({ length: 3 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - index, 1)
      return jalaliMonth(date)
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
        for (const day of month.days) existing.days[day.date] = Boolean(habit.days[String(day.day)])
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

  function eventTime(value: string): string {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' })
  }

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

    {days && !errored && <section className="activity-timeline" aria-labelledby="activity-timeline-title">
      <div className="activity-timeline-head">
        <div><span className="section-label">ACTIVITY FEED</span><h2 id="activity-timeline-title">رویدادهای اخیر</h2></div>
        <div className="activity-timeline-ranges" role="tablist" aria-label="بازه فعالیت">
          {EVENT_RANGES.map(([value, label]) => <button key={value} role="tab" aria-selected={eventRange === value} className={eventRange === value ? 'active' : ''} onClick={() => chooseEventRange(value)}>{label}</button>)}
        </div>
      </div>
      <div className="activity-event-filters" role="group" aria-label="فیلتر نوع فعالیت">
        {EVENT_TYPES.map(([value, label]) => <button key={value} className={eventTypes.includes(value) ? 'active' : ''} aria-pressed={eventTypes.includes(value)} onClick={() => toggleEventType(value)}>{label}</button>)}
      </div>
      {events.length === 0 ? <div className="empty-state compact"><CheckCircle2 size={22} /><b>رویدادی در این بازه نیست</b><p>وقتی فعالیت واقعی ثبت شود، اینجا به ترتیب زمان نمایش داده می‌شود.</p></div> : <ol className="activity-event-list">
        {events.map((event) => { const Icon = EVENT_ICONS[event.type]; return <li key={event.id} className={`activity-event activity-event-${event.type}`}>
          <span className="activity-event-icon" aria-hidden="true"><Icon size={16} /></span>
          <span className="activity-event-copy"><b>{event.title}</b>{event.subtitle && <small>{event.subtitle}</small>}</span>
          <span className="activity-event-meta">{event.durationMinutes != null && <small>{toFa(Math.round(event.durationMinutes))} دقیقه</small>}<time>{eventTime(event.occurredAt)}</time></span>
        </li> })}
      </ol>}
      {nextCursor && <button className="btn ghost activity-load-more" onClick={() => setEventCursor(nextCursor)}>نمایش رویدادهای بیشتر</button>}
    </section>}

    {!days && <div className="skeleton-view"><div className="skel skel-card tall" /></div>}

    {days && (days.length === 0 ? (errored ? <div className="error-state">
      <Illustration kind="growth" size={130} />
      <p>بارگذاری فعالیت با خطا مواجه شد. اتصال اینترنت رو بررسی کن.</p>
      <button className="btn ghost" onClick={retry}>تلاش دوباره</button>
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
                aria-selected={selected?.date === row?.date}
                data-tip={tip}
                onClick={() => row && setSelected(row)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && row) {
                    e.preventDefault()
                    setSelected(row)
                  }
                }}
                className={`heat-cell l${lvl}${row?.perfect && metric === 'total' ? ' perfect' : ''}${selected?.date === row?.date ? ' selected' : ''}`}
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

      {selected && <section className="activity-detail-card" aria-live="polite">
        <div className="activity-detail-head"><div><span className="section-label">DAY DETAIL</span><h2>{selected.date}</h2></div><span className={`activity-status ${selected.perfect ? 'perfect' : selected.submitted ? 'submitted' : ''}`}>{selected.perfect ? 'روز کامل' : selected.submitted ? 'تحویل‌شده' : 'در جریان'}</span></div>
        <div className="activity-detail-grid">
          <div><small>امتیاز فعالیت</small><b>{rowMetric(selected)}</b></div>
          <div><small>عادت‌ها</small><b>{selected.completed}/{selected.total_habits}</b></div>
          <div><small>چک‌لیست</small><b>{selected.checklist_done}/{selected.checklist_total}</b></div>
          <div><small>فوکوس</small><b>{selected.focus_minutes} دقیقه</b></div>
          <div><small>XP رشد</small><b>{selected.xp.toLocaleString('fa-IR')}</b></div>
          <div><small>رویداد خارجی</small><b>{selected.external_events}</b></div>
        </div>
      </section>}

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
