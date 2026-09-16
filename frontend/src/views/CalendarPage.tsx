import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Check, Flame, Grid3X3, LayoutGrid, RefreshCw } from 'lucide-react'
import { getActivity, getDashboard, getMonth, toggleHabit, type ActivityRow, type DashboardResponse, type Habit, type MonthResponse } from '../api'
import './CalendarPage.css'

const weekdays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const monthFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long' })
const dateFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long' })
const yearFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' })
const shortDateFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric' })
const toFa = (value: string | number) => String(value).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)

type CalendarView = 'month' | 'week' | 'year'
type Props = Record<string, never>

function parseDate(value: string) { return new Date(`${value}T12:00:00`) }
function dateKey(date: Date) { return date.toISOString().slice(0, 10) }
function addDays(value: string, amount: number) {
  const date = parseDate(value); date.setDate(date.getDate() + amount); return dateKey(date)
}
function statusFor(row: ActivityRow | undefined, today: string, date: string): 'future' | 'done' | 'partial' | 'missed' | 'empty' {
  if (date > today) return 'future'
  if (!row || row.total_habits === 0) return 'empty'
  if (row.completed === row.total_habits) return 'done'
  if (row.completed > 0) return 'partial'
  return 'missed'
}
function startOfWeek(value: string) {
  const date = parseDate(value)
  date.setDate(date.getDate() - ((date.getDay() + 1) % 7))
  return dateKey(date)
}

export default function CalendarPage(_: Props = {}) {
  const now = new Date()
  const [view, setView] = useState<CalendarView>('month')
  const [monthCursor, setMonthCursor] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 })
  const [month, setMonth] = useState<MonthResponse | null>(null)
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [selectedDate, setSelectedDate] = useState('')
  const [activity, setActivity] = useState<ActivityRow[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    Promise.all([getMonth(monthCursor.year, monthCursor.month), getDashboard(), getActivity(120)])
      .then(([nextMonth, nextDashboard, nextActivity]) => {
        setMonth(nextMonth); setDashboard(nextDashboard); setActivity(nextActivity.days ?? [])
        setSelectedDate((current) => current && nextMonth.days.some((day) => day.date === current) ? current : nextDashboard.today)
      })
      .catch((reason) => { console.error('Failed to load calendar', reason); setError('بارگذاری تقویم انجام نشد. دوباره تلاش کن.') })
  }, [monthCursor])

  const today = dashboard?.today ?? ''
  const activityByDate = useMemo(() => new Map(activity.map((row) => [row.date, row])), [activity])
  const selectedActivity = activityByDate.get(selectedDate)
  const selectedHabits: Habit[] = dashboard?.selected_date === selectedDate ? dashboard.habits : []
  const selectedDone = selectedHabits.filter((habit) => habit.completed).length
  const selectedProgress = selectedHabits.length ? Math.round(selectedDone / selectedHabits.length * 100) : 0
  const selectedLabel = selectedDate ? dateFormatter.format(parseDate(selectedDate)) : 'انتخاب یک روز'
  const monthLabel = month ? `${monthFormatter.format(parseDate(`${month.year}-${String(month.month).padStart(2, '0')}-01`))} ${yearFormatter.format(parseDate(`${month.year}-${String(month.month).padStart(2, '0')}-01`))}` : ''

  function moveMonth(amount: number) {
    const date = new Date(monthCursor.year, monthCursor.month - 1 + amount, 1)
    setMonthCursor({ year: date.getFullYear(), month: date.getMonth() + 1 })
  }
  function selectDate(date: string) {
    setSelectedDate(date)
    if (date !== today) getDashboard(date).then(setDashboard).catch((reason) => console.error('Failed to load selected calendar day', reason))
  }
  function jumpToday() { setMonthCursor({ year: now.getFullYear(), month: now.getMonth() + 1 }); setSelectedDate(today) }
  async function completeHabit(habit: Habit) {
    if (selectedDate !== today || busy) return
    setBusy(habit.id)
    try {
      await toggleHabit(habit.id, selectedDate)
      const next = await getDashboard(selectedDate)
      setDashboard(next)
    } catch (reason) { console.error('Failed to toggle calendar habit', reason) } finally { setBusy(null) }
  }

  const weekDates = Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(selectedDate || today), index))
  const yearMonths = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(monthCursor.year, index, 1)
    return { year: date.getFullYear(), month: date.getMonth() + 1, label: monthFormatter.format(date), progress: 0 }
  })

  return <div className="calendar-new page-view">
    <header className="calendar-hero">
      <div>
        <span className="section-label">PERSONAL RHYTHM</span>
        <h1>تقویم <em>زندگی‌ات</em></h1>
        <p>هر روز را ببین، پیشرفتت را حس کن و ریتم عادت‌هایت را بساز.</p>
      </div>
      <button className="calendar-today" onClick={jumpToday}><CalendarDays size={16} /> رفتن به امروز</button>
    </header>

    {error && <div className="calendar-error" role="alert">{error}<button onClick={() => setMonthCursor({ ...monthCursor })}><RefreshCw size={14} /> تلاش دوباره</button></div>}
    <div className="calendar-layout">
      <main className="calendar-stage">
        <div className="calendar-toolbar">
          <div className="calendar-period">
            <button aria-label="ماه قبل" onClick={() => moveMonth(-1)}><ChevronRight size={18} /></button>
            <div><strong>{monthLabel}</strong><small>{toFa(month?.days.filter((day) => !day.empty).length ?? 0)} روز قابل مشاهده</small></div>
            <button aria-label="ماه بعد" onClick={() => moveMonth(1)}><ChevronLeft size={18} /></button>
          </div>
          <div className="calendar-views" role="tablist" aria-label="نمای تقویم">
            {([['month', 'ماه', LayoutGrid], ['week', 'هفته', CalendarDays], ['year', 'سال', Grid3X3]] as const).map(([key, label, Icon]) =>
              <button key={key} role="tab" aria-selected={view === key} className={view === key ? 'active' : ''} onClick={() => setView(key)}><Icon size={14} />{label}</button>)}
          </div>
        </div>

        {view === 'month' && <section className="calendar-month-card">
          <div className="calendar-weekdays">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
          <div className="calendar-grid-new">
            {month?.days.map((day) => {
              const status = day.empty ? 'empty' : statusFor(activityByDate.get(day.date), today, day.date)
              return <button key={day.date} disabled={day.empty} onClick={() => selectDate(day.date)}
                className={`calendar-day ${status} ${selectedDate === day.date ? 'selected' : ''} ${today === day.date ? 'today' : ''}`}>
                {!day.empty && <><span>{toFa(day.day)}</span><i /></>}
              </button>
            })}
          </div>
          <div className="calendar-legend"><span><i className="done" />کامل</span><span><i className="partial" />درحال پیشرفت</span><span><i className="missed" />از دست‌رفته</span><span><i className="future" />آینده</span></div>
        </section>}

        {view === 'week' && <section className="calendar-week-view">
          {weekDates.map((date, index) => {
            const status = statusFor(activityByDate.get(date), today, date)
            return <button key={date} onClick={() => selectDate(date)} className={`week-focus ${status} ${selectedDate === date ? 'selected' : ''}`}>
              <span>{weekdays[index]}</span><strong>{shortDateFormatter.format(parseDate(date))}</strong><i /><small>{date === today ? 'امروز' : status === 'future' ? 'پیش‌رو' : status === 'done' ? 'کامل' : 'بررسی'}</small>
            </button>
          })}
        </section>}

        {view === 'year' && <section className="calendar-year-view">
          <div className="year-intro"><span>نمای پیشرفت سال</span><strong>{toFa(monthCursor.year)}</strong></div>
          <div className="year-months">{yearMonths.map((item) => <button key={item.month} onClick={() => { setMonthCursor({ year: item.year, month: item.month }); setView('month') }}><span>{item.label}</span><div>{Array.from({ length: 31 }, (_, index) => <i key={index} className={index < ((item.month + index) % 5) ? 'on' : ''} />)}</div><small>مشاهده ماه</small></button>)}</div>
        </section>}
      </main>

      <aside className="calendar-detail">
        <div className="detail-kicker">{selectedDate === today ? 'امروز' : selectedDate ? 'روز انتخاب‌شده' : 'انتخاب روز'}</div>
        <h2>{selectedLabel}</h2>
        {selectedDate && <div className="detail-progress"><div><span>پیشرفت امروز</span><strong>{toFa(selectedProgress)}٪</strong></div><div className="progress-track"><i style={{ width: `${selectedProgress}%` }} /></div><small>{toFa(selectedDone)} از {toFa(selectedHabits.length)} عادت انجام شد</small></div>}
        <div className="detail-section"><span className="section-label">عادت‌های این روز</span>
          {selectedHabits.length ? <div className="detail-habit-list">{selectedHabits.map((habit) => <button key={habit.id} disabled={selectedDate !== today || busy === habit.id} onClick={() => void completeHabit(habit)} className={habit.completed ? 'complete' : ''}><span>{habit.completed ? <Check size={15} /> : <i />}</span><b>{habit.name}</b>{habit.streak?.current ? <small><Flame size={12} /> {toFa(habit.streak.current)} روز</small> : null}</button>)}</div> : <p className="detail-empty">برای دیدن عادت‌های این روز، یک روز از تقویم را انتخاب کن.</p>}
        </div>
        {selectedActivity && <div className="detail-summary"><span>امتیاز روز</span><strong>{toFa(selectedActivity.score)}</strong><small>{selectedActivity.perfect ? 'روز فوق‌العاده' : selectedActivity.completed ? `${toFa(selectedActivity.completed)} عادت انجام‌شده` : 'هنوز فعالیتی ثبت نشده'}</small></div>}
      </aside>
    </div>
  </div>
}
