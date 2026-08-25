import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, Command, FileText, LockKeyhole, Plus, RefreshCw, X } from 'lucide-react'
import { createHabit, getDashboard, getMonth, getNotes, getSession, getStats, logout, saveNote, testLogin, toggleHabit, type ApiError, type DashboardResponse, type MonthResponse, type MonthlyStats } from './api'
import { BottomNav, type View } from './components/BottomNav'
import { EmptyState } from './components/EmptyState'
import { ProgressRing } from './components/ProgressRing'
import { ProfileView } from './views/Profile'
import { GroupsView } from './views/Groups'
import { getTelegramWebApp } from './lib/telegram'
import './App.css'

type TelegramStatus = 'checking' | 'inside' | 'outside' | 'incomplete'
const monthNames = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
const weekDays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

function ProgressLine({ value }: { value: number }) { return <div className="progress-line" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${value}%` }} /></div> }

function App() {
  const [view, setView] = useState<View>('today')
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [month, setMonth] = useState<MonthResponse | null>(null)
  const [stats, setStats] = useState<MonthlyStats | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [selectedDate, setSelectedDate] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [busyHabit, setBusyHabit] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus>('checking')
  const [browserAuth, setBrowserAuth] = useState<'checking' | 'authenticated' | 'unauthenticated'>('checking')

  useEffect(() => {
    let attempts = 0
    const checkTelegram = () => {
      const webApp = getTelegramWebApp()
      if (!webApp) {
        attempts += 1
        if (attempts >= 20) { setTelegramStatus('outside'); setBrowserAuth('checking') }
        return
      }

      try {
        webApp.ready?.()
        webApp.expand?.()
      } catch (telegramError) {
        console.warn('[HabitFlow] Telegram ready/expand failed.', telegramError)
      }

      if (webApp.initData) {
        setTelegramStatus('inside')
      } else {
        attempts += 1
        if (attempts >= 30) setTelegramStatus('outside')
      }
    }

    checkTelegram()
    const timer = window.setInterval(checkTelegram, 100)
    return () => window.clearInterval(timer)
  }, [])

  const load = useCallback(async () => {
    setLoading(true); setError('')

    const webApp = getTelegramWebApp()

    if (!webApp && browserAuth !== 'authenticated') {
      setLoading(false)
      return
    }

    try {
      const data = await getDashboard()
      setDashboard(data); setMonth(data.month)
      const [nextStats, nextNotes] = await Promise.all([getStats(data.month.year, data.month.month), getNotes(data.month.year, data.month.month)])
      setStats(nextStats); setNotes(nextNotes.notes || {})
      setSelectedDate((current) => current || data.today)
      setNoteDraft((nextNotes.notes || {})[data.today] || '')
    } catch (loadError) {
      console.error('Initial dashboard load failed', loadError)

      const message = loadError instanceof Error ? loadError.message : 'Unknown error'
      const apiError = loadError as ApiError
      setError(
        apiError.code === 'network'
          ? 'نتوانستیم به HabitFlow وصل شویم. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.'
        : message.includes('401')
          ? 'نشست تلگرام معتبر نیست. لطفاً Mini App را دوباره از داخل تلگرام باز کنید.'
          : message.includes('422')
            ? 'درخواست داشبورد نامعتبر بود. لطفاً Mini App را دوباره باز کنید.'
          : import.meta.env.PROD
            ? 'ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.'
            : 'ارتباط با سرور محلی برقرار نشد. API محلی را اجرا کنید.'
      )
    } finally { setLoading(false) }
  }, [browserAuth])

  useEffect(() => {
    if (telegramStatus === 'outside') {
      if (dashboard) return
      void getSession().then(() => { setBrowserAuth('authenticated'); void load() }).catch(() => { setBrowserAuth('unauthenticated'); setLoading(false) })
      return
    }
    if (telegramStatus !== 'inside' || dashboard) return
    const loadTimer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(loadTimer)
  }, [dashboard, telegramStatus, load])
  const todayDay = month?.days.find((day) => day.date === dashboard?.today)?.day
  async function changeHabit(id: string) {
    if (!dashboard || busyHabit || dashboard.selected_date !== dashboard.today) return
    setBusyHabit(id)
    try { await toggleHabit(id, dashboard.today); await load() } catch { setError('تغییر وضعیت عادت انجام نشد.') } finally { setBusyHabit(null) }
  }
  async function addHabit(name: string) {
    await createHabit(name)
    setAddOpen(false)
    await load()
  }
  function navigateMonth(direction: number) {
    if (!month) return
    const next = month.month + direction
    const year = next === 0 ? month.year - 1 : next === 13 ? month.year + 1 : month.year
    const monthNumber = next === 0 ? 12 : next === 13 ? 1 : next
    setLoading(true)
    Promise.all([getMonth(year, monthNumber), getStats(year, monthNumber), getNotes(year, monthNumber)]).then(([m, s, n]) => { setMonth(m); setStats(s); setNotes(n.notes || {}); setSelectedDate(m.days[0].date); setNoteDraft('') }).catch(() => setError('بارگذاری ماه انجام نشد.')).finally(() => setLoading(false))
  }
  async function submitNote() {
    if (!selectedDate || selectedDate !== dashboard?.today) return
    try { await saveNote(selectedDate, noteDraft); setNotes((current) => ({ ...current, [selectedDate]: noteDraft })) } catch { setError('ذخیره یادداشت انجام نشد.') }
  }
  async function selectDate(date: string) {
    setSelectedDate(date)
    setNoteDraft(notes[date] || '')
    try {
      const selected = await getDashboard(date)
      setDashboard(selected)
      setMonth(selected.month)
      setNoteDraft(selected.note || notes[date] || '')
    } catch {
      setError('بارگذاری رکورد روز انجام نشد.')
    }
  }

  if (telegramStatus === 'checking' && !dashboard) return <main className="loading-screen"><div className="loading-seal"><Command size={22} /></div><span>در حال اتصال به سیستم</span><div className="loading-bar" /></main>
  if (telegramStatus === 'outside' && browserAuth === 'checking') return <main className="loading-screen"><div className="loading-seal"><Command size={22} /></div><span>در حال بررسی نشست شما</span><div className="loading-bar" /></main>
  if (telegramStatus === 'outside' && browserAuth === 'unauthenticated') return <BrowserLogin />
  if (telegramStatus === 'incomplete') return <main className="loading-screen"><div className="loading-seal"><LockKeyhole size={22} /></div><span>اتصال امن تلگرام کامل نشد. لطفاً Mini App را ببندید و دوباره از داخل ربات باز کنید.</span></main>
  if (loading && !dashboard) return <main className="loading-screen"><div className="loading-seal"><Command size={22} /></div><span>در حال اتصال به سیستم</span><div className="loading-bar" /></main>
  const daily = dashboard?.stats
  return <main className="app-shell" dir="rtl">
    <header className="topbar"><div className="brand"><div className="brand-wordmark"><b>HABIT</b><b>FLOW</b></div><span className="brand-rule" /><div className="brand-meta"><small>DAILY CONTROL</small><span>سیستم عادت‌ها</span></div></div><div className="header-date"><small>امروز</small><b>{dashboard?.jalali_today.replaceAll('-', '/')}</b><span>● ONLINE</span><button className="logout-button" onClick={() => { void logout().then(() => window.location.reload()) }}>خروج</button></div></header>
    {error && <button className="error-banner" onClick={() => setError('')}><span>{error}</span><X size={15} /></button>}
    <section className="content">
      {view === 'today' && dashboard && <Today dashboard={dashboard} daily={daily!} todayDay={todayDay} busyHabit={busyHabit} onHabit={changeHabit} onAdd={() => setAddOpen(true)} />}
      {view === 'calendar' && month && <Calendar month={month} selectedDate={selectedDate} today={dashboard?.today || ''} onSelect={(date) => { void selectDate(date); setView('today') }} onMove={navigateMonth} />}
      {view === 'stats' && stats && <Stats stats={stats} />}
      {view === 'notes' && month && <Notes month={month} notes={notes} selectedDate={selectedDate} draft={noteDraft} onSelect={selectDate} onDraft={setNoteDraft} onSave={() => void submitNote()} />}
      {view === 'profile' && <ProfileView />}
      {view === 'groups' && <GroupsView />}
    </section>
    <BottomNav view={view} onChange={setView} />
    {addOpen && <AddHabitModal onClose={() => setAddOpen(false)} onSubmit={addHabit} />}
  </main>
}

function BrowserLogin() {
  const [identifier, setIdentifier] = useState('')
  const [loginError, setLoginError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!identifier.trim() || busy) return
    setBusy(true); setLoginError('')
    try { await testLogin(identifier.trim()); await getSession(); window.location.reload() } catch { setLoginError('ورود آزمایشی انجام نشد. شناسه را بررسی کنید و دوباره تلاش کنید.') } finally { setBusy(false) }
  }
  return <main className="auth-screen" dir="rtl"><div className="auth-orbit"><Command size={28} /></div><span className="section-label">WELCOME TO HABITFLOW</span><h1>ورود آزمایشی</h1><p>برای تست مستقل dashboard و session، یک شناسه ساده وارد کنید.</p><form className="test-login-form" onSubmit={submit}><label htmlFor="test-identifier">شناسه</label><input id="test-identifier" value={identifier} onChange={(event) => setIdentifier(event.target.value)} maxLength={64} autoFocus placeholder="arsham" /><button type="submit" disabled={busy || !identifier.trim()}>{busy ? 'در حال ورود...' : 'ورود و تست'} <ArrowLeft size={16} /></button></form>{loginError && <div className="auth-error">{loginError}</div>}<small>این مسیر موقت است و هویت Telegram را شبیه‌سازی نمی‌کند.</small></main>
}

function AddHabitModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() { if (!name.trim() || busy) return; setBusy(true); try { await onSubmit(name.trim()) } finally { setBusy(false) } }
  return <div className="modal-backdrop" onClick={onClose}><div className="modal" onClick={(event) => event.stopPropagation()}><div className="modal-mark"><Plus size={18} /></div><span className="section-label">NEW QUEST</span><h2>افزودن عادت</h2><p>یک عادت کوچک برای امروز انتخاب کنید.</p><input autoFocus maxLength={80} value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void submit() }} placeholder="مثلاً مطالعهٔ ۱۰ دقیقه‌ای" /><button disabled={busy || !name.trim()} onClick={() => void submit()}>{busy ? 'در حال ذخیره...' : 'افزودن به مسیر'} <ArrowLeft size={16} /></button></div></div>
}

function Today({ dashboard, daily, busyHabit, onHabit, onAdd }: { dashboard: DashboardResponse; daily: DashboardResponse['stats']; todayDay?: number; busyHabit: string | null; onHabit: (id: string) => void; onAdd: () => void }) {
  const isToday = dashboard.selected_date === dashboard.today
  return <><div className="page-intro"><div><span className="section-label">{isToday ? 'TODAY' : 'HISTORICAL RECORD'} / {dashboard.selected_jalali_date}</span><h1>{isToday ? <>روز شما،<br /><em>تحت کنترل.</em></> : <>رکورد<br /><em>ثبت‌شده.</em></>}</h1></div><span className="day-index">DAY<br /><b>{dashboard.selected_jalali_date.slice(-2)}</b></span></div><section className="control-panel"><div className="control-copy"><span className="section-label">{isToday ? "TODAY'S CONTROL" : 'DAILY SNAPSHOT'}</span><div className="progress-figure"><span>{daily.progress}%</span><small>پیشرفت روز</small></div><p>{daily.completed_habits} از {daily.total_habits} فرمان اجرا شده</p></div><div className="control-stamp"><span>HF</span><small>CONTROL<br />ROOM</small></div><ProgressLine value={daily.progress} /></section><div className="section-head"><div><span className="section-label">{isToday ? 'ACTIVE COMMANDS' : 'ARCHIVED COMMANDS'}</span><h2>فرمان‌های {isToday ? 'امروز' : 'این روز'}</h2></div><span className="counter">{String(daily.completed_habits).padStart(2, '0')} / {String(daily.total_habits).padStart(2, '0')}</span></div><div className="habit-list">{dashboard.habits.length ? dashboard.habits.map((habit, index) => { const done = habit.completed || false; return <button className={`habit-row ${done ? 'done' : ''}`} key={habit.id} onClick={() => onHabit(habit.id)} disabled={!isToday}><span className="habit-number">{String(index + 1).padStart(2, '0')}</span><span className="habit-copy"><b>{habit.name}</b><small>{done ? 'فرمان اجرا شد' : 'فرمان در انتظار اجرا'} {habit.streak ? ` · 🔥 ${habit.streak.current} / ${habit.streak.best}` : ''}</small></span><span className="habit-state">{busyHabit === habit.id ? <RefreshCw size={17} className="spin" /> : done ? <Check size={18} /> : <span />}</span></button> }) : <EmptyState>هنوز فرمان فعالی ثبت نشده است.</EmptyState>}</div><section className="calendar-detail"><span className="section-label">DAILY CHECKLIST</span><p>{dashboard.checklist.length ? dashboard.checklist.map((item) => `${item.done ? '✅' : '⬜'} ${item.text}`).join(' · ') : '— موردی ثبت نشده'}</p><span className="section-label">DAILY NOTE</span><p>{dashboard.note || '— بدون توضیح'}</p></section>{isToday && <button className="add-button" onClick={onAdd}><Plus size={16} /> فرمان جدید <small>ADD COMMAND</small></button>}</>
}
function PageHeader({ eyebrow, title, accent, trailing }: { eyebrow: string; title: string; accent?: string; trailing?: ReactNode }) { return <div className="page-title"><div><span className="section-label">{eyebrow}</span><h1>{title} {accent && <em>{accent}</em>}</h1></div>{trailing}</div> }
function Calendar({ month, selectedDate, today, onSelect, onMove }: { month: MonthResponse; selectedDate: string; today: string; onSelect: (date: string) => void; onMove: (direction: number) => void }) { return <><PageHeader eyebrow="MONTHLY RECORD / CALENDAR" title={monthNames[month.month - 1]} accent={String(month.year)} trailing={<div className="month-arrows"><button onClick={() => onMove(-1)} aria-label="ماه قبل"><ChevronRight size={17} /></button><button onClick={() => onMove(1)} aria-label="ماه بعد"><ChevronLeft size={17} /></button></div>} /><div className="calendar-card"><div className="week-labels">{weekDays.map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-grid">{month.days.map((day) => { const activity = month.habits.filter((habit) => habit.days[String(day.day)]).length; return <button key={day.date} className={`${day.date === selectedDate ? 'selected' : ''} ${day.date === today ? 'today' : ''}`} onClick={() => onSelect(day.date)}><span>{String(day.day).padStart(2, '0')}</span>{activity > 0 && <i style={{ opacity: Math.min(activity * .3 + .2, 1), width: `${Math.min(activity * 25, 100)}%` }} />}</button> })}</div></div><div className="calendar-detail"><span className="section-label">SELECTED RECORD</span><b>{selectedDate}</b><p>{month.days.find((day) => day.date === selectedDate)?.day || ''} · برای مشاهده یادداشت انتخاب کنید</p></div></> }
function Stats({ stats }: { stats: MonthlyStats }) { return <><PageHeader eyebrow="MONTHLY ANALYSIS / MONTH" title="آمار" accent="ماه" trailing={<span className="month-label">{monthNames[stats.month - 1]} {stats.year}</span>} /><section className="stats-hero"><div><span className="section-label">CONSISTENCY INDEX</span><strong>{stats.progress}<small>%</small></strong><p>{stats.completed} از {stats.total} ثبت تکمیل‌شده</p></div><ProgressRing value={stats.progress} size={116} /></section><div className="section-head"><div><span className="section-label">COMMAND BREAKDOWN</span><h2>عملکرد عادت‌ها</h2></div></div><div className="progress-list">{stats.habits.length ? stats.habits.map((habit, index) => <div className="progress-item" key={habit.id}><div><span>{String(index + 1).padStart(2, '0')}</span><b>{habit.name}</b><strong>{habit.progress}%</strong></div><ProgressLine value={habit.progress} /></div>) : <div className="empty-state">داده‌ای برای این ماه ثبت نشده است.</div>}</div></> }
function Notes({ month, notes, selectedDate, draft, onSelect, onDraft, onSave }: { month: MonthResponse; notes: Record<string, string>; selectedDate: string; draft: string; onSelect: (date: string) => void; onDraft: (note: string) => void; onSave: () => void }) { return <><PageHeader eyebrow="PRIVATE ARCHIVE / DAILY RECORD" title="یادداشت" accent="روزانه" /><div className="date-strip">{month.days.map((day) => <button className={day.date === selectedDate ? 'selected' : ''} key={day.date} onClick={() => onSelect(day.date)}><small>{weekDays[day.weekday]}</small><b>{String(day.day).padStart(2, '0')}</b></button>)}</div><section className="note-editor"><div className="note-editor-head"><span><BookOpen size={14} /> RECORD / {selectedDate}</span><span><LockKeyhole size={13} /> PRIVATE</span></div><textarea value={draft} onChange={(event) => onDraft(event.target.value)} placeholder="ثبت روزانه را آغاز کنید..." /><button onClick={onSave}>ذخیره رکورد <ArrowLeft size={16} /></button></section><div className="saved-notes">{Object.entries(notes).filter(([, note]) => note).map(([date, note]) => <button key={date} onClick={() => onSelect(date)}><FileText size={16} /><div><b>{date}</b><p>{note}</p></div><ChevronLeft size={16} /></button>)}</div></> }

export default App
