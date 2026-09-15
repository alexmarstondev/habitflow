import { useEffect, useState } from 'react'
import {
  Calendar, CalendarDays, ChevronLeft, ChevronRight, Clock, ListTodo, Plus,
  Sparkles, Target, Trash2, Zap,
} from 'lucide-react'
import {
  addChecklistItem, deleteChecklistItem, editChecklistItem, getActivity, getDashboard,
  getFocusHistory, getMonth, getNotes, getReview, saveNote, saveReview, toggleHabit,
  type ActivityRow, type ChecklistItem, type DashboardResponse, type FocusSession,
  type Habit, type MonthResponse,
} from '../api'
import './CalendarPage.css'

// Persian names for Gregorian months (1-12) — the API returns Gregorian month numbers
const monthNames = ['ژانویه', 'فوریه', 'مارس', 'آوریل', 'می', 'ژوئن', 'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر']
const weekDays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
function toFa(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)] ?? d)
}

type CalView = 'month' | 'week' | 'day' | 'agenda'
type Props = Record<string, never>

/* ------------------------------------------------------------------ */
/* Local "plan ahead" storage — future day planning lives on-device    */
/* until the API gains a date-scoped planning endpoint.               */
/* ------------------------------------------------------------------ */

type PlanItem = { id: string; text: string; done: boolean }
type DayPlan = { checklist: PlanItem[]; note: string; habits: string[] }

const PLANS_KEY = 'habitflow-calendar-plans-v1'

function loadPlans(): Record<string, DayPlan> {
  try {
    const raw = localStorage.getItem(PLANS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, DayPlan>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function persistPlans(plans: Record<string, DayPlan>) {
  try { localStorage.setItem(PLANS_KEY, JSON.stringify(plans)) } catch { /* quota / private mode */ }
}

function newPlanId(): string {
  return `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/* ------------------------------------------------------------------ */
/* Date helpers                                                        */
/* ------------------------------------------------------------------ */

function formatDate(d: Date): string {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  const day = d.getDate()
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseDateStr(s: string): Date {
  return new Date(`${s}T12:00:00`)
}

function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr)
  d.setDate(d.getDate() + days)
  return formatDate(d)
}

/** Persian/Gregorian week starts Saturday (ش) — JS getDay() 0 = Sunday. */
function startOfWeek(dateStr: string): string {
  const d = parseDateStr(dateStr)
  const shift = (d.getDay() + 1) % 7
  d.setDate(d.getDate() - shift)
  return formatDate(d)
}

function weekDates(dateStr: string): string[] {
  const start = startOfWeek(dateStr)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export default function CalendarPage(_: Props = {}) {
  const [view, setView] = useState<CalView>('month')
  const [month, setMonth] = useState<MonthResponse | null>(null)
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [dayData, setDayData] = useState<DashboardResponse | null>(null)
  const [activity, setActivity] = useState<ActivityRow[] | null>(null)
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([])
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [plans, setPlans] = useState<Record<string, DayPlan>>(loadPlans)
  const [selectedDate, setSelectedDate] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [checklistDraft, setChecklistDraft] = useState('')
  const [review, setReview] = useState({ good: '', improve: '' })
  const [reviewSaved, setReviewSaved] = useState(false)
  const [planBusy, setPlanBusy] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [, setLoading] = useState(false)

  async function loadMonth(year: number, m: number) {
    setLoading(true)
    try {
      const [mon, dash, notesData] = await Promise.all([getMonth(year, m), getDashboard(), getNotes(year, m)])
      setMonth(mon); setDashboard(dash); setNotes(notesData.notes || {})
      // Keep the current selection only if it actually belongs to this month;
      // otherwise fall back to today so the highlighted/today states stay valid.
      setSelectedDate((cur) => {
        if (cur && mon.days.some((d) => d.date === cur)) return cur
        return dash.today
      })
      return mon
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadMonth(new Date().getFullYear(), new Date().getMonth() + 1).catch(() => undefined).then(async (mon) => {
      if (!mon) return
      const activityData = await getActivity(180).catch(() => null)
      if (activityData) setActivity(activityData.days)
    })
  }, [])

  useEffect(() => {
    getFocusHistory(240).then((r) => setFocusSessions(r.sessions)).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!selectedDate) return
    getReview(selectedDate)
      .then((r) => { setReview({ good: r.good, improve: r.improve }); setReviewSaved(false) })
      .catch(() => undefined)
  }, [selectedDate])

  useEffect(() => {
    if (!selectedDate) return
    let cancelled = false
    getDashboard(selectedDate)
      .then((d) => { if (!cancelled) setDayData(d) })
      .catch(() => { if (!cancelled) setDayData(null) })
    return () => { cancelled = true }
  }, [selectedDate])

  const today = dashboard?.today ?? ''
  const isToday = Boolean(today && selectedDate === today)
  const isFuture = Boolean(today && selectedDate > today)
  const isPast = Boolean(today && selectedDate < today)

  useEffect(() => {
    if (!selectedDate) return
    const fromDay = dayData?.selected_date === selectedDate ? dayData.note ?? '' : ''
    setNoteDraft(isFuture ? (plans[selectedDate]?.note ?? '') : fromDay)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, dayData?.selected_date, today])

  function updatePlan(date: string, updater: (plan: DayPlan) => DayPlan) {
    setPlans((prev) => {
      const current = prev[date] ?? { checklist: [], note: '', habits: [] }
      const nextPlan = updater(current)
      const next = { ...prev, [date]: nextPlan }
      persistPlans(next)
      return next
    })
  }

  function navigate(direction: number) {
    if (!month) return
    const next = month.month + direction
    const year = next === 0 ? month.year - 1 : next === 13 ? month.year + 1 : month.year
    const monthNumber = next === 0 ? 12 : next === 13 ? 1 : next
    void loadMonth(year, monthNumber)
  }

  function navigateCurrent(direction: number) {
    if (!selectedDate) return
    if (view === 'month') navigate(direction)
    else if (view === 'week') setSelectedDate(addDays(selectedDate, direction * 7))
    else setSelectedDate(addDays(selectedDate, direction))
  }

  function goToday() {
    if (dashboard?.today) setSelectedDate(dashboard.today)
  }

  function headerLabel(): string {
    if (view === 'month') return month ? `${monthNames[month.month - 1]} ${month.year}` : ''
    if (view === 'week') {
      const dates = weekDates(selectedDate)
      const first = parseDateStr(dates[0])
      const last = parseDateStr(dates[6])
      return `${toFa(first.getDate())}–${toFa(last.getDate())} ${monthNames[last.getMonth()]} ${last.getFullYear()}`
    }
    const d = parseDateStr(selectedDate)
    return `${toFa(d.getDate())} ${monthNames[d.getMonth()]} ${d.getFullYear()}`
  }

  async function toggleDayHabit(h: Habit) {
    if (!selectedDate || planBusy) return
    if (selectedDate === today) {
      setPlanBusy(h.id)
      const prev = dayData
      const nextCompleted = !h.completed
      setDayData((prevData) => prevData
        ? { ...prevData, habits: prevData.habits.map((x) => x.id === h.id ? { ...x, completed: nextCompleted } : x) }
        : prevData)
      try {
        await toggleHabit(h.id, selectedDate)
        if (nextCompleted) {
          setToast(`«${h.name}» انجام شد!`)
          window.setTimeout(() => setToast(''), 2400)
        }
      } catch {
        setDayData(prev)
      } finally {
        setPlanBusy(null)
      }
    } else if (isFuture) {
      const planned = new Set(plans[selectedDate]?.habits ?? [])
      updatePlan(selectedDate, (p) => ({
        ...p,
        habits: planned.has(h.id) ? p.habits.filter((x) => x !== h.id) : [...p.habits, h.id],
      }))
    }
  }

  function checklistForDate(): ChecklistItem[] {
    if (isFuture) return plans[selectedDate]?.checklist ?? []
    return dayData?.selected_date === selectedDate ? (dayData.checklist ?? []) : []
  }

  async function addChecklist() {
    const text = checklistDraft.trim()
    if (!text || planBusy || !selectedDate) return
    if (selectedDate === today) {
      setPlanBusy('add')
      try {
        const r = await addChecklistItem(text)
        setDayData((prev) => prev && prev.selected_date === selectedDate
          ? { ...prev, checklist: [...prev.checklist, r.item] }
          : prev)
        setChecklistDraft('')
      } finally {
        setPlanBusy(null)
      }
    } else if (isFuture) {
      updatePlan(selectedDate, (p) => ({
        ...p,
        checklist: [...p.checklist, { id: newPlanId(), text, done: false }],
      }))
      setChecklistDraft('')
    }
  }

  async function toggleChecklist(item: ChecklistItem) {
    if (selectedDate === today) {
      setDayData((prev) => prev && prev.selected_date === selectedDate
        ? { ...prev, checklist: prev.checklist.map((i) => i.id === item.id ? { ...i, done: !i.done } : i) }
        : prev)
      try { await editChecklistItem(item.id, { done: !item.done }) } catch { /* ignore */ }
    } else if (isFuture) {
      updatePlan(selectedDate, (p) => ({
        ...p,
        checklist: p.checklist.map((i) => i.id === item.id ? { ...i, done: !i.done } : i),
      }))
    }
  }

  async function removeChecklist(item: ChecklistItem) {
    if (selectedDate === today) {
      setDayData((prev) => prev && prev.selected_date === selectedDate
        ? { ...prev, checklist: prev.checklist.filter((i) => i.id !== item.id) }
        : prev)
      try { await deleteChecklistItem(item.id) } catch { /* ignore */ }
    } else if (isFuture) {
      updatePlan(selectedDate, (p) => ({
        ...p,
        checklist: p.checklist.filter((i) => i.id !== item.id),
      }))
    }
  }

  async function persistNote() {
    if (!selectedDate) return
    if (selectedDate === today) {
      await saveNote(selectedDate, noteDraft)
      setDayData((prev) => prev && prev.selected_date === selectedDate ? { ...prev, note: noteDraft } : prev)
      setToast('یادداشت ذخیره شد')
      window.setTimeout(() => setToast(''), 2200)
    } else if (isFuture) {
      updatePlan(selectedDate, (p) => ({ ...p, note: noteDraft }))
      setToast('برنامه‌ریزی این روز ذخیره شد')
      window.setTimeout(() => setToast(''), 2400)
    }
  }

  async function persistReview() {
    if (!selectedDate) return
    await saveReview(selectedDate, review.good, review.improve)
    setReviewSaved(true)
    window.setTimeout(() => setReviewSaved(false), 2500)
  }

  const selectedRow: ActivityRow | undefined | null = activity?.find((r) => r.date === selectedDate)
  const activityByDate = new Map((activity ?? []).map((r) => [r.date, r]))
  const week = weekDates(selectedDate)

  const dayHabits: Habit[] = dayData?.selected_date === selectedDate
    ? dayData.habits
    : (selectedDate === dashboard?.selected_date || isFuture ? dashboard?.habits ?? [] : [])
  const plannedHabits = new Set(plans[selectedDate]?.habits ?? [])
  const dayChecklist = checklistForDate()
  const checkDone = dayChecklist.filter((i) => i.done).length
  const habitsDone = dayHabits.filter((hh) => hh.completed || (isFuture && plannedHabits.has(hh.id))).length
  const focusForDay = focusSessions.filter((s) => s.date === selectedDate)

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">PLANNING</span><h1>تقویم <em>و یادداشت</em></h1></div>
      <div className="range-tabs">
        <button onClick={() => navigateCurrent(-1)} aria-label="قبلی" className="btn icon-only"><ChevronRight size={15} /></button>
        <b className="month-label">{selectedDate ? headerLabel() : ''}</b>
        <button onClick={() => navigateCurrent(1)} aria-label="بعدی" className="btn icon-only"><ChevronLeft size={15} /></button>
      </div>
    </header>

    <div className="cal-toolbar">
      <div className="cal-view-tabs" role="tablist" aria-label="نمایش تقویم">
        <button role="tab" aria-selected={view === 'month'} className={view === 'month' ? 'active' : ''} onClick={() => setView('month')}>
          <CalendarDays size={14} /> ماه
        </button>
        <button role="tab" aria-selected={view === 'week'} className={view === 'week' ? 'active' : ''} onClick={() => setView('week')}>
          <Calendar size={14} /> هفته
        </button>
        <button role="tab" aria-selected={view === 'day'} className={view === 'day' ? 'active' : ''} onClick={() => setView('day')}>
          <Calendar size={14} /> روز
        </button>
        <button role="tab" aria-selected={view === 'agenda'} className={view === 'agenda' ? 'active' : ''} onClick={() => setView('agenda')}>
          <ListTodo size={14} /> agenda
        </button>
      </div>
      <button className="cal-today-btn" onClick={goToday} disabled={!dashboard?.today}>
        <Clock size={13} /> امروز
      </button>
    </div>

    {!month && <div className="skeleton-view"><div className="skel skel-card tall" /></div>}
    {month && <>
      {view === 'month' && (
        <div className="calendar-card">
          <div className="week-labels">{weekDays.map((d) => <span key={d}>{d}</span>)}</div>
          <div className="calendar-grid">
            {month.days.map((day) => {
              const row = activityByDate.get(day.date)
              return <button key={day.date}
                className={`day-cell ${day.date === selectedDate ? 'selected' : ''} ${day.date === today ? 'today' : ''} ${day.empty ? 'empty' : ''} ${day.date > today ? 'future' : ''}`}
                onClick={() => setSelectedDate(day.date)}>
                <span className="day-num">{String(day.day).padStart(2, '0')}</span>
                {row && row.score > 0 && <i className={`heat-cell l${row.level} mini`} />}
              </button>
            })}
          </div>
        </div>
      )}

      {view === 'week' && (
        <div className="cal-week-strip" role="grid" aria-label="هفته">
          {week.map((date, i) => {
            const row = activityByDate.get(date)
            const sel = date === selectedDate
            const isTodayCell = date === today
            return <button key={date} role="gridcell"
              className={`cal-week-cell ${sel ? 'selected' : ''} ${isTodayCell ? 'today' : ''} ${date > today ? 'future' : ''}`}
              onClick={() => setSelectedDate(date)}>
              <span className="cw-day">{weekDays[i]}</span>
              <span className="cw-num">{toFa(parseDateStr(date).getDate())}</span>
              {row && row.score > 0 && <i className={`heat-cell l${row.level} mini`} />}
              {isTodayCell && <span className="cw-now">امروز</span>}
            </button>
          })}
        </div>
      )}

      {view === 'day' && selectedDate && (
        <div className="cal-day-nav">
          <button className="btn small" onClick={() => navigateCurrent(-1)}><ChevronRight size={14} /> روز قبل</button>
          <button className="btn small ghost" onClick={goToday} disabled={!dashboard?.today}>امروز</button>
          <button className="btn small" onClick={() => navigateCurrent(1)}>روز بعد <ChevronLeft size={14} /></button>
        </div>
      )}

      {view === 'agenda' && selectedDate && (
        <div className="cal-agenda" role="list" aria-label="هفت روز آینده">
          {Array.from({ length: 7 }, (_, index) => {
            const date = addDays(today || selectedDate, index)
            const plan = plans[date]
            const row = activityByDate.get(date)
            const selected = date === selectedDate
            const dateObj = parseDateStr(date)
            return (
              <button key={date} className={`cal-agenda-row ${selected ? 'selected' : ''}`} onClick={() => setSelectedDate(date)}>
                <span className="cal-agenda-date">
                  <b>{index === 0 ? 'امروز' : index === 1 ? 'فردا' : weekDays[(dateObj.getDay() + 1) % 7]}</b>
                  <small>{toFa(dateObj.getDate())} {monthNames[dateObj.getMonth()]}</small>
                </span>
                <span className="cal-agenda-summary">
                  <strong>{plan?.checklist.length ? `${toFa(plan.checklist.length)} وظیفه` : 'بدون وظیفه'}</strong>
                  <small>{plan?.note || (row?.focus_minutes ? `${toFa(row.focus_minutes)} دقیقه تمرکز` : 'برای این روز برنامه بچین')}</small>
                </span>
                <ChevronLeft size={15} />
              </button>
            )
          })}
        </div>
      )}

      {selectedDate && <section className="day-detail glass">
        <header className="day-head">
          <div className="day-head-title">
            <b dir="ltr">{selectedDate}</b>
            {isToday && <span className="cal-pill today">امروز</span>}
            {isFuture && <span className="cal-pill future"><Sparkles size={11} /> برنامه‌ریزی</span>}
            {isPast && selectedRow?.submitted && <span className="cal-pill done">ثبت‌شده</span>}
          </div>
          {selectedRow && <span className="detail-score">
            امتیاز فعالیت: {selectedRow.score} · امتیاز رشد: {selectedRow.xp}{selectedRow.focus_minutes ? ` · تمرکز: ${selectedRow.focus_minutes} دقیقه` : ''}
          </span>}
        </header>

        {(dayHabits.length || dayChecklist.length || selectedRow?.focus_minutes || (!isFuture && selectedRow?.xp)) && (
          <div className="cal-stat-chips">
            {dayHabits.length > 0 && <span className="cal-stat-chip"><Target size={13} /> عادت‌ها: {toFa(habitsDone)}/{toFa(dayHabits.length)}</span>}
            {dayChecklist.length > 0 && <span className="cal-stat-chip"><ListTodo size={13} /> چک‌لیست: {toFa(checkDone)}/{toFa(dayChecklist.length)}</span>}
            {selectedRow && selectedRow.focus_minutes > 0 && <span className="cal-stat-chip"><Clock size={13} /> {toFa(selectedRow.focus_minutes)} دقیقه تمرکز</span>}
            {selectedRow && !isFuture && selectedRow.xp > 0 && <span className="cal-stat-chip"><Zap size={13} /> {toFa(selectedRow.xp)} امتیاز رشد</span>}
          </div>
        )}

        {isFuture && <p className="plan-hint">این روز هنوز آغاز نشده؛ چک‌لیست و عادت‌های برنامه‌ریزی‌شده همین‌جا نگه داشته می‌شوند.</p>}

        <label className="field-label">عادت‌های روز</label>
        {dayHabits.length > 0 ? (
          <ul className="detail-habits">
            {dayHabits.map((h) => {
              const completed = h.completed || (isFuture && plannedHabits.has(h.id))
              const planned = isFuture && plannedHabits.has(h.id)
              const locked = isPast
              const clickable = !locked && !planBusy
              return <li key={h.id}
                className={`${completed ? 'is-done' : ''} ${locked ? 'is-locked' : ''} ${clickable ? 'clickable' : ''}`}
                onClick={() => { if (clickable) void toggleDayHabit(h) }}>
                <span className={`habit-check ${completed ? 'checked' : ''}`} aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none">
                    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6"
                      strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="habit-check-name">{h.name}</span>
                {isFuture && <span className={`plan-tag ${planned ? 'on' : ''}`}>{planned ? 'برنامه‌ریزی شد' : 'برنامه‌ریزی'}</span>}
                {planBusy === h.id && <span className="mini-spinner" />}
              </li>
            })}
          </ul>
        ) : <div className="empty-state inline calm">عادتی برای این روز ثبت نشده.</div>}

        <label className="field-label">چک‌لیست</label>
        {dayChecklist.length > 0 ? (
          <ul className="detail-checklist">
            {dayChecklist.map((item) => (
              <li key={item.id} className={item.done ? 'done' : ''}>
                <button className={`check-square ${item.done ? 'checked' : ''}`}
                  aria-label={item.done ? 'علامت را بردار' : 'انجام شد'}
                  onClick={() => void toggleChecklist(item)}>
                  {item.done && <svg viewBox="0 0 24 24" width="12" height="12" fill="none">
                    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.8"
                      strokeLinecap="round" strokeLinejoin="round" />
                  </svg>}
                </button>
                <span className="check-text">{item.text}</span>
                {(isToday || isFuture) && <button className="check-del" aria-label="حذف" onClick={() => void removeChecklist(item)}>
                  <Trash2 size={13} />
                </button>}
              </li>
            ))}
          </ul>
        ) : <div className="empty-state inline calm">چک‌لیستی ثبت نشده.</div>}

        {(isToday || isFuture) && (
          <div className="cal-add-row">
            <input value={checklistDraft}
              onChange={(e) => setChecklistDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void addChecklist() }}
              maxLength={200}
              placeholder={isFuture ? 'وظیفهٔ برنامه‌ریزی‌شده…' : 'وظیفهٔ امروز…'} />
            <button className="mini-save btn secondary" onClick={() => void addChecklist()} disabled={!checklistDraft.trim() || !!(planBusy === 'add')}>
              <Plus size={13} /> افزودن
            </button>
          </div>
        )}

        <label className="field-label">جلسات تمرکز</label>
        {focusForDay.length > 0 ? (
          <div className="cal-focus-list">
            {focusForDay.map((s) => (
              <div key={s.id} className="cal-focus-session">
                <Clock size={13} />
                <b>{toFa(s.minutes)} دقیقه</b>
                <span>{s.label || 'جلسهٔ تمرکز'}</span>
                <i>+{toFa(s.xp)} امتیاز رشد</i>
              </div>
            ))}
          </div>
        ) : <div className="empty-state inline calm">جلسهٔ تمرکزی ثبت نشده.</div>}

        <label className="field-label">📝 {isFuture ? 'برنامهٔ روز' : 'یادداشت روز'}</label>
        <textarea value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} readOnly={isPast}
          placeholder={isFuture ? 'برنامه‌ات را برای این روز بنویس…' : 'امروز چه چیزی خوب پیش رفت؟'}
          rows={3} maxLength={4000} />
        {!isPast && <button className="mini-save btn secondary" onClick={() => void persistNote()}
          disabled={!noteDraft.trim()}>{isFuture ? 'ذخیرهٔ برنامه' : 'ذخیره یادداشت'}</button>}

        <label className="field-label">🔮 مرور روز</label>
        <div className="review-two-col">
          <input value={review.good} onChange={(e) => setReview({ ...review, good: e.target.value })} maxLength={2000}
            placeholder="چه چیزی خوب پیش رفت؟" />
          <input value={review.improve} onChange={(e) => setReview({ ...review, improve: e.target.value })} maxLength={2000}
            placeholder="فردا چه چیزی را بهتر می‌کنی؟" />
        </div>
        <button className="mini-save btn secondary" onClick={() => void persistReview()}>
          ذخیره مرور {reviewSaved && '✓'}
        </button>

        {Object.entries(notes).filter(([, text]) => text).length > 0 && <>
          <label className="field-label">یادداشت‌های ثبت‌شدهٔ این ماه</label>
          <ul className="saved-notes-mini">
            {Object.entries(notes).filter(([, text]) => text).map(([d, text]) => (
              <li key={d}><b>{d}</b> — {text.slice(0, 90)}{text.length > 90 ? '…' : ''}</li>
            ))}
          </ul>
        </>}
      </section>}
    </>}

    {toast && <div className="xp-toast">{toast}</div>}
  </div>
}