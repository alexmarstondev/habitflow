import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Check, Flame, Grid3X3, LayoutGrid, RefreshCw, Trophy } from 'lucide-react'
import { getCalendarHistory, toggleHabit, type CalendarHistoryResponse, type CalendarHistoryRow } from '../api'
import { Select } from '../components/ui/Select'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import './CalendarPage.css'

const weekdays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const faCalendar = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' })
const faMonth = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long' })
const faWeekday = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long' })
const toFa = (value: string | number) => String(value).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)
type View = 'month' | 'week' | 'year'
type Range = 'month' | 'quarter' | 'year'

function dateValue(value: string) { return new Date(`${value}T12:00:00`) }
function key(value: Date) { return value.toISOString().slice(0, 10) }
function addDays(value: string, amount: number) { const date = dateValue(value); date.setDate(date.getDate() + amount); return key(date) }
function parts(value: string) {
  return new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' }).formatToParts(dateValue(value))
    .reduce<Record<string, string>>((result, item) => { if (item.type === 'year' || item.type === 'month') result[item.type] = item.value; return result }, {})
}
function monthKey(value: string) { const part = parts(value); return `${part.year}-${part.month}` }
function completion(row: CalendarHistoryRow | undefined) {
  return row?.total_habits ? Math.round(row.completed / row.total_habits * 100) : 0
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

export default function CalendarPage() {
  const [history, setHistory] = useState<CalendarHistoryResponse | null>(null)
  const [view, setView] = useState<View>('month')
  const [range, setRange] = useState<Range>('month')
  const [habitId, setHabitId] = useState('all')
  const [selectedDate, setSelectedDate] = useState('')
  const [monthIndex, setMonthIndex] = useState(0)
  // The window grows as the user walks back in time, so navigation is never
  // clamped by the rows that happen to exist (Section 9.13).
  const [windowDays, setWindowDays] = useState(3650)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function loadHistory(days = windowDays) {
    try {
      const next = await getCalendarHistory(days)
      setHistory(next)
      if (days !== windowDays) setWindowDays(days)
      setMonthIndex(Math.max(0, new Set(next.days.map((row) => monthKey(row.date))).size - 1))
      setSelectedDate((current) => current && next.days.some((row) => row.date === current) ? current : next.today)
    } catch (reason) {
      console.error('Failed to load calendar history', reason)
      setError('بارگذاری تاریخچه تقویم انجام نشد.')
    }
  }
  // Loading is an effect on mount only; the effect does not set state directly.
  useEffect(() => {
    let active = true
    getCalendarHistory(windowDays)
      .then((next) => {
        if (!active) return
        setHistory(next)
        setMonthIndex(Math.max(0, new Set(next.days.map((row) => monthKey(row.date))).size - 1))
        setSelectedDate((current) => current && next.days.some((row) => row.date === current) ? current : next.today)
      })
      .catch(() => { if (active) setError('بارگذاری تاریخچه تقویم انجام نشد.') })
    return () => { active = false }
  }, [windowDays])

  const rows = useMemo(() => history?.days ?? [], [history?.days])
  const today = history?.today ?? ''
  const rowByDate = useMemo(() => new Map(rows.map((row) => [row.date, row])), [rows])
  const monthKeys = useMemo(() => Array.from(new Set(rows.map((row) => monthKey(row.date)))), [rows])
  const activeMonthKey = monthKeys[monthIndex] ?? monthKeys[monthKeys.length - 1] ?? ''
  const monthRows = useMemo(() => rows.filter((row) => monthKey(row.date) === activeMonthKey), [rows, activeMonthKey])
  const visibleRows = useMemo(() => {
    if (range === 'year') return rows
    const count = range === 'quarter' ? 3 : 1
    const start = Math.max(0, monthIndex - count + 1)
    const keys = new Set(monthKeys.slice(start, monthIndex + 1))
    return rows.filter((row) => keys.has(monthKey(row.date)))
  }, [monthIndex, monthKeys, range, rows])
  const filtered = useCallback((row: CalendarHistoryRow | undefined) => {
    const source = row ?? { date: '', completed: 0, total_habits: 0, habits: [] }
    return habitId === 'all' ? source : {
      ...source,
      habits: source.habits.filter((habit) => habit.id === habitId),
      completed: source.habits.filter((habit) => habit.id === habitId && habit.completed).length,
      total_habits: source.habits.some((habit) => habit.id === habitId) ? 1 : 0,
    }
  }, [habitId])
  const selected = selectedDate ? filtered(rowByDate.get(selectedDate) ?? { date: selectedDate, completed: 0, total_habits: 0, habits: [] }) : undefined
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

  function moveMonth(amount: number) {
    const next = monthIndex + amount
    // Walking past the oldest loaded month widens the window instead of stopping.
    if (amount < 0 && next < 0) { setWindowDays((days) => days + 3650); return }
    setMonthIndex(Math.min(Math.max(next, 0), Math.max(monthKeys.length - 1, 0)))
  }
  function jumpToday() { const index = monthKeys.indexOf(monthKey(today)); setMonthIndex(index >= 0 ? index : monthIndex); setSelectedDate(today) }
  function jumpYesterday() { setSelectedDate(addDays(today, -1)) }
  function cellsForMonth() {
    if (!monthRows.length) return []
    const first = dateValue(monthRows[0].date)
    const prefix = (first.getDay() + 1) % 7
    return [...Array(prefix).fill(null), ...monthRows]
  }
  async function completeToday(habit: CalendarHistoryRow['habits'][number]) {
    if (selectedDate !== today || busy) return
    setBusy(habit.id)
    setError('')
    try { await toggleHabit(habit.id, today); await loadHistory(windowDays) }
    catch (reason) { console.error('Failed to toggle calendar habit', reason); setError('ثبت تغییر عادت انجام نشد.') }
    finally { setBusy(null) }
  }

  return <div className="calendar-new page-view">
    <header className="calendar-hero">
      <div><span className="section-label">HABIT RHYTHM</span><h1>ریتم <em>عادت‌هایت</em></h1><p>تاریخچه واقعی تو؛ جایی برای دیدن استمرار، افت‌ها و روزهای کامل.</p></div>
      <button className="calendar-today btn primary" onClick={jumpToday}><CalendarDays size={16} /> امروز</button>
      <button className="calendar-today btn ghost" onClick={jumpYesterday}>دیروز</button>
    </header>
    {error && <div className="calendar-error" role="alert">{error}<button onClick={() => { setError(''); void loadHistory() }}><RefreshCw size={14} /> تلاش دوباره</button></div>}
    <div className="calendar-controls">
      <div className="calendar-period"><button aria-label="ماه قبل" onClick={() => moveMonth(-1)}><ChevronRight size={18} /></button><strong>{activeMonthKey ? faMonth.format(dateValue(monthRows[0]?.date ?? today)) : 'تاریخچه'}</strong><button aria-label="ماه بعد" onClick={() => moveMonth(1)}><ChevronLeft size={18} /></button></div>
      <div className="habit-select"><Select
        aria-label="تاریخچه"
        value={habitId}
        onChange={setHabitId}
        options={[{ value: 'all', label: 'همه عادت‌ها' }, ...(history?.habits ?? []).map((habit) => ({ value: habit.id, label: <>{habit.icon} {habit.name}</> }))]}
      /></div>
      <SegmentedControl label="بازه" value={range} onChange={setRange} options={[{ value: 'month', label: 'ماه' }, { value: 'quarter', label: '۳ ماه' }, { value: 'year', label: 'سال' }]} />
    </div>
    <div className="calendar-layout">
      <main className="calendar-stage">
        <div className="calendar-toolbar"><div><span className="stage-kicker">{range === 'year' ? 'نمای سالانه' : range === 'quarter' ? 'سه ماه گذشته' : 'ماه انتخاب‌شده'}</span><strong>{toFa(recordedRows)} روز با فعالیت ثبت‌شده</strong></div><div className="calendar-views" role="tablist">{([['month', 'ماه', LayoutGrid], ['week', 'هفته', CalendarDays], ['year', 'سال', Grid3X3]] as const).map(([value, label, Icon]) => <button key={value} role="tab" aria-selected={view === value} className={view === value ? 'active' : ''} onClick={() => setView(value)}><Icon size={14} />{label}</button>)}</div></div>
        {view === 'month' && <section className="calendar-heatmap"><div className="calendar-weekdays">{weekdays.map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-grid-new">{cellsForMonth().map((item, index) => item ? <button key={item.date} title={`${faWeekday.format(dateValue(item.date))}، ${faCalendar.format(dateValue(item.date))} · ${toFa(completion(filtered(item)))}٪`} onClick={() => setSelectedDate(item.date)} className={`calendar-day ${level(completion(filtered(item)), item.date > today)} ${selectedDate === item.date ? 'selected' : ''} ${item.date === today ? 'today' : ''}`}><span>{toFa(new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric' }).format(dateValue(item.date)))}</span><i className="calendar-dots">{item.habits.slice(0, 3).map((habit: CalendarHistoryRow['habits'][number]) => <em key={habit.id} className={habit.completed ? 'on' : ''} title={`${habit.name}: ${habit.completed ? 'انجام شد' : 'انجام نشده'}`} />)}</i></button> : <span className="calendar-day-spacer" key={`blank-${index}`} />)}</div><div className="calendar-legend"><span><i className="empty" />۰٪</span><span><i className="trace" />۱–۴۹٪</span><span><i className="medium" />۵۰–۷۴٪</span><span><i className="complete" />۱۰۰٪</span></div></section>}
        {view === 'week' && <section className="calendar-week-view">{Array.from({ length: 7 }, (_, index) => addDays(selectedDate || today, index - 3)).map((date) => { const row = rowByDate.get(date); return <button key={date} onClick={() => setSelectedDate(date)} className={`week-focus ${level(completion(filtered(row)), date > today)} ${date === selectedDate ? 'selected' : ''}`}><span>{faWeekday.format(dateValue(date))}</span><strong>{toFa(new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric' }).format(dateValue(date)))}</strong><i /><small>{date === today ? 'امروز' : `${toFa(completion(filtered(row)))}٪ تکمیل`}</small></button> })}</section>}
        {view === 'year' && <section className="calendar-year-view"><div className="year-intro"><span>هر خانه یک روز واقعی است</span><strong>{toFa(new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' }).format(dateValue(today)))}</strong></div><div className="year-heatmap">{rows.map((row) => <button key={row.date} title={`${faCalendar.format(dateValue(row.date))} · ${toFa(completion(filtered(row)))}٪`} onClick={() => setSelectedDate(row.date)} className={`year-cell ${level(completion(filtered(row)), row.date > today)} ${selectedDate === row.date ? 'selected' : ''}`} />)}</div></section>}
        <section className="calendar-insights"><article><span>این بازه</span><strong>{toFa(monthRate)}٪</strong><small>میانگین تکمیل عادت‌ها</small></article>{selectedMetric && <article><span>استمرار عادت</span><strong><Flame size={17} /> {toFa(selectedMetric.current)}</strong><small>streak فعلی · بهترین {toFa(selectedMetric.best)} روز</small></article>}<article><span>روزهای کامل</span><strong>{toFa(perfectDays)}</strong><small>روز با تکمیل ۱۰۰٪</small></article>{bestWeekday && <article><span>بهترین روز هفته</span><strong>{bestWeekday.name}</strong><small>{toFa(bestWeekday.average)}٪ میانگین</small></article>}{weakestWeekday && <article><span>نیازمند توجه</span><strong>{weakestWeekday.name}</strong><small>{toFa(weakestWeekday.average)}٪ میانگین</small></article>}</section>
      </main>
      <aside className="calendar-detail"><div className="detail-kicker">{selectedDate === today ? 'امروز' : selectedDate ? 'روز انتخاب‌شده' : 'یک روز را انتخاب کن'}</div><h2>{selected ? rowLabel(selected, today) : 'انتخاب روز'}</h2>{selected && <><div className="detail-progress"><div><span>پیشرفت روز</span><strong>{toFa(selectedRate)}٪</strong></div><div className="progress-track"><i style={{ width: `${selectedRate}%` }} /></div><small>{toFa(selected.completed)} از {toFa(selected.total_habits)} عادت</small></div><div className="detail-section"><span className="section-label">عادت‌های این روز</span>{selected.habits.length ? <div className="detail-habit-list">{selected.habits.map((habit) => <button key={habit.id} disabled={selectedDate !== today || busy === habit.id} onClick={() => void completeToday(habit)} className={habit.completed ? 'complete' : ''}><span>{habit.completed ? <Check size={15} /> : <i />}</span><b>{habit.name}</b>{selectedDate === today && <small>{habit.completed ? 'انجام شد' : 'ثبت کن'}</small>}</button>)}</div> : <p className="detail-empty">برای این روز عادتی در تاریخچه ثبت نشده است.</p>}</div></>}{selectedMetric && <div className="detail-summary"><span><Trophy size={14} /> تاریخچه عادت</span><strong>{toFa(selectedMetric.current)} روز</strong><small>streak فعلی · بهترین رکورد {toFa(selectedMetric.best)} روز</small></div>}</aside>
    </div>
  </div>
}
