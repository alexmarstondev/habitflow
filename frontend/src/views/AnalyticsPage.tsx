import { useEffect, useMemo, useState } from 'react'
import { BookOpen, CircleHelp, Leaf, Target, Timer, TrendingUp } from 'lucide-react'
import {
  getActivity, getAnalytics, getFocusHistory, getNutritionDay, getWeeklyReview,
  type ActivityRow, type AnalyticsResponse, type FocusSession, type NutritionDay, type WeeklyReviewResponse,
} from '../api'

const RANGES = [30, 90, 180, 365] as const
const WEEKDAYS_FA = ['دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه', 'یکشنبه']
type Domain = 'focus' | 'study' | 'habits' | 'nutrition' | 'consistency'
const DOMAINS: { key: Domain; label: string; icon: typeof Timer }[] = [
  { key: 'focus', label: 'فوکوس', icon: Timer },
  { key: 'study', label: 'مطالعه', icon: BookOpen },
  { key: 'habits', label: 'عادت‌ها', icon: Target },
  { key: 'nutrition', label: 'تغذیه', icon: Leaf },
  { key: 'consistency', label: 'استمرار', icon: TrendingUp },
]

function fa(value: number): string { return value.toLocaleString('fa-IR', { maximumFractionDigits: 1 }) }

function Bars({ rows, field }: { rows: ActivityRow[]; field: 'xp' | 'focus_minutes' }) {
  const max = Math.max(...rows.map((row) => row[field]), 1)
  return <div className="bar-chart" dir="ltr" aria-label="نمودار روزانه">
    {rows.map((row) => <div key={row.date} className="bar-col" title={`${row.date}: ${row[field]}`}>
      <i style={{ height: `${Math.max(row[field] / max * 100, row[field] ? 4 : 0)}%` }} />
    </div>)}
  </div>
}

function comparisonValue(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return (current - previous) / Math.abs(previous) * 100
}

function currentDeltas(weekly: WeeklyReviewResponse): Record<string, number | null> {
  return {
    submitted: comparisonValue(weekly.current.submitted, weekly.previous.submitted),
    perfect: comparisonValue(weekly.current.perfect, weekly.previous.perfect),
    active_days: comparisonValue(weekly.current.active_days, weekly.previous.active_days),
    xp: comparisonValue(weekly.current.xp, weekly.previous.xp),
    focus_minutes: comparisonValue(weekly.current.focus_minutes, weekly.previous.focus_minutes),
  }
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="analytics-metric"><span>{label}</span><b>{value}</b></div>
}

export default function AnalyticsPage() {
  const [range, setRange] = useState<number>(30)
  const [domain, setDomain] = useState<Domain>('focus')
  const [days, setDays] = useState<ActivityRow[] | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null)
  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [nutrition, setNutrition] = useState<NutritionDay | null>(null)
  const [weekly, setWeekly] = useState<WeeklyReviewResponse | null>(null)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let active = true
    Promise.allSettled([
      getActivity(range), getAnalytics(range), getFocusHistory(100), getNutritionDay(), getWeeklyReview(),
    ]).then(([activityResult, analyticsResult, focusResult, nutritionResult, weeklyResult]) => {
      if (!active) return
      if (activityResult.status === 'fulfilled') setDays(activityResult.value.days ?? [])
      if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value)
      if (focusResult.status === 'fulfilled') setSessions(focusResult.value.sessions ?? [])
      if (nutritionResult.status === 'fulfilled') setNutrition(nutritionResult.value)
      if (weeklyResult.status === 'fulfilled') setWeekly(weeklyResult.value)
      if (activityResult.status === 'rejected' && analyticsResult.status === 'rejected') {
        setError('داده‌های تحلیلی در دسترس نیست.')
      }
    })
    return () => { active = false }
  }, [range, nonce])

  const studySessions = useMemo(() => sessions.filter((session) => session.mode === 'study'), [sessions])
  const testTotals = useMemo(() => studySessions.reduce((totals, session) => ({
    total: totals.total + (session.tests_total ?? 0),
    correct: totals.correct + (session.tests_correct ?? 0),
    wrong: totals.wrong + (session.tests_wrong ?? 0),
    unanswered: totals.unanswered + (session.tests_unanswered ?? 0),
  }), { total: 0, correct: 0, wrong: 0, unanswered: 0 }), [studySessions])
  const attempted = testTotals.correct + testTotals.wrong
  const insights = useMemo(() => {
    if (!days) return []
    const byWeekday: Record<number, number[]> = {}
    for (const row of days) {
      if (row.score <= 0) continue
      const weekday = (new Date(`${row.date}T00:00:00`).getDay() + 6) % 7
      ;(byWeekday[weekday] ||= []).push(row.score)
    }
    const averages = Object.entries(byWeekday)
      .map(([weekday, scores]) => ({ weekday: Number(weekday), avg: scores.reduce((sum, value) => sum + value, 0) / scores.length }))
      .filter((item) => item.avg > 0)
    if (averages.length < 3) return []
    const best = averages.sort((a, b) => b.avg - a.avg)[0]
    return [`بیشترین بهره‌وری شما در روزهای ${WEEKDAYS_FA[best.weekday]} بوده است.`]
  }, [days])

  function chooseRange(value: number) {
    setRange(value)
    setError('')
  }

  function retry() {
    setError('')
    setNonce((value) => value + 1)
  }

  const focusTotal = days?.reduce((sum, row) => sum + row.focus_minutes, 0) ?? 0
  const focusAverage = days?.length ? focusTotal / days.length : 0
  const bestFocusDay = days?.length ? Math.max(...days.map((row) => row.focus_minutes)) : 0
  const submittedDays = days?.filter((row) => row.submitted).length ?? 0
  const activeDays = days?.filter((row) => row.score > 0).length ?? 0
  const perfectDays = days?.filter((row) => row.perfect).length ?? 0
  const habitRates = analytics?.habits ?? []
  const nutritionTotals = nutrition?.totals
  const hasData = domain === 'nutrition' ? Boolean(nutritionTotals && Object.values(nutritionTotals).some((value) => value > 0))
    : domain === 'study' ? studySessions.length > 0
      : domain === 'habits' ? habitRates.length > 0
        : domain === 'consistency' ? Boolean(days?.some((row) => row.submitted || row.score > 0))
          : Boolean(days?.some((row) => row.focus_minutes > 0))

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">DIAGNOSTIC ANALYTICS</span><h1>چرا این‌طور <em>پیش می‌روم؟</em></h1><p className="page-sub">تحلیل‌ها از داده‌های ثبت‌شده می‌آیند؛ هیچ عدد ساختگی نمایش داده نمی‌شود.</p></div>
      <div className="range-tabs">{RANGES.map((value) => <button key={value} className={range === value ? 'active' : ''} onClick={() => chooseRange(value)}>{value === 365 ? 'یک سال' : `${value} روز`}</button>)}</div>
    </header>

    <nav className="range-tabs analytics-domains" aria-label="حوزه‌های تحلیل">{DOMAINS.map(({ key, label, icon: Icon }) => <button key={key} className={domain === key ? 'active' : ''} onClick={() => setDomain(key)}><Icon size={14} />{label}</button>)}</nav>

    {weekly && <section className="weekly-review-card glass">
      <span className="section-label">WEEKLY REVIEW · مقایسه با هفته قبل</span>
      <div className="wr-grid">{(() => {
        const deltas = currentDeltas(weekly)
        const labels: Record<keyof typeof deltas, string> = { submitted: 'تحویل', perfect: 'روز کامل', active_days: 'روز فعال', xp: 'امتیاز رشد', focus_minutes: 'تمرکز' }
        return (Object.keys(deltas) as (keyof typeof deltas)[]).map((field) => {
          const delta = deltas[field]
          if (delta == null || !Number.isFinite(delta)) return null
          return <div key={field} className={`wr-chip ${delta >= 0 ? 'up' : 'down'}`}><small>{labels[field]}</small><b>{delta >= 0 ? '+' : ''}{fa(delta)}٪</b></div>
        })
      })()}</div>
    </section>}

    {!days && !error && <div className="skeleton-view"><div className="skel skel-card tall" /></div>}
    {error && <div className="error-state"><CircleHelp size={25} /><b>تحلیل در دسترس نیست</b><p>{error}</p><button className="btn secondary" onClick={retry}>تلاش دوباره</button></div>}
    {days && !error && <section className="analytics-domain-panel">
      <div className="section-head"><div><span className="section-label">DOMAIN DIAGNOSTICS</span><h2>{DOMAINS.find((item) => item.key === domain)?.label}</h2></div><span className="progress-trend"><TrendingUp size={14} /> داده‌های ثبت‌شده</span></div>
      {!hasData ? <div className="empty-state compact"><CircleHelp size={23} /><b>برای این حوزه داده‌ای ثبت نشده</b><p>با ثبت فعالیت واقعی، این تحلیل به‌صورت خودکار تکمیل می‌شود.</p></div> : <>
        {domain === 'focus' && <><div className="analytics-metrics"><Metric label="مجموع تمرکز" value={`${fa(focusTotal)} دقیقه`} /><Metric label="میانگین روز" value={`${fa(focusAverage)} دقیقه`} /><Metric label="بهترین روز" value={`${fa(bestFocusDay)} دقیقه`} /><Metric label="تعداد روزهای ثبت‌شده" value={fa(days.filter((row) => row.focus_minutes > 0).length)} /></div><Bars rows={days.slice(-Math.min(range, 60))} field="focus_minutes" /></>}
        {domain === 'study' && <><div className="analytics-metrics"><Metric label="جلسه‌های مطالعه" value={fa(studySessions.length)} /><Metric label="تعداد تست" value={fa(testTotals.total)} /><Metric label="درست" value={fa(testTotals.correct)} /><Metric label="دقت" value={`${attempted ? fa(testTotals.correct / attempted * 100) : '۰'}٪`} /></div><div className="analytics-study-stats"><span>غلط: <b>{fa(testTotals.wrong)}</b></span><span>نزده: <b>{fa(testTotals.unanswered)}</b></span><span>حجم تمرکز: <b>{fa(studySessions.reduce((sum, session) => sum + (session.focus_seconds ?? session.minutes * 60) / 60, 0))} دقیقه</b></span></div></>}
        {domain === 'habits' && <><div className="analytics-metrics"><Metric label="میانگین نرخ تکمیل" value={`${fa(habitRates.length ? habitRates.reduce((sum, habit) => sum + habit.rate, 0) / habitRates.length : 0)}٪`} /><Metric label="بهترین عادت" value={analytics?.summary.best_habit ?? '—'} /><Metric label="نیازمند توجه" value={analytics?.summary.worst_habit ?? '—'} /><Metric label="تعداد عادت‌های دارای سابقه" value={fa(habitRates.length)} /></div><div className="habit-rate-list">{habitRates.map((habit) => <div key={habit.id}><span>{habit.name}</span><i><em style={{ width: `${habit.rate}%` }} /></i><b>{fa(habit.rate)}٪</b></div>)}</div></>}
        {domain === 'nutrition' && <><div className="analytics-metrics"><Metric label="کالری مصرف‌شده" value={nutrition ? fa(nutrition.totals.calories) : '—'} /><Metric label="پروتئین" value={nutrition ? `${fa(nutrition.totals.protein)} گرم` : '—'} /><Metric label="کربوهیدرات" value={nutrition ? `${fa(nutrition.totals.carbs)} گرم` : '—'} /><Metric label="چربی" value={nutrition ? `${fa(nutrition.totals.fat)} گرم` : '—'} /></div><p className="analytics-note">برای مشاهده روند وزن و دوره‌های قبلی، ثبت تاریخچه تغذیه در نسخه فعلی وجود ندارد؛ این صفحه عدد جایگزین نشان نمی‌دهد.</p></>}
        {domain === 'consistency' && <><div className="analytics-metrics"><Metric label="روزهای تحویل‌شده" value={fa(submittedDays)} /><Metric label="روزهای فعال" value={fa(activeDays)} /><Metric label="روزهای کامل" value={fa(perfectDays)} /><Metric label="نرخ تحویل" value={`${fa(days.length ? submittedDays / days.length * 100 : 0)}٪`} /></div><Bars rows={days.slice(-Math.min(range, 60))} field="xp" /></>}
        {insights.length > 0 && <ul className="insight-list">{insights.map((insight) => <li key={insight}>{insight}</li>)}</ul>}
      </>}
    </section>}
  </div>
}
