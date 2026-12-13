import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Check, Flame, Grid3X3, LayoutGrid, RefreshCw, Trophy } from 'lucide-react'
import { getActivity, getCalendarHistory, isQueuedOffline, toggleHabit, type ActivityEvent, type CalendarHistoryResponse, type CalendarHistoryRow } from '../api'
import { QUEUE_SYNCED_EVENT } from '../lib/offlineQueue'
import { Select } from '../components/ui/Select'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { ProgressBar } from '../components/ui/ProgressBar'
import { EmptyState } from '../components/ui/EmptyState'
import { StatValue } from '../components/ui/StatValue'
import { ActivityEventRow } from '../components/activity/ActivityEventRow'
import { isoDay, parseDay, percentOf, toFaDigits } from '../lib/format'
import './CalendarPage.css'

const weekdays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const faCalendar = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' })
const faMonth = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long' })
const faWeekday = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long' })
const faDayOnly = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric' })
const toFa = toFaDigits
type View = 'month' | 'week' | 'year'
type Range = 'month' | 'quarter' | 'year'

function dateValue(value: string) { return parseDay(value) }
function key(value: Date) { return isoDay(value) }
function shiftDate(base: Date, days: number) { return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 12, 0, 0) }
function addDays(value: string, amount: number) { return key(shiftDate(dateValue(value), amount)) }
function parts(value: string) {
  return new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' }).formatToParts(dateValue(value))
    .reduce<Record<string, string>>((result, item) => { if (item.type === 'year' || item.type === 'month') result[item.type] = item.value; return result }, {})
}
function monthKey(value: string) { const part = parts(value); return `${part.year}-${part.month}` }
function monthOrdinalOf(value: Date) {
  const parsed = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' }).formatToParts(value)
    .reduce<Record<string, string>>((result, item) => { if (item.type === 'year' || item.type === 'month') result[item.type] = item.value; return result }, {})
  return Number(parsed.year) * 12 + Number(parsed.month) - 1
}
/** Jalali month boundaries as Gregorian days — pure Intl math, no second date library (Section 9.13). */
function monthBounds(year: number, month: number, anchorIso: string): { start: Date; end: Date } {
  const target = year * 12 + month - 1
  const anchor = dateValue(anchorIso)
  const distance = Math.abs(target - monthOrdinalOf(anchor))
  let span = distance * 31 + 45
  const at = (offset: number) => shiftDate(anchor, offset)
  // First day of the target month: minimal offset with ordinal >= target.
  let lo = -span
  let hi = span
  while (monthOrdinalOf(at(hi)) < target) { span *= 2; hi = span }
  while (monthOrdinalOf(at(lo)) >= target) { span *= 2; lo = -span }
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (monthOrdinalOf(at(mid)) >= target) hi = mid
    else lo = mid
  }
  const start = at(hi)
  // Last day: one before the first day of the next month.
  let lo2 = hi
  let hi2 = hi + 35
  while (monthOrdinalOf(at(hi2)) < target + 1) hi2 += 30
  while (lo2 + 1 < hi2) {
    const mid = Math.floor((lo2 + hi2) / 2)
    if (monthOrdinalOf(at(mid)) >= target + 1) hi2 = mid
    else lo2 = mid
  }
  return { start, end: shiftDate(at(hi2), -1) }
}
function shiftMonthKey(monthKeyValue: string, amount: number): string {
  const [year, month] = monthKeyValue.split('-').map(Number)
  const total = year * 12 + (month - 1) + amount
  return `${Math.floor(total / 12)}-${(total % 12) + 1}`
}
function completion(row: CalendarHistoryRow | undefined) {
  return row ? percentOf(row.completed, row.total_habits) : 0
}
function level(value: number, future: boolean) {
  if (future) return 'future'
  if (value === 100) return 'complete'
  if (value >= 75) return 'high'
  if (value >= 50) return 'medium'
  if (value >= 25) return 'low'
  if (value > 0) return 'trace'
  return 'empty'
}
function rowLabel(row: CalendarHistoryRow, today: string) {
  if (row.date === today) return 'امروز'
  if (row.date === addDays(today, -1)) return 'دیروز'
  if (row.date === addDays(today, 1)) return 'فردا'
  return faCalendar.format(dateValue(row.date))
}
const EMPTY_ROW = (date: string): CalendarHistoryRow => ({ date, completed: 0, total_habits: 0, habits: [] })

export default function CalendarPage() {
  const [history, setHistory] = useState<CalendarHistoryResponse | null>(null)
  const [view, setView] = useState<View>('month')
  const [range, setRange] = useState<Range>('month')
  const [habitId, setHabitId] = useState('all')
  const [selectedDate, setSelectedDate] = useState('')
  const [monthIndex, setMonthIndex] = useState(0)
  // The window starts small and widens as the user walks back in time, so
  // navigation is never clamped by the rows that happen to exist (Section 9.13).
  const [windowDays, setWindowDays] = useState(400)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  // Day detail extras: per-day event feed + a ticking clock for relative times.
  const [dayEvents, setDayEvents] = useState<{ date: string; events: ActivityEvent[] } | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  // Desired month after a (re)load — keeps the user in place across refetches.
  const anchorMonthRef = useRef<string | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const applyHistory = useCallback((next: CalendarHistoryResponse) => {
    setHistory(next)
    const keys = Array.from(new Set(next.days.map((row) => monthKey(row.date))))
    const wanted = anchorMonthRef.current
    anchorMonthRef.current = null
    const index = wanted ? keys.indexOf(wanted) : -1
    setMonthIndex(index >= 0 ? index : Math.max(0, keys.length - 1))
    setSelectedDate((current) => current && next.days.some((row) => row.date === current) ? current : next.today)
  }, [])

  // useCallback so the undo listener below can depend on it without
  // re-subscribing on every render — identity changes only with the window.
  const loadHistory = useCallback(async (days: number = windowDays) => {
    try {
      const next = await getCalendarHistory(days)
      applyHistory(next)
      if (days !== windowDays) setWindowDays(days)
    } catch (reason) {
      console.error('Failed to load calendar history', reason)
      setError('بارگذاری تاریخچه تقویم انجام نشد.')
    }
  }, [windowDays, applyHistory])

  // Loading is an effect on mount only; the effect does not set state directly.
  useEffect(() => {
    let active = true
    getCalendarHistory(windowDays)
      .then((next) => { if (active) applyHistory(next) })
      .catch(() => { if (active) setError('بارگذاری تاریخچه تقویم انجام نشد.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [windowDays, applyHistory])

  // The undo shortcut (Ctrl/Cmd+Shift+Z in App) reversed a toggle
  // server-side — history rows must be re-read instead of showing the
  // pre-undo tick. A drained offline queue changes server state the same way.
  useEffect(() => {
    const onUndone = () => { void loadHistory() }
    window.addEventListener('zentra:undone', onUndone)
    window.addEventListener(QUEUE_SYNCED_EVENT, onUndone)
    return () => {
      window.removeEventListener('zentra:undone', onUndone)
      window.removeEventListener(QUEUE_SYNCED_EVENT, onUndone)
    }
  }, [loadHistory])

  const rows = useMemo(() => history?.days ?? [], [history?.days])
  const today = history?.today ?? ''
  const rowByDate = useMemo(() => new Map(rows.map((row) => [row.date, row])), [rows])
  const monthKeys = useMemo(() => Array.from(new Set(rows.map((row) => monthKey(row.date)))), [rows])
  const activeMonthKey = monthKeys[monthIndex] ?? monthKeys[monthKeys.length - 1] ?? ''
  const visibleRows = useMemo(() => {
    if (range === 'year') return rows
    const count = range === 'quarter' ? 3 : 1
    const start = Math.max(0, monthIndex - count + 1)
    const keys = new Set(monthKeys.slice(start, monthIndex + 1))
    return rows.filter((row) => keys.has(monthKey(row.date)))
  }, [monthIndex, monthKeys, range, rows])
  const filtered = useCallback((row: CalendarHistoryRow | undefined) => {
    const source = row ?? EMPTY_ROW('')
    return habitId === 'all' ? source : {
      ...source,
      habits: source.habits.filter((habit) => habit.id === habitId),
      completed: source.habits.filter((habit) => habit.id === habitId && habit.completed).length,
      total_habits: source.habits.some((habit) => habit.id === habitId) ? 1 : 0,
    }
  }, [habitId])
  const selected = selectedDate ? filtered(rowByDate.get(selectedDate) ?? EMPTY_ROW(selectedDate)) : undefined
  const selectedRate = completion(selected)
  const selectedMetric = habitId !== 'all' ? history?.metrics[habitId] : undefined
  const monthRate = visibleRows.length ? Math.round(visibleRows.reduce((sum, row) => sum + completion(filtered(row)), 0) / visibleRows.length) : 0
  const perfectDays = visibleRows.filter((row) => completion(filtered(row)) === 100 && filtered(row).total_habits > 0).length
  const recordedRows = visibleRows.filter((row) => row.total_habits > 0 && (row.completed > 0 || row.habits.some((habit) => habit.completed))).length
  const weekdayStats = useMemo(() => {
    const stats = weekdays.map((name, index) => {
      const matching = visibleRows.filter((row) => ((dateValue(row.date).getDay() + 1) % 7) === index && filtered(row).total_habits > 0)
      return { name, average: matching.length ? Math.round(matching.reduce((sum, row) => sum + completion(filtered(row)), 0) / matching.length) : 0, count: matching.length }
    })
    return stats.filter((item) => item.count >= 2)
  }, [visibleRows, filtered])
  const bestWeekday = weekdayStats.length ? weekdayStats.reduce((best, item) => item.average > best.average ? item : best) : undefined
  const weakestWeekday = weekdayStats.length ? weekdayStats.reduce((best, item) => item.average < best.average ? item : best) : undefined

  // Full Jalali month grid — every day of the month is rendered, whether or not
  // a record exists, so no month is ever partially visible (Section 9.13).
  const bounds = useMemo(() => {
    const anchor = today || '2000-01-01'
    const [year, month] = activeMonthKey
      ? activeMonthKey.split('-').map(Number)
      : [Number(parts(anchor).year), Number(parts(anchor).month)]
    return monthBounds(year, month, anchor)
  }, [activeMonthKey, today])
  const monthCells = useMemo(() => {
    const cells: (CalendarHistoryRow | null)[] = []
    const prefix = (bounds.start.getDay() + 1) % 7
    for (let index = 0; index < prefix; index++) cells.push(null)
    for (let cursor = new Date(bounds.start); cursor <= bounds.end; cursor = shiftDate(cursor, 1)) {
      const iso = key(cursor)
      cells.push(rowByDate.get(iso) ?? EMPTY_ROW(iso))
    }
    return cells
  }, [bounds, rowByDate])

  function moveMonth(amount: number) {
    const next = monthIndex + amount
    // Walking past the oldest loaded month widens the window instead of stopping.
    if (amount < 0 && next < 0) {
      if (!activeMonthKey) return
      const widened = Math.min(3650, windowDays * 3)
      if (widened === windowDays) return
      anchorMonthRef.current = shiftMonthKey(activeMonthKey, -1)
      setWindowDays(widened)
      return
    }
    setMonthIndex(Math.min(Math.max(next, 0), Math.max(monthKeys.length - 1, 0)))
  }
  function jumpToday() { const index = monthKeys.indexOf(monthKey(today)); if (index >= 0) setMonthIndex(index); setSelectedDate(today) }
  function jumpYesterday() {
    const yesterday = addDays(today, -1)
    setSelectedDate(yesterday)
    const index = monthKeys.indexOf(monthKey(yesterday))
    if (index >= 0) setMonthIndex(index)
  }

  // Day detail event feed — a one-day slice of Activity, reusing its row (Section 9.13).
  // The payload carries its date so a stale response is shown as loading instead.
  useEffect(() => {
    if (!selectedDate) return
    let active = true
    getActivity(7, { from: selectedDate, to: selectedDate })
      .then((response) => { if (active) setDayEvents({ date: selectedDate, events: response.events }) })
      .catch(() => { if (active) setDayEvents({ date: selectedDate, events: [] }) })
    return () => { active = false }
  }, [selectedDate])

  /** A toggle kept for the offline queue has no server answer yet — show it
   *  here so today's row does not look like the click did nothing. */
  function applyLocalToggle(habitId: string, done: boolean) {
    setHistory((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        days: prev.days.map((row) => row.date !== today ? row : ({
          ...row,
          completed: Math.max(0, row.completed + (done ? 1 : -1)),
          habits: row.habits.map((h) => h.id === habitId ? { ...h, completed: done } : h),
        })),
      }
    })
  }

  async function completeToday(habit: CalendarHistoryRow['habits'][number]) {
    if (selectedDate !== today || busy) return
    setBusy(habit.id)
    setError('')
    try { await toggleHabit(habit.id, today, !habit.completed); await loadHistory(windowDays) }
    catch (reason) {
      if (isQueuedOffline(reason)) { applyLocalToggle(habit.id, !habit.completed); return }
      console.error('Failed to toggle calendar habit', reason)
      setError('ثبت تغییر عادت انجام نشد.')
    }
    finally { setBusy(null) }
  }

  if (loading) return <div className="calendar-new page-view"><PageSkeleton title cards={4} /></div>

  const detailRow = selected ? rowByDate.get(selectedDate) ?? selected : undefined
  const focusMinutes = Number(detailRow?.focus_minutes ?? 0)
  const checklistInfo = detailRow?.checklist ?? null
  const checklistRate = checklistInfo && checklistInfo.total > 0 ? Math.round(checklistInfo.done / checklistInfo.total * 100) : null
  const caloriesInfo = detailRow?.calories ?? null

  return <div className="calendar-new page-view">
    <header className="calendar-hero">
      <div><span className="section-label">HABIT RHYTHM</span><h1>ریتم <em>عادت‌هایت</em></h1><p>تاریخچه واقعی تو؛ جایی برای دیدن استمرار، افت‌ها و روزهای کامل.</p></div>
      <button className="calendar-today btn primary" onClick={jumpToday}><CalendarDays size={16} /> امروز</button>
      <button className="calendar-today btn ghost" onClick={jumpYesterday}>دیروز</button>
    </header>
    {error && <div className="calendar-error" role="alert">{error}<button onClick={() => { setError(''); void loadHistory() }}><RefreshCw size={14} /> تلاش دوباره</button></div>}
    <div className="calendar-controls">
      <div className="calendar-period"><button aria-label="ماه قبل" onClick={() => moveMonth(-1)}><ChevronRight size={18} /></button><strong>{activeMonthKey ? faMonth.format(bounds.start) : 'تاریخچه'}</strong><button aria-label="ماه بعد" onClick={() => moveMonth(1)}><ChevronLeft size={18} /></button></div>
      <div className="habit-select"><Select
        aria-label="تاریخچه"
        value={habitId}
        onChange={setHabitId}
        options={[{ value: 'all', label: 'همه عادت‌ها' }, ...(history?.habits ?? []).map((habit) => ({ value: habit.id, label: <>{habit.icon} {habit.name}</> }))]}
      /></div>
      <SegmentedControl label="بازه" value={range} onChange={setRange} options={[{ value: 'month', label: 'ماه' }, { value: 'quarter', label: '3 ماه' }, { value: 'year', label: 'سال' }]} />
    </div>
    <div className="calendar-layout">
      <main className="calendar-stage">
        <div className="calendar-toolbar"><div><span className="stage-kicker">{range === 'year' ? 'نمای سالانه' : range === 'quarter' ? 'سه ماه گذشته' : 'ماه انتخاب‌شده'}</span><strong>{toFa(recordedRows)} روز با فعالیت ثبت‌شده</strong></div><SegmentedControl className="calendar-views" label="نمای تقویم" value={view} onChange={setView} options={([['month', 'ماه', LayoutGrid], ['week', 'هفته', CalendarDays], ['year', 'سال', Grid3X3]] as const).map(([value, label, Icon]) => ({ value, label: <><Icon size={14} />{label}</> }))} /></div>
        {view === 'month' && <section className="calendar-heatmap"><div className="calendar-weekdays">{weekdays.map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-grid-new">{monthCells.map((item, index) => item ? <button key={item.date} title={cellTitle(item)} onClick={() => setSelectedDate(item.date)} className={`calendar-day ${level(completion(filtered(item)), item.date > today)} ${selectedDate === item.date ? 'selected' : ''} ${item.date === today ? 'today' : ''}`}><span>{toFa(faDayOnly.format(dateValue(item.date)))}</span><i className="calendar-dots">{item.habits.slice(0, 3).map((habit: CalendarHistoryRow['habits'][number]) => <em key={habit.id} className={habit.completed ? 'on' : ''} title={`${habit.name}: ${habit.completed ? 'انجام شد' : 'انجام نشده'}`} />)}</i>{(item.focus_minutes || item.checklist || item.calories) && <i className="calendar-day-meta">{item.focus_minutes ? <em className="meta-focus" title={`${toFa(item.focus_minutes)} دقیقه تمرکز`}><Flame size={14} /></em> : null}{item.checklist && item.checklist.total > 0 ? <em className="meta-check" title={`چک‌لیست: ${toFa(item.checklist.done)} از ${toFa(item.checklist.total)}`}>{toFa(Math.round(item.checklist.done / item.checklist.total * 100))}%</em> : null}{item.calories ? <em className={`meta-cal ${(item.calories.target ?? 0) > 0 && item.calories.eaten > (item.calories.target ?? 0) ? 'over' : 'ok'}`} title={`کالری: ${toFa(item.calories.eaten)}${item.calories.target ? ` از ${toFa(item.calories.target)}` : ''}`} /> : null}</i>}</button> : <span className="calendar-day-spacer" key={`blank-${index}`} />)}</div><div className="calendar-legend"><span><i className="empty" />0%</span><span><i className="trace" />1–49%</span><span><i className="medium" />50–74%</span><span><i className="complete" />100%</span></div></section>}
        {view === 'week' && <section className="calendar-week-view">{Array.from({ length: 7 }, (_, index) => addDays(selectedDate || today, index - 3)).map((date) => { const row = rowByDate.get(date); return <button key={date} onClick={() => setSelectedDate(date)} className={`week-focus ${level(completion(filtered(row)), date > today)} ${date === selectedDate ? 'selected' : ''}`}><span>{faWeekday.format(dateValue(date))}</span><strong>{toFa(faDayOnly.format(dateValue(date)))}</strong><i /><small>{date === today ? 'امروز' : `${toFa(completion(filtered(row)))}% تکمیل`}</small></button> })}</section>}
        {view === 'year' && <section className="calendar-year-view"><div className="year-intro"><span>هر خانه یک روز واقعی است</span><strong>{toFa(new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' }).format(dateValue(today)))}</strong></div><div className="year-heatmap">{rows.map((row) => <button key={row.date} title={`${faCalendar.format(dateValue(row.date))} · ${toFa(completion(filtered(row)))}%`} onClick={() => setSelectedDate(row.date)} className={`year-cell ${level(completion(filtered(row)), row.date > today)} ${selectedDate === row.date ? 'selected' : ''}`} />)}</div></section>}
        <section className="calendar-insights"><article><span>این بازه</span><strong>{toFa(monthRate)}%</strong><small>میانگین تکمیل عادت‌ها</small></article>{selectedMetric && <article><span>استمرار عادت</span><strong><Flame size={16} /> {toFa(selectedMetric.current)}</strong><small>streak فعلی · بهترین {toFa(selectedMetric.best)} روز</small></article>}<article><span>روزهای کامل</span><strong>{toFa(perfectDays)}</strong><small>روز با تکمیل 100%</small></article>{bestWeekday && <article><span>بهترین روز هفته</span><strong>{bestWeekday.name}</strong><small>{toFa(bestWeekday.average)}% میانگین</small></article>}{weakestWeekday && <article><span>نیازمند توجه</span><strong>{weakestWeekday.name}</strong><small>{toFa(weakestWeekday.average)}% میانگین</small></article>}</section>
      </main>
      <aside className="calendar-detail"><div className="detail-kicker">{selectedDate === today ? 'امروز' : selectedDate ? 'روز انتخاب‌شده' : 'یک روز را انتخاب کن'}</div><h2>{selected ? rowLabel(selected, today) : 'انتخاب روز'}</h2>{selected && <><div className="detail-progress"><ProgressBar value={selectedRate} label="پیشرفت روز" showValue /><small>{toFa(selected.completed)} از {toFa(selected.total_habits)} عادت</small></div><div className="detail-stats"><div><span>تمرکز</span><b>{toFa(focusMinutes)} دقیقه</b></div><div><span>چک‌لیست</span><b><StatValue value={checklistRate != null ? `${toFa(checklistRate)}%` : null} /></b></div><div><span>کالری</span><b><StatValue value={caloriesInfo ? `${toFa(caloriesInfo.eaten)}${caloriesInfo.target ? ` / ${toFa(caloriesInfo.target)}` : ''}` : null} /></b></div></div><div className="detail-section"><span className="section-label">عادت‌های این روز</span>{selected.habits.length ? <div className="detail-habit-list">{selected.habits.map((habit) => <button key={habit.id} disabled={selectedDate !== today || busy === habit.id} onClick={() => void completeToday(habit)} className={habit.completed ? 'complete' : ''}><span>{habit.completed ? <Check size={16} /> : <i />}</span><b>{habit.name}</b>{selectedDate === today && <small>{habit.completed ? 'انجام شد' : 'ثبت کن'}</small>}</button>)}</div> : <EmptyState variant="inline" title="برای این روز عادتی در تاریخچه ثبت نشده است." />}</div><div className="detail-section"><span className="section-label">رویدادهای این روز</span>{dayEvents?.date !== selectedDate ? <p className="detail-empty">در حال بارگذاری رویدادها…</p> : dayEvents.events.length ? <ul className="activity-event-list">{dayEvents.events.map((event) => <li key={event.id}><ActivityEventRow event={event} nowMs={nowMs} /></li>)}</ul> : <EmptyState variant="inline" title="رویدادی برای این روز ثبت نشده است." />}</div></>}{selectedMetric && <div className="detail-summary"><span><Trophy size={14} /> تاریخچه عادت</span><strong>{toFa(selectedMetric.current)} روز</strong><small>streak فعلی · بهترین رکورد {toFa(selectedMetric.best)} روز</small></div>}</aside>
    </div>
  </div>

  function cellTitle(row: CalendarHistoryRow): string {
    const base = `${faWeekday.format(dateValue(row.date))}، ${faCalendar.format(dateValue(row.date))} · ${toFa(completion(filtered(row)))}%`
    const extras: string[] = []
    if (row.focus_minutes) extras.push(`${toFa(row.focus_minutes)} دقیقه تمرکز`)
    if (row.checklist && row.checklist.total > 0) extras.push(`چک‌لیست ${toFa(Math.round(row.checklist.done / row.checklist.total * 100))}%`)
    if (row.calories) extras.push(`کالری ${toFa(row.calories.eaten)}`)
    return extras.length ? `${base} · ${extras.join(' · ')}` : base
  }
}
