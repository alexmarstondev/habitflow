import { useEffect, useMemo, useState } from 'react'
import { BookOpen, CircleHelp, Leaf, Target, Timer, TrendingUp } from 'lucide-react'
import {
  getActivity, getAnalytics, getFocusHistoryRange, getNutritionSummary, getWeeklyReview,
  type ActivityRow, type AnalyticsResponse, type FocusSession, type NutritionRangeSummary, type WeeklyReviewResponse,
} from '../api'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Tabs } from '../components/ui/Tabs'
import { StatBlock } from '../components/ui/StatBlock'
import { ChartLine } from '../components/ui/ChartLine'
import { ProgressBar } from '../components/ui/ProgressBar'
import { StreakStrip } from '../components/ui/StreakStrip'
import { SectionHeader } from '../components/ui/SectionHeader'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { PageTransition } from '../components/ui/PageTransition'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { toFaDigits } from '../lib/format'

const RANGES = [7, 30, 90, 365] as const
const WEEKDAYS_FA = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']
type Domain = 'focus' | 'study' | 'habits' | 'nutrition' | 'consistency'
const DOMAINS: { key: Domain; label: string; icon: typeof Timer }[] = [
  { key: 'focus', label: 'فوکوس', icon: Timer },
  { key: 'study', label: 'مطالعه', icon: BookOpen },
  { key: 'habits', label: 'عادت‌ها', icon: Target },
  { key: 'nutrition', label: 'تغذیه', icon: Leaf },
  { key: 'consistency', label: 'استمرار', icon: TrendingUp },
]

function fa(value: number): string { return toFaDigits(Number(value.toFixed(1))) }

/** Local YYYY-MM-DD key (offset by whole days) for range-scoped fetches. */
function dayKey(offsetDays = 0): string {
  const day = new Date()
  day.setDate(day.getDate() + offsetDays)
  const month = String(day.getMonth() + 1).padStart(2, '0')
  const date = String(day.getDate()).padStart(2, '0')
  return `${day.getFullYear()}-${month}-${date}`
}

function shortDate(value: string): string {
  return new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' }).format(new Date(`${value}T00:00:00`))
}
function persianDate(value: string): string {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long', day: 'numeric' }).format(new Date(`${value}T12:00:00`))
}

function sessionMinutes(session: FocusSession): number {
  if (session.actual_seconds != null) return session.actual_seconds / 60
  if (session.focus_seconds != null) return session.focus_seconds / 60
  return session.minutes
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

/**
 * `embedded` drops the page title (the host — Progress's «تحلیل» tab — owns the
 * header) but keeps the range switcher, tabs and every chart untouched.
 */
export default function AnalyticsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [range, setRange] = useState<number>(30)
  const [domain, setDomain] = useState<Domain>('focus')
  const [days, setDays] = useState<ActivityRow[] | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null)
  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [nutrition, setNutrition] = useState<NutritionRangeSummary | null>(null)
  const [weekly, setWeekly] = useState<WeeklyReviewResponse | null>(null)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let active = true
    Promise.allSettled([
      getActivity(range), getAnalytics(range), getFocusHistoryRange(100, dayKey(-(range - 1))), getNutritionSummary(range), getWeeklyReview(),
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

  const finished = useMemo(
    () => sessions.filter((session) => session.status !== 'active' && session.status !== 'paused'),
    [sessions],
  )
  const studySessions = useMemo(() => finished.filter((session) => session.mode === 'study'), [finished])

  const focusStats = useMemo(() => {
    const total = finished.reduce((sum, session) => sum + sessionMinutes(session), 0)
    const count = finished.length
    const byWeekday = new Map<number, number>()
    const byHour = new Map<number, number>()
    let planned = 0
    let actual = 0
    for (const session of finished) {
      const started = session.started_at ? new Date(session.started_at) : null
      if (started && !Number.isNaN(started.getTime())) {
        const weekday = (started.getDay() + 1) % 7   // Saturday-first, matching the Persian week
        byWeekday.set(weekday, (byWeekday.get(weekday) ?? 0) + sessionMinutes(session))
        byHour.set(started.getHours(), (byHour.get(started.getHours()) ?? 0) + sessionMinutes(session))
      }
      planned += session.planned_duration ?? session.target_minutes ?? session.minutes
      actual += sessionMinutes(session)
    }
    const top = (map: Map<number, number>) => {
      let best: { key: number; value: number } | null = null
      for (const [key, value] of map) if (!best || value > best.value) best = { key, value }
      return best
    }
    return {
      total,
      count,
      average: count ? total / count : 0,
      bestWeekday: top(byWeekday),
      bestHour: top(byHour),
      planned,
      actual,
    }
  }, [finished])

  const testTotals = useMemo(() => studySessions.reduce((totals, session) => ({
    total: totals.total + (session.tests_total ?? 0),
    correct: totals.correct + (session.tests_correct ?? 0),
    wrong: totals.wrong + (session.tests_wrong ?? 0),
    unanswered: totals.unanswered + (session.tests_unanswered ?? 0),
  }), { total: 0, correct: 0, wrong: 0, unanswered: 0 }), [studySessions])
  const attempted = testTotals.correct + testTotals.wrong

  /** Daily accuracy series for the Study tab — real TestResult rows only. */
  const accuracyTrend = useMemo(() => {
    const byDay = new Map<string, { correct: number; wrong: number }>()
    for (const session of studySessions) {
      if (!session.tests_total) continue
      const entry = byDay.get(session.date) ?? { correct: 0, wrong: 0 }
      entry.correct += session.tests_correct ?? 0
      entry.wrong += session.tests_wrong ?? 0
      byDay.set(session.date, entry)
    }
    return [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, entry]) => ({
        label: shortDate(date),
        value: entry.correct + entry.wrong > 0 ? Math.round(entry.correct / (entry.correct + entry.wrong) * 1000) / 10 : 0,
      }))
  }, [studySessions])

  const habitRates = analytics?.habits ?? []
  const currentStreak = habitRates.reduce((max, habit) => Math.max(max, habit.streak_current ?? 0), 0)
  const bestStreak = habitRates.reduce((max, habit) => Math.max(max, habit.streak_best ?? 0), 0)
  const submittedDays = days?.filter((row) => row.submitted).length ?? 0
  const activeDays = days?.filter((row) => row.score > 0).length ?? 0
  const perfectDays = days?.filter((row) => row.perfect).length ?? 0

  const insights = useMemo(() => {
    if (!days) return []
    if (focusStats.bestHour && focusStats.bestHour.value > 0) {
      return [`بیشترین تمرکز تو در ساعت ${fa(focusStats.bestHour.key)} ثبت شده است.`]
    }
    return []
  }, [days, focusStats.bestHour])

  const hasData = domain === 'nutrition' ? (nutrition?.logged_days ?? 0) > 0
    : domain === 'study' ? studySessions.length > 0
      : domain === 'habits' ? habitRates.length > 0
        : domain === 'consistency' ? Boolean(days?.some((row) => row.submitted || row.score > 0))
          : finished.length > 0

  return <PageTransition pageKey={`analytics-${domain}`}>
    <div className="page-view">
      <header className="page-header">
        {!embedded && <div><span className="section-label">DIAGNOSTIC ANALYTICS</span><h1>چرا این‌طور <em>پیش می‌روم؟</em></h1><p className="page-sub">تحلیل‌ها از داده‌های ثبت‌شده می‌آیند؛ هیچ عدد ساختگی نمایش داده نمی‌شود.</p></div>}
        <SegmentedControl label="بازه" value={String(range)} onChange={(next) => setRange(Number(next))}
          options={RANGES.map((value) => ({ value: String(value), label: value === 365 ? 'یک سال' : `${toFaDigits(value)} روز` }))} />
      </header>

      <Tabs label="حوزه‌های تحلیل" value={domain} onChange={setDomain}
        tabs={DOMAINS.map(({ key, label }) => ({ value: key, label }))} />

      {weekly && <section className="weekly-review-card glass">
        <span className="section-label">WEEKLY REVIEW · مقایسه با هفته قبل</span>
        <div className="wr-grid">{(() => {
          const deltas = currentDeltas(weekly)
          const labels: Record<keyof typeof deltas, string> = { submitted: 'تحویل', perfect: 'روز کامل', active_days: 'روز فعال', xp: 'امتیاز رشد', focus_minutes: 'تمرکز' }
          return (Object.keys(deltas) as (keyof typeof deltas)[]).map((field) => {
            const delta = deltas[field]
            if (delta == null || !Number.isFinite(delta)) return null
            return <StatBlock key={field} label={labels[field]} value={`${delta >= 0 ? '+' : '−'}${fa(Math.abs(delta))}٪`}
              delta={delta > 0 ? 1 : delta < 0 ? -1 : undefined} />
          })
        })()}</div>
      </section>}

      {!days && !error && <Skeleton height="220px" />}
      {error && <ErrorState title="تحلیل در دسترس نیست" message={error} icon={<CircleHelp size={25} />}
        action={<Button variant="primary" onClick={() => { setError(''); setNonce((value) => value + 1) }}>تلاش دوباره</Button>} />}
      {days && !error && <section className="analytics-domain-panel">
        <SectionHeader kicker="DOMAIN DIAGNOSTICS" title={DOMAINS.find((item) => item.key === domain)?.label ?? ''}
          action={<span className="progress-trend"><TrendingUp size={14} /> داده‌های ثبت‌شده</span>} />

        {!hasData ? <EmptyState title="برای این حوزه داده‌ای ثبت نشده" description="با ثبت فعالیت واقعی، این تحلیل به‌صورت خودکار تکمیل می‌شود." />
          : <>
            {domain === 'focus' && <>
              <div className="analytics-metrics">
                <StatBlock label="مجموع تمرکز" value={`${fa(focusStats.total)} دقیقه`} />
                <StatBlock label="تعداد جلسه" value={fa(focusStats.count)} />
                <StatBlock label="میانگین هر جلسه" value={`${fa(focusStats.average)} دقیقه`} />
                <StatBlock label="بهترین روز هفته" value={focusStats.bestWeekday ? WEEKDAYS_FA[focusStats.bestWeekday.key] : '—'} />
                <StatBlock label="بهترین ساعت" value={focusStats.bestHour ? `${fa(focusStats.bestHour.key)}:۰۰` : '—'} />
              </div>
              <ChartLine variant="bar" data={(days ?? []).slice(-Math.min(range, 60)).map((row) => ({ label: shortDate(row.date), value: row.focus_minutes }))} unit=" دقیقه" height={180} />
              <h3 className="analytics-subhead">برنامه‌ریزی‌شده در برابر واقعی</h3>
              <div className="analytics-metrics analytics-metrics--pair">
                <StatBlock label="برنامه‌ریزی‌شده" value={`${fa(Math.round(focusStats.planned))} دقیقه`} />
                <StatBlock label="واقعی" value={`${fa(Math.round(focusStats.actual))} دقیقه`} />
              </div>
              <ChartLine variant="bar" data={[
                { label: 'برنامه', value: Math.round(focusStats.planned) },
                { label: 'واقعی', value: Math.round(focusStats.actual) },
              ]} unit=" دقیقه" height={160} />
            </>}

            {domain === 'study' && <>
              <div className="analytics-metrics">
                <StatBlock label="جلسه‌های مطالعه" value={fa(studySessions.length)} />
                <StatBlock label="تعداد تست" value={fa(testTotals.total)} />
                <StatBlock label="درست" value={fa(testTotals.correct)} />
                <StatBlock label="غلط" value={fa(testTotals.wrong)} />
                <StatBlock label="نزده" value={fa(testTotals.unanswered)} />
                <StatBlock label="دقت" value={attempted ? `${fa(testTotals.correct / attempted * 100)}٪` : '—'} />
                <StatBlock label="حجم تمرکز" value={`${fa(studySessions.reduce((sum, session) => sum + sessionMinutes(session), 0))} دقیقه`} />
              </div>
              {accuracyTrend.length > 0 && <><h3 className="analytics-subhead">روند دقت تست</h3>
                <ChartLine data={accuracyTrend} unit="٪" height={170} /></>}
            </>}

            {domain === 'habits' && <>
              <div className="analytics-metrics">
                <StatBlock label="میانگین نرخ تکمیل" value={`${fa(habitRates.length ? habitRates.reduce((sum, habit) => sum + habit.rate, 0) / habitRates.length : 0)}٪`} />
                <StatBlock label="استریک فعلی" value={`${fa(currentStreak)} روز`} hint="در میان همه عادت‌ها" />
                <StatBlock label="بهترین استریک" value={`${fa(bestStreak)} روز`} hint="در میان همه عادت‌ها" />
                <StatBlock label="بهترین عادت" value={analytics?.summary.best_habit ?? '—'} />
                <StatBlock label="نیازمند توجه" value={analytics?.summary.worst_habit ?? '—'} />
                <StatBlock label="عادت‌های دارای سابقه" value={fa(habitRates.length)} />
              </div>
              <h3 className="analytics-subhead">نقشه ثبات ۱۴ روز اخیر</h3>
              <StreakStrip days={(days ?? []).slice(-14).map((row) => ({ date: row.date, active: row.completed > 0 }))} />
              <div className="habit-rate-list">{habitRates.map((habit) => <ProgressBar key={habit.id} label={habit.name} value={habit.rate} showValue />)}</div>
            </>}

            {domain === 'nutrition' && nutrition && <>
              <div className="analytics-metrics">
                <StatBlock label="روزهای ثبت‌شده" value={fa(nutrition.logged_days)} />
                <StatBlock label="پایبندی به هدف" value={`${fa(nutrition.adherence_pct)}٪`} hint={`${fa(nutrition.within_target_days)} روز داخل بازه ±۱۰٪`} />
                <StatBlock label="میانگین کالری" value={fa(nutrition.avg_calories)} />
                <StatBlock label="میانگین پروتئین" value={`${fa(nutrition.avg_protein)} گرم`} />
              </div>
              <ChartLine variant="bar" data={nutrition.days.slice(-Math.min(range, 60)).map((day) => ({ label: persianDate(day.date), value: day.totals.calories }))} unit=" کالری" height={180} />
              <p className="analytics-note">ثبت روند وزن در این نسخه وجود ندارد؛ به‌جای عدد ساختگی، این بخش نمایش داده نمی‌شود.</p>
            </>}

            {domain === 'consistency' && <>
              <div className="analytics-metrics">
                <StatBlock label="روزهای تحویل‌شده" value={fa(submittedDays)} />
                <StatBlock label="روزهای فعال" value={fa(activeDays)} />
                <StatBlock label="روزهای کامل" value={fa(perfectDays)} />
                <StatBlock label="نرخ تحویل" value={`${fa(days && days.length ? submittedDays / days.length * 100 : 0)}٪`} />
              </div>
              <ChartLine data={(days ?? []).slice(-Math.min(range, 60)).map((row) => ({ label: shortDate(row.date), value: row.xp }))} unit=" XP" height={180} />
            </>}

            {insights.length > 0 && <ul className="insight-list">{insights.map((insight) => <li key={insight}>{insight}</li>)}</ul>}
          </>}
      </section>}
    </div>
  </PageTransition>
}
