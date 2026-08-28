import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getActivity, getDashboard, getMonth, getNotes, saveReview, saveNote, type ActivityRow, type DashboardResponse, type MonthResponse } from '../api'

// Persian names for Gregorian months (1-12) — the API returns Gregorian month numbers
const monthNames = ['ژانویه', 'فوریه', 'مارس', 'آوریل', 'می', 'ژوئن', 'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر']
const weekDays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

type Props = Record<string, never>

export default function CalendarPage(_: Props = {}) {
  const [month, setMonth] = useState<MonthResponse | null>(null)
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [activity, setActivity] = useState<ActivityRow[] | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [selectedDate, setSelectedDate] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [review, setReview] = useState({ good: '', improve: '' })
  const [reviewSaved, setReviewSaved] = useState(false)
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
    if (!selectedDate) return
    import('../api').then(({ getReview }) => getReview(selectedDate)
      .then((r) => { setReview({ good: r.good, improve: r.improve }); setReviewSaved(false) })
      .catch(() => undefined))
  }, [selectedDate])

  function navigate(direction: number) {
    if (!month) return
    const next = month.month + direction
    const year = next === 0 ? month.year - 1 : next === 13 ? month.year + 1 : month.year
    const monthNumber = next === 0 ? 12 : next === 13 ? 1 : next
    void loadMonth(year, monthNumber)
  }

  async function persistNote() {
    if (!selectedDate) return
    await saveNote(selectedDate, noteDraft)
    setNotes((n) => ({ ...n, [selectedDate]: noteDraft }))
  }

  async function persistReview() {
    if (!selectedDate) return
    await saveReview(selectedDate, review.good, review.improve)
    setReviewSaved(true)
    window.setTimeout(() => setReviewSaved(false), 2500)
  }

  const selectedRow: ActivityRow | undefined | null = activity?.find((r) => r.date === selectedDate)

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">TIME MACHINE</span><h1>تقویم <em>و یادداشت</em></h1></div>
      <div className="range-tabs">
        <button onClick={() => navigate(-1)} aria-label="ماه قبل" className="btn icon-only"><ChevronRight size={15} /></button>
        <b className="month-label">{month && `${monthNames[month.month - 1]} ${month.year}`}</b>
        <button onClick={() => navigate(1)} aria-label="ماه بعد" className="btn icon-only"><ChevronLeft size={15} /></button>
      </div>
    </header>

    {!month && <div className="skeleton-view"><div className="skel skel-card tall" /></div>}
    {month && <>
      <div className="calendar-card">
        <div className="week-labels">{weekDays.map((d) => <span key={d}>{d}</span>)}</div>
        <div className="calendar-grid">
          {month.days.map((day) => {
            const row = activity?.find((r) => r.date === day.date)
            return <button key={day.date}
              className={`day-cell ${day.date === selectedDate ? 'selected' : ''} ${day.date === dashboard?.today ? 'today' : ''} ${day.empty ? 'empty' : ''}`}
              onClick={() => setSelectedDate(day.date)}>
              <span className="day-num">{String(day.day).padStart(2, '0')}</span>
              {row && row.score > 0 && <i className={`heat-cell l${row.level} mini`} />}
            </button>
          })}
        </div>
      </div>

      {selectedDate && <section className="day-detail glass">
        <header><b>{selectedDate}</b>
          {selectedRow && <span className="detail-score">امتیاز فعالیت: {selectedRow.score} · XP: {selectedRow.xp}{selectedRow.focus_minutes ? ` · فوکوس: ${selectedRow.focus_minutes} دقیقه` : ''}</span>}
        </header>

        {dashboard?.habits.length ? (
          <ul className="detail-habits">
            {dashboard.habits.map((h) => (
              <li key={h.id} className={h.completed ? 'is-done' : ''}>
                <span className={`habit-check ${h.completed ? 'checked' : ''}`} aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none">
                    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6"
                      strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="habit-check-name">{h.name}</span>
              </li>
            ))}
          </ul>
        ) : <div className="empty-state inline calm">عادتی برای این روز ثبت نشده.</div>}

        <label className="field-label">📝 یادداشت روز</label>
        <textarea value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
          placeholder='امروز چه چیزی خوب پیش رفت؟' rows={3} maxLength={4000} />
        <button className="mini-save btn secondary" onClick={() => void persistNote()}>ذخیره یادداشت</button>

        <label className="field-label">🔮 فردا چه چیزی را بهتر می‌کنی؟ (مرور روز)</label>
        <input value={review.improve} onChange={(e) => setReview({ ...review, improve: e.target.value })} maxLength={2000} />
        <button className="mini-save btn secondary" onClick={() => void persistReview()}>
          ذخیره مرور {reviewSaved && '✓'}
        </button>

        {Object.entries(notes).filter(([, text]) => text).length > 0 && <>
          <label className="field-label">📚 یادداشت‌های ثبت‌شدهٔ این ماه</label>
          <ul className="saved-notes-mini">
            {Object.entries(notes).filter(([, text]) => text).map(([d, text]) => (
              <li key={d}><b>{d}</b> — {text.slice(0, 90)}{text.length > 90 ? '…' : ''}</li>
            ))}
          </ul>
        </>}
      </section>}
    </>}
  </div>
}
