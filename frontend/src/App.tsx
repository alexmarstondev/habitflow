import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Command,
  LockKeyhole,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react'
import {
  createHabit,
  getDashboard,
  getMonth,
  getNotes,
  getStats,
  saveNote,
  toggleHabit,
  type DashboardResponse,
  type MonthResponse,
  type MonthlyStats,
} from './api'
import { BottomNav } from './components/BottomNav'
import { EmptyState } from './components/EmptyState'
import { ProgressRing } from './components/ProgressRing'
import './App.css'

type View = 'today' | 'calendar' | 'stats' | 'notes'
type CalendarMode = 'month' | 'week' | 'day'
type DayState = 'completed' | 'missed' | 'pending' | 'future'

const monthNames = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
const weekDays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
const calendarModes: Array<{ key: CalendarMode; label: string }> = [
  { key: 'month', label: 'ماه' },
  { key: 'week', label: 'هفته' },
  { key: 'day', label: 'پیش‌رو' },
]

function ProgressLine({ value }: { value: number }) {
  return (
    <div className="progress-line" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: '100%', transform: `scaleX(${Math.max(0, Math.min(value, 100)) / 100})`, transformOrigin: 'left center' }} />
    </div>
  )
}

function formatReadableDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date)
}

function formatShortDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    day: 'numeric',
    month: 'short',
  }).format(date)
}

function getDayState(date: string, total: number, completed: number, today: string): DayState {
  if (date > today) return 'future'
  if (date === today) return completed >= total ? 'completed' : 'pending'
  if (total === 0) return 'missed'
  return completed >= total ? 'completed' : 'missed'
}

function App() {
  const [view, setView] = useState<View>('calendar')
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('month')
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [month, setMonth] = useState<MonthResponse | null>(null)
  const [stats, setStats] = useState<MonthlyStats | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [selectedDate, setSelectedDate] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [busyHabit, setBusyHabit] = useState<string | null>(null)
  const [newHabitName, setNewHabitName] = useState('')
  const [savingHabit, setSavingHabit] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [addOpen, setAddOpen] = useState(false)

  const loadMonth = async (year: number, monthNumber: number) => {
    const [nextMonth, nextStats, nextNotes] = await Promise.all([
      getMonth(year, monthNumber),
      getStats(year, monthNumber),
      getNotes(year, monthNumber),
    ])

    setMonth(nextMonth)
    setStats(nextStats)
    setNotes(nextNotes.notes || {})
    setSelectedDate((current) => {
      if (!current || !nextMonth.days.some((day) => day.date === current)) {
        return nextMonth.days.find((day) => day.date === dashboard?.today)?.date || nextMonth.days[0]?.date || ''
      }
      return current
    })
    setNoteDraft((current) => {
      const target = selectedDate || dashboard?.today || nextMonth.days[0]?.date || ''
      return notes[target] || nextNotes.notes?.[target] || current
    })
  }

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getDashboard()
      setDashboard(data)
      setMonth(data.month)

      const [nextStats, nextNotes] = await Promise.all([
        getStats(data.month.year, data.month.month),
        getNotes(data.month.year, data.month.month),
      ])

      setStats(nextStats)
      setNotes(nextNotes.notes || {})
      setSelectedDate(data.today)
      setNoteDraft(nextNotes.notes?.[data.today] || '')
    } catch (loadError) {
      setError(
        loadError instanceof Error && loadError.message === 'API error 401'
          ? 'نشست تلگرام معتبر نیست. لطفاً Mini App را دوباره از داخل تلگرام باز کنید.'
          : import.meta.env.PROD
            ? 'ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.'
            : 'ارتباط با سرور محلی برقرار نشد. API محلی را اجرا کنید.',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  const todayDay = month?.days.find((day) => day.date === dashboard?.today)?.day

  async function changeHabit(id: string, date?: string) {
    if (!dashboard || !date || busyHabit) return
    const targetDay = month?.days.find((day) => day.date === date)
    if (!targetDay || date > dashboard.today) {
      setError('عادت‌های روزهای آینده هنوز قابل ثبت نیستند.')
      return
    }

    const updateMonth = (current: MonthResponse | null) =>
      current
        ? {
            ...current,
            habits: current.habits.map((habit) =>
              habit.id === id
                ? { ...habit, days: { ...habit.days, [String(targetDay.day)]: !habit.days[String(targetDay.day)] } }
                : habit,
            ),
          }
        : current

    setMonth(updateMonth)
    setDashboard((current) => (current ? { ...current, month: updateMonth(current.month)! } : current))
    setBusyHabit(id)
    try {
      await toggleHabit(id, date)
      if (month) {
        const targetMonth = month.month
        const targetYear = month.year
        await loadMonth(targetYear, targetMonth)
      } else {
        await load()
      }
    } catch {
      setError('تغییر وضعیت عادت انجام نشد.')
      await load()
    } finally {
      setBusyHabit(null)
    }
  }

  function navigateMonth(direction: number) {
    if (!month) return

    const nextMonth = month.month + direction
    const year = nextMonth === 0 ? month.year - 1 : nextMonth === 13 ? month.year + 1 : month.year
    const monthNumber = nextMonth === 0 ? 12 : nextMonth === 13 ? 1 : nextMonth

    setLoading(true)
    Promise.all([getMonth(year, monthNumber), getStats(year, monthNumber), getNotes(year, monthNumber)])
      .then(([m, s, n]) => {
        setMonth(m)
        setStats(s)
        setNotes(n.notes || {})
        setSelectedDate(m.days[0]?.date || '')
        setNoteDraft(n.notes?.[m.days[0]?.date || ''] || '')
      })
      .catch(() => setError('بارگذاری ماه انجام نشد.'))
      .finally(() => setLoading(false))
  }

  async function submitNewHabit() {
    const trimmedName = newHabitName.trim()
    if (!trimmedName) {
      setError('نام عادت را وارد کنید.')
      return
    }

    setSavingHabit(true)
    setError('')

    try {
      await createHabit(trimmedName)
      setNewHabitName('')
      setAddOpen(false)
      await load()
    } catch {
      setError('افزودن عادت انجام نشد. نام باید کوتاه و یکتا باشد.')
    } finally {
      setSavingHabit(false)
    }
  }

  async function submitNote() {
    if (!selectedDate) return

    try {
      await saveNote(selectedDate, noteDraft)
      setNotes((current) => ({ ...current, [selectedDate]: noteDraft }))
    } catch {
      setError('ذخیره یادداشت انجام نشد.')
    }
  }

  function selectDate(date: string) {
    setSelectedDate(date)
    setNoteDraft(notes[date] || '')
  }

  if (loading && !dashboard) {
    return (
      <main className="loading-screen" dir="rtl">
        <div className="loading-seal">
          <Command size={22} />
        </div>
        <span>در حال اتصال به سیستم</span>
        <div className="loading-bar" />
      </main>
    )
  }

  const daily = dashboard?.stats

  return (
    <main className="app-shell" dir="rtl">
      <header className="topbar">
        <div className="brand" aria-label="HabitFlow brand">
          <div className="brand-wordmark">
            <b>HABIT</b>
            <b>FLOW</b>
          </div>
          <span className="brand-rule" />
          <div className="brand-meta">
            <small>DAILY OS</small>
            <span>سیستم عادت‌ها</span>
          </div>
        </div>

        <div className="header-date">
          <small>امروز</small>
          <b>{dashboard?.jalali_today.replaceAll('-', '/')}</b>
          <span className="online-pill">● ONLINE</span>
        </div>
      </header>

      {error && (
        <button className="error-banner" onClick={() => setError('')}>
          <span>{error}</span>
          <X size={15} />
        </button>
      )}

      <section className="content">
        {view === 'today' && dashboard && (
          <Today
            dashboard={dashboard}
            daily={daily!}
            todayDay={todayDay}
            busyHabit={busyHabit}
            onHabit={(id) => changeHabit(id, dashboard.today)}
            onAdd={() => setAddOpen(true)}
          />
        )}

        {view === 'calendar' && month && (
          <Calendar
            month={month}
            selectedDate={selectedDate}
            today={dashboard?.today || ''}
            mode={calendarMode}
            onModeChange={setCalendarMode}
            onSelect={selectDate}
            onMove={navigateMonth}
            onToday={() => {
              void load()
              setCalendarMode('month')
            }}
            onHabit={(id, date) => changeHabit(id, date)}
            busyHabit={busyHabit}
          />
        )}

        {view === 'stats' && stats && <Stats stats={stats} />}

        {view === 'notes' && month && (
          <Notes
            month={month}
            notes={notes}
            selectedDate={selectedDate}
            draft={noteDraft}
            onSelect={selectDate}
            onDraft={setNoteDraft}
            onSave={() => void submitNote()}
          />
        )}
      </section>

      <BottomNav view={view} onChange={setView} />

      {addOpen && (
        <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-mark">
              <Plus size={18} />
            </div>
            <span className="section-label">NEW HABIT</span>
            <h2>افزودن عادت</h2>
            <p>یک عادت جدید برای روزمره‌ات اضافه کن و در داشبورد هم‌زمان به‌روزرسان شود.</p>
            <div className="modal-form">
              <label htmlFor="habit-name">نام عادت</label>
              <input
                id="habit-name"
                type="text"
                value={newHabitName}
                onChange={(event) => setNewHabitName(event.target.value)}
                placeholder="مثلاً: پیاده‌روی صبحگاهی"
                maxLength={25}
                autoFocus
              />
            </div>
            <div className="modal-actions">
              <button type="button" className="ghost-button" onClick={() => setAddOpen(false)}>
                انصراف
              </button>
              <button type="button" onClick={() => void submitNewHabit()} disabled={savingHabit}>
                {savingHabit ? 'در حال افزودن...' : 'افزودن عادت'}
                <ArrowLeft size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function Today({
  dashboard,
  daily,
  todayDay,
  busyHabit,
  onHabit,
  onAdd,
}: {
  dashboard: DashboardResponse
  daily: DashboardResponse['stats']
  todayDay?: number
  busyHabit: string | null
  onHabit: (id: string) => void
  onAdd: () => void
}) {
  return (
    <>
      <div className="page-intro">
        <div>
          <span className="section-label">ROUTINE / {dashboard.jalali_today}</span>
          <h1>
            امروز،
            <br />
            <em>در مسیر درست.</em>
          </h1>
        </div>
        <div className="quick-badge">
          <span>DAY</span>
          <b>{dashboard.jalali_today.slice(-2)}</b>
        </div>
      </div>

      <section className="control-panel">
        <div className="panel-header">
          <span className="section-label">PROGRESS SNAPSHOT</span>
          <span className="status-pill">
            <Sparkles size={12} />
            On track
          </span>
        </div>

        <div className="content-stack">
          <div className="control-copy">
            <div className="progress-figure">
              <span>{daily.progress}%</span>
              <small>نرخ روزانه</small>
            </div>
            <p>
              {daily.completed_habits} از {daily.total_habits} عادتی که امروز کامل شدند.
            </p>
          </div>

          <div className="mini-metrics">
            <div className="metric-card">
              <small>complete</small>
              <strong>{daily.completed_habits}</strong>
            </div>
            <div className="metric-card">
              <small>focus</small>
              <strong>{daily.progress}%</strong>
            </div>
            <div className="metric-card">
              <small>notes</small>
              <strong>{dashboard.habits.length ? 'open' : 'new'}</strong>
            </div>
          </div>
        </div>

        <ProgressLine value={daily.progress} />
      </section>

      <div className="section-head">
        <div>
          <span className="section-label">ACTIVE HABITS</span>
          <h2>عادت‌های امروز</h2>
        </div>
        <span className="counter">
          {String(daily.completed_habits).padStart(2, '0')} / {String(daily.total_habits).padStart(2, '0')}
        </span>
      </div>

      <div className="habit-list">
        {dashboard.habits.length ? (
          dashboard.habits.map((habit, index) => {
            const done = Boolean(dashboard.month.habits.find((item) => item.id === habit.id)?.days[String(todayDay)])

            return (
              <button className={`habit-row ${done ? 'done' : ''}`} key={habit.id} onClick={() => onHabit(habit.id)}>
                <span className="habit-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="habit-copy">
                  <b>{habit.name}</b>
                  <small>{done ? 'این عادت کامل شد' : 'هنوز انجام نشده'}</small>
                </span>
                <span className="habit-state">
                  {busyHabit === habit.id ? <RefreshCw size={17} className="spin" /> : done ? <Check size={18} /> : <span />}
                </span>
              </button>
            )
          })
        ) : (
          <EmptyState>هنوز عادت فعالی ثبت نشده است.</EmptyState>
        )}
      </div>

      <button className="add-button" onClick={onAdd}>
        <Plus size={16} />
        اضافه کردن عادت
        <small>NEW HABIT</small>
      </button>
    </>
  )
}

function PageHeader({ eyebrow, title, accent, trailing }: { eyebrow: string; title: string; accent?: string; trailing?: ReactNode }) {
  return (
    <div className="page-title">
      <div>
        <span className="section-label">{eyebrow}</span>
        <h1>
          {title} {accent && <em>{accent}</em>}
        </h1>
      </div>
      {trailing}
    </div>
  )
}

function Calendar({
  month,
  selectedDate,
  today,
  mode,
  onModeChange,
  onSelect,
  onMove,
  onToday,
  onHabit,
  busyHabit,
}: {
  month: MonthResponse
  selectedDate: string
  today: string
  mode: CalendarMode
  onModeChange: (mode: CalendarMode) => void
  onSelect: (date: string) => void
  onMove: (direction: number) => void
  onToday: () => void
  onHabit: (habitId: string, date: string) => void
  busyHabit: string | null
}) {
  const selectedEntry = month.days.find((day) => day.date === selectedDate) ?? month.days[0]
  const selectedDayNumber = selectedEntry?.day ?? 1
  const detailHabits = month.habits.map((habit) => ({
    id: habit.id,
    name: habit.name,
    done: Boolean(habit.days[String(selectedDayNumber)]),
  }))
  const detailCount = detailHabits.filter((habit) => habit.done).length
  const selectedState = getDayState(selectedDate, month.habits.length, detailCount, today)

  const visibleDays = useMemo(() => {
    if (!selectedEntry) return month.days
    const selectedIndex = month.days.findIndex((day) => day.date === selectedEntry.date)
    if (selectedIndex < 0) return month.days
    const start = Math.max(0, selectedIndex - 3)
    const end = Math.min(month.days.length, selectedIndex + 4)
    return month.days.slice(start, end)
  }, [month.days, selectedEntry])

  const futureDays = month.days.filter((day) => day.date > today)

  return (
    <>
      <PageHeader
        eyebrow="MONTHLY TRACKER / CALENDAR"
        title={monthNames[month.month - 1]}
        accent={String(month.year)}
        trailing={
          <div className="month-arrows">
            <button className="today-jump" onClick={onToday}>امروز</button>
            <button onClick={() => onMove(-1)} aria-label="ماه قبل">
              <ChevronRight size={17} />
            </button>
            <button onClick={() => onMove(1)} aria-label="ماه بعد">
              <ChevronLeft size={17} />
            </button>
          </div>
        }
      />

      <div className="calendar-mode-switcher" aria-label="نمایش تقویم">
        {calendarModes.map(({ key, label }) => (
          <button key={key} className={mode === key ? 'active' : ''} onClick={() => onModeChange(key)}>
            {label}
          </button>
        ))}
      </div>

      <div className="calendar-legend" aria-label="راهنمای وضعیت روزها">
        <span><i className="legend-dot completed" /> تکمیل‌شده</span>
        <span><i className="legend-dot pending" /> امروز / در انتظار</span>
        <span><i className="legend-dot missed" /> از دست‌رفته</span>
        <span><i className="legend-dot future" /> آینده</span>
      </div>

      {mode === 'month' && (
        <div className="calendar-card">
          <div className="week-labels">
            {weekDays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="calendar-grid">
            {month.days.map((day) => {
              const completed = month.habits.filter((habit) => habit.days[String(day.day)]).length
              const state = getDayState(day.date, month.habits.length, completed, today)

              return (
                <button
                  key={day.date}
                  className={`${day.date === selectedDate ? 'selected' : ''} ${day.date === today ? 'today' : ''} ${state}`}
                  onClick={() => onSelect(day.date)}
                  aria-label={`${formatReadableDate(day.date)} ${state}`}
                >
                  <span>{String(day.day).padStart(2, '0')}</span>
                  {completed > 0 && <i style={{ opacity: Math.min(completed * 0.28 + 0.20, 1) }} />}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {mode === 'week' && (
        <div className="calendar-week-grid">
          {visibleDays.map((day) => {
            const completed = month.habits.filter((habit) => habit.days[String(day.day)]).length
            const state = getDayState(day.date, month.habits.length, completed, today)
            return (
              <button
                key={day.date}
                className={`week-card ${day.date === selectedDate ? 'selected' : ''} ${state}`}
                onClick={() => onSelect(day.date)}
              >
                <small>{weekDays[day.weekday]}</small>
                <b>{String(day.day).padStart(2, '0')}</b>
                <span>{completed}/{month.habits.length || 0}</span>
              </button>
            )
          })}
        </div>
      )}

      {mode === 'day' && (
        <div className="upcoming-stack">
          <div className="upcoming-heading">
            <div>
              <span className="section-label">NEXT UP</span>
              <h3>روزهای پیش‌رو</h3>
            </div>
            <Clock3 size={18} />
          </div>
          {futureDays.length ? (
            futureDays.slice(0, 5).map((day) => {
              const completed = month.habits.filter((habit) => habit.days[String(day.day)]).length
              return (
                <button key={day.date} className="upcoming-item" onClick={() => onSelect(day.date)}>
                  <div>
                    <small>{formatShortDate(day.date)}</small>
                    <strong>{day.date === today ? 'امروز' : `${String(day.day).padStart(2, '0')}`}</strong>
                  </div>
                  <span>{completed} انجام‌شده</span>
                </button>
              )
            })
          ) : (
            <div className="empty-state subtle">هیچ روز آینده‌ای برای این ماه ثبت نشده است.</div>
          )}
        </div>
      )}

      <section className="calendar-detail">
        <div className="detail-head">
          <span className="section-label">SELECTED DAY</span>
          <span className={`state-badge ${selectedState}`}>{selectedState === 'completed' ? 'تکمیل‌شده' : selectedState === 'missed' ? 'از دست‌رفته' : selectedState === 'pending' ? 'در انتظار' : 'آینده'}</span>
        </div>

        <div className="detail-date-row">
          <div>
            <h3>{selectedEntry ? formatReadableDate(selectedEntry.date) : '—'}</h3>
            <p>{selectedEntry ? `${selectedEntry.date} • ${selectedEntry.day} ${monthNames[month.month - 1]}` : '—'}</p>
          </div>
          <div className="detail-score">
            <strong>{detailCount}</strong>
            <small>از {month.habits.length || 0}</small>
          </div>
        </div>

        <div className="calendar-habits">
          {detailHabits.length ? (
            detailHabits.map((habit) => (
              <button
                key={habit.id}
                className={`habit-toggle ${habit.done ? 'done' : ''}`}
                onClick={() => onHabit(habit.id, selectedDate)}
                disabled={busyHabit === habit.id || selectedDate > today}
              >
                <span className="habit-toggle-mark">{habit.done ? <Check size={15} /> : <Plus size={15} />}</span>
                <span>{habit.name}</span>
                {busyHabit === habit.id ? <RefreshCw size={14} className="spin" /> : <small>{selectedDate > today ? 'قابل ثبت نیست' : habit.done ? 'انجام شد' : 'در انتظار'}</small>}
              </button>
            ))
          ) : (
            <div className="empty-state subtle">هیچ عادتی برای این روز ثبت نشده است.</div>
          )}
        </div>
      </section>
    </>
  )
}

function Stats({ stats }: { stats: MonthlyStats }) {
  return (
    <>
      <PageHeader
        eyebrow="MONTHLY ANALYSIS / OVERVIEW"
        title="آمار"
        accent="ماه"
        trailing={<span className="month-label">{monthNames[stats.month - 1]} {stats.year}</span>}
      />

      <section className="stats-hero">
        <div>
          <span className="section-label">CONSISTENCY INDEX</span>
          <strong>
            {stats.progress}
            <small>%</small>
          </strong>
          <p>
            {stats.completed} از {stats.total} ثبت تکمیل‌شده
          </p>
        </div>
        <ProgressRing value={stats.progress} size={116} />
      </section>

      <div className="stats-grid">
        <div className="stat-card">
          <span>ثبت‌های کامل</span>
          <strong>{stats.completed}</strong>
        </div>
        <div className="stat-card">
          <span>کل جلسات</span>
          <strong>{stats.total}</strong>
        </div>
        <div className="stat-card">
          <span>روزهای فعال</span>
          <strong>{Math.max(1, Math.round((stats.progress / 100) * 30))}</strong>
        </div>
      </div>

      <div className="section-head">
        <div>
          <span className="section-label">HABIT BREAKDOWN</span>
          <h2>عملکرد عادت‌ها</h2>
        </div>
      </div>

      <div className="progress-list">
        {stats.habits.length ? (
          stats.habits.map((habit, index) => (
            <div className="progress-item" key={habit.id}>
              <div>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <b>{habit.name}</b>
                <strong>{habit.progress}%</strong>
              </div>
              <ProgressLine value={habit.progress} />
            </div>
          ))
        ) : (
          <div className="empty-state">داده‌ای برای این ماه ثبت نشده است.</div>
        )}
      </div>
    </>
  )
}

function Notes({
  month,
  notes,
  selectedDate,
  draft,
  onSelect,
  onDraft,
  onSave,
}: {
  month: MonthResponse
  notes: Record<string, string>
  selectedDate: string
  draft: string
  onSelect: (date: string) => void
  onDraft: (note: string) => void
  onSave: () => void
}) {
  return (
    <>
      <PageHeader eyebrow="PRIVATE JOURNAL / NOTES" title="یادداشت" accent="روزانه" />

      <div className="date-strip">
        {month.days.map((day) => (
          <button className={day.date === selectedDate ? 'selected' : ''} key={day.date} onClick={() => onSelect(day.date)}>
            <small>{weekDays[day.weekday]}</small>
            <b>{String(day.day).padStart(2, '0')}</b>
          </button>
        ))}
      </div>

      <section className="note-editor">
        <div className="note-editor-head">
          <span>
            <BookOpen size={14} />
            RECORD / {selectedDate}
          </span>
          <span>
            <LockKeyhole size={13} />
            PRIVATE
          </span>
        </div>

        <textarea
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          placeholder="ثبت روزانه را آغاز کنید..."
        />

        <button onClick={onSave}>
          ذخیره یادداشت <ArrowLeft size={16} />
        </button>
      </section>

      <div className="saved-notes">
        {Object.entries(notes)
          .filter(([, note]) => note)
          .map(([date, note]) => (
            <button key={date} onClick={() => onSelect(date)}>
              <CalendarCheck2 size={16} />
              <div>
                <b>{date}</b>
                <p>{note}</p>
              </div>
              <ChevronLeft size={16} />
            </button>
          ))}
      </div>
    </>
  )
}

export default App
