import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { getActivity, getMonth, type ActivityEvent, type ActivityRow, type ActivitySummary, type MonthResponse } from '../api'
import Illustration from '../components/Illustration'
import { ActivityEventRow } from '../components/activity/ActivityEventRow'
import { EVENT_LABELS, EVENT_STATUS_FA, eventTime } from '../lib/activityEvents'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { StatBlock } from '../components/ui/StatBlock'
import { Skeleton } from '../components/ui/Skeleton'
import { SectionHeader } from '../components/ui/SectionHeader'
import { parseDay, percentOf, toFaDecimal, toFaDigits, isoDay } from '../lib/format'
import { formatNumber } from '../lib/format'
import { DateField } from '../components/ui/DateField'

const shiftDay = (date: Date, days: number): string => {
  const moved = new Date(date)
  moved.setDate(moved.getDate() + days)
  return isoDay(moved)
}

const RANGES = [
  [365, 'یک سال'], [180, '6 ماه'], [90, '3 ماه'], [30, '30 روز'],
] as const
const WEEKDAYS_FA = ['دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه', 'یکشنبه']
const FA_MONTHS = ['ژانویه', 'فوریه', 'مارس', 'آپریل', 'می', 'ژوئن', 'جولای', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر']
type Metric = 'total' | 'habits' | 'focus'
type EventType = ActivityEvent['type']
const EVENT_RANGES = [['today', 'امروز'], ['yesterday', 'دیروز'], ['week', 'این هفته'], ['month', 'این ماه'], ['custom', 'سفارشی']] as const
const EVENT_TYPES: [EventType, string][] = [
  ['focus', 'فوکوس'], ['habit', 'عادت'], ['checklist', 'چک‌لیست'], ['calorie', 'کالری'],
  ['achievement', 'دستاورد'], ['challenge', 'چالش'], ['group', 'گروه'],
]
const toFa = toFaDigits
const jalaliMonth = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' }).formatToParts(date)
  return { year: Number(parts.find((part) => part.type === 'year')?.value), month: Number(parts.find((part) => part.type === 'month')?.value) }
}

export default function ActivityPage({ onStartFocus }: { onStartFocus?: () => void } = {}) {
  const [rangeDays, setRangeDays] = useState<number>(365)
  const [eventRange, setEventRange] = useState<string>('month')
  const [eventTypes, setEventTypes] = useState<EventType[]>([])
  const [eventCursor, setEventCursor] = useState('')
  // A custom window, defaulting to the last 30 days. The API has always
  // accepted from/to (directive 13 asks for a custom range); the control was
  // simply never wired up, and "all" was offered in its place.
  const [customFrom, setCustomFrom] = useState(() => shiftDay(new Date(), -29))
  const [customTo, setCustomTo] = useState(() => isoDay(new Date()))
  const [metric, setMetric] = useState<Metric>('total')
  const [days, setDays] = useState<ActivityRow[] | null>(null)
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [summary, setSummary] = useState<ActivitySummary | null>(null)
  const [errored, setErrored] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [activityMonths, setActivityMonths] = useState<MonthResponse[]>([])
  const [selected, setSelected] = useState<ActivityRow | null>(null)
  const [openEvent, setOpenEvent] = useState<ActivityEvent | null>(null)
  // Refreshed on an interval so relative timestamps stay honest without
  // calling an impure clock during render.
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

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
    getActivity(rangeDays, {
      range: eventRange,
      types: eventTypes,
      cursor: eventCursor || undefined,
      // Only a custom window carries explicit bounds; the named ranges are
      // resolved server-side so every client sees the same window.
      ...(eventRange === 'custom' ? { from: customFrom, to: customTo } : {}),
    })
      .then((data) => {
        setDays(data.days ?? [])
        setEvents((current) => eventCursor ? [...current, ...(data.events ?? [])] : data.events ?? [])
        setNextCursor(data.next_cursor ?? null)
        setSelected((current) => current ?? data.days?.at(-1) ?? null)
        setSummary(data.summary ?? null)
      })
      .catch((err) => { console.error('Failed to load activity', err); setDays([]); setErrored(true) })
  }, [rangeDays, eventRange, eventTypes, eventCursor, nonce, customFrom, customTo])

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
    if (metric === 'habits') return percentOf(row.completed, row.total_habits)
    if (metric === 'focus') return percentOf(row.focus_minutes, 60)
    return row.score
  }

  const weeks = useMemo(() => {
    if (!days?.length) return []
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

  function dayLabel(dateKey: string): string {
    const today = new Date()
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
    if (dateKey === localKey(today)) return 'امروز'
    if (dateKey === localKey(yesterday)) return 'دیروز'
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
      .format(parseDay(dateKey))
  }

  function localKey(date: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  }

  /** Jalali short date — keeps every visible date in one calendar (Section 18). */
  function faShortDate(value: string): string {
    const date = parseDay(value.slice(0, 10))
    if (Number.isNaN(date.getTime())) return value
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long', day: 'numeric' }).format(date)
  }

  /** Feed grouped by day, newest first (Section 9.2). */
  const groupedEvents = useMemo(() => {
    const groups: { day: string; items: ActivityEvent[] }[] = []
    for (const event of events) {
      const day = (event.occurredAt || '').slice(0, 10)
      const last = groups.at(-1)
      if (last && last.day === day) last.items.push(event)
      else groups.push({ day, items: [event] })
    }
    return groups
  }, [events])

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">GROWTH ACTIVITY</span><h1>فعالیت <em>من</em></h1></div>
      <div className="range-tabs">
        <SegmentedControl label="بازه" value={rangeDays} onChange={chooseRange}
          options={RANGES.map(([value, label]) => ({ value, label }))} />
        <span className="metric-sep" />
        <SegmentedControl label="شاخص" value={metric} onChange={(key) => setMetric(key as Metric)}
          options={[['total', 'کل'], ['habits', 'عادت'], ['focus', 'فوکوس']].map(([value, label]) => ({ value, label }))} />
      </div>
    </header>

    <div className="activity-layout">
    <div className="activity-main">
    {days && !errored && <section className="activity-timeline" aria-labelledby="activity-timeline-title">
      <div className="activity-timeline-head">
        <div><span className="section-label">ACTIVITY FEED</span><h2 id="activity-timeline-title">رویدادهای اخیر</h2></div>
        <SegmentedControl label="بازه فعالیت" value={eventRange} onChange={chooseEventRange}
          options={EVENT_RANGES.map(([value, label]) => ({ value, label }))} />
      </div>
      <div className="activity-event-filters" role="group" aria-label="فیلتر نوع فعالیت">
        {EVENT_TYPES.map(([value, label]) => <button key={value} className={eventTypes.includes(value) ? 'active' : ''} aria-pressed={eventTypes.includes(value)} onClick={() => toggleEventType(value)}>{label}</button>)}
      </div>
      {eventRange === 'custom' && <div className="activity-custom-range">
        <DateField label="از تاریخ" value={customFrom} max={customTo} onChange={(next) => { setCustomFrom(next); setEventCursor('') }} />
        <DateField label="تا تاریخ" value={customTo} min={customFrom} onChange={(next) => { setCustomTo(next); setEventCursor('') }} />
      </div>}
      {events.length === 0 ? <EmptyState
        variant="compact"
        icon={<CheckCircle2 size={20} />}
        title="رویدادی در این بازه نیست"
        description="وقتی فعالیت واقعی ثبت شود، اینجا به ترتیب زمان نمایش داده می‌شود."
        action={<Button variant="primary" onClick={() => onStartFocus?.()}>شروع یک جلسه Focus</Button>}
      /> : <div className="activity-feed">
        {groupedEvents.map((group) => <section key={group.day} className="activity-day">
          <h3 className="activity-day-head">{dayLabel(group.day)}</h3>
          <ul className="activity-event-list">
            {group.items.map((event) => <li key={event.id}>
              <ActivityEventRow event={event} nowMs={nowMs} onClick={() => setOpenEvent(event)} />
            </li> )}
          </ul>
        </section>)}
      </div>}
      {nextCursor && <Button variant="ghost" className="activity-load-more" onClick={() => setEventCursor(nextCursor)}>نمایش رویدادهای بیشتر</Button>}
    </section>}

    {!days && <Skeleton height="220px" />}

    {openEvent && <Modal open onClose={() => setOpenEvent(null)} title={openEvent.title}>
      <dl className="event-detail">
        <div><dt>نوع</dt><dd>{EVENT_LABELS[openEvent.type]}</dd></div>
        {openEvent.subtitle && <div><dt>جزئیات</dt><dd>{openEvent.subtitle}</dd></div>}
        {openEvent.durationMinutes != null && <div><dt>مدت</dt><dd>{toFa(Math.round(openEvent.durationMinutes))} دقیقه</dd></div>}
        <div><dt>وضعیت</dt><dd>{openEvent.status ? (EVENT_STATUS_FA[openEvent.status] ?? openEvent.status) : 'ثبت‌شده'}</dd></div>
        <div><dt>زمان</dt><dd>{eventTime(openEvent.occurredAt)}</dd></div>
      </dl>
      {openEvent.type === 'focus' && onStartFocus && <Button variant="primary" onClick={() => {
        window.history.replaceState(null, '', `${window.location.pathname}?session=${encodeURIComponent(openEvent.refId)}`)
        setOpenEvent(null)
        onStartFocus()
      }}>نمایش گزارش تمرکز</Button>}
    </Modal>}

    {days && (days.length === 0 ? (errored ? <ErrorState
      message="بارگذاری فعالیت با خطا مواجه شد. اتصال اینترنت رو بررسی کن."
      icon={<Illustration kind="growth" size={130} />}
      action={<Button variant="ghost" onClick={retry}>تلاش دوباره</Button>}
    /> : <EmptyState
      variant="hero"
      icon={<Illustration kind="growth" size={150} />}
      description="هنوز فعالیتی ثبت نشده. اولین عادتت رو انجام بده تا نقشه اینجا زنده بشه."
    />) : <>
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
                  ? `${faShortDate(row.date)} · فوکوس: ${toFa(String(row.focus_minutes))} دقیقه · +${toFa(String(row.xp))} امتیاز رشد`
                  : metric === 'habits'
                    ? `${faShortDate(row.date)} · ${toFa(String(row.completed))} / ${toFa(String(row.total_habits))} عادت انجام‌شده · +${toFa(String(row.xp))} امتیاز رشد`
                    : `${faShortDate(row.date)} · امتیاز ${toFa(String(row.score))} · ${toFa(String(row.completed))} عادت · +${toFa(String(row.xp))} امتیاز رشد${row.perfect ? ' · عالی' : ''}`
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
        <div className="activity-detail-head"><div><span className="section-label">DAY DETAIL</span><h2>{dayLabel(selected.date)}</h2></div><span className={`activity-status ${selected.perfect ? 'perfect' : selected.submitted ? 'submitted' : ''}`}>{selected.perfect ? 'روز کامل' : selected.submitted ? 'تحویل‌شده' : 'در جریان'}</span></div>
        <div className="activity-detail-grid">
          <div><small>امتیاز فعالیت</small><b>{formatNumber(rowMetric(selected))}</b></div>
          <div><small>عادت‌ها</small><b><bdi dir="ltr">{toFa(String(selected.completed))} / {toFa(String(selected.total_habits))}</bdi></b></div>
          <div><small>چک‌لیست</small><b><bdi dir="ltr">{toFa(String(selected.checklist_done))} / {toFa(String(selected.checklist_total))}</bdi></b></div>
          <div><small>فوکوس</small><b>{toFa(String(selected.focus_minutes))} دقیقه</b></div>
          <div><small>XP رشد</small><b>{formatNumber(selected.xp)}</b></div>
          <div><small>رویداد خارجی</small><b>{toFa(String(selected.external_events))}</b></div>
        </div>
      </section>}

      {habitActivity.length ? <section className="habit-activity-card">
        <SectionHeader kicker="90 DAY HABIT MAP" title="فعالیت هر عادت" action={<small>90 روز اخیر</small>} />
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

    </>)}
    </div>
    <aside className="activity-side">
      {days && summary && <section className="stat-strip activity-stats">
        <StatBlock label="استریک فعالیت" value={<>{toFa(summary.current_streak)} روز</>} />
        <StatBlock label="روزهای فعال" value={toFa(summary.active_days)} />
        <StatBlock label="مجموع امتیاز رشد" value={toFa(summary.total_xp)} />
        <StatBlock label="فوکوس کل" value={`${toFaDecimal(summary.total_focus_minutes / 60)} ساعت`} />
        <StatBlock label="روزهای عالی" value={toFa(summary.perfect_days)} />
        {summary.best_day && <StatBlock label="بهترین روز" value={faShortDate(summary.best_day.date)} />}
        {summary.best_weekday != null && <StatBlock label="پرکاربردترین روز هفته" value={WEEKDAYS_FA[summary.best_weekday]} />}
      </section>}
    </aside>
    </div>
  </div>
}
