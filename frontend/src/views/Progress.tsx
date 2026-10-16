import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { CircleHelp, TrendingUp } from 'lucide-react'
import { getActivity, getAnalytics, getAchievements, getFocusHistory, getNutritionDay, getXPHistory, type ActivityRow, type AnalyticsResponse, type FocusSession, type NutritionDay, type XPEvent } from '../api'
import { Tabs } from '../components/ui/Tabs'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { StatBlock } from '../components/ui/StatBlock'
import { AreaChart } from '../components/ui/charts/area-chart'
import { Area } from '../components/ui/charts/area'
import { XAxis } from '../components/ui/charts/x-axis'
import { ListRow } from '../components/ui/ListRow'
import { SectionHeader } from '../components/ui/SectionHeader'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { ProgressBar } from '../components/ui/ProgressBar'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { PERSIAN_LATN, focusMinutes, formatNumber, isoDay, percentOf, shortDate, toFaDecimal as fa } from '../lib/format'
import type { View } from '../lib/nav'
import './Progress.css'

/** The diagnostic page lives behind the «تحلیل» tab — code-split like the route. */
const AnalyticsPage = lazy(() => import('./AnalyticsPage'))

type Domain = 'overview' | 'focus' | 'habits' | 'study' | 'nutrition' | 'consistency' | 'xp' | 'analytics'
/** The four series the Overview trend switcher offers (Section 9.3). */
type OverviewMetric = 'consistency' | 'focus' | 'habits' | 'study'
type Point = { date: string; label: string; value: number }

const DOMAINS: { key: Domain; label: string }[] = [
  { key: 'overview', label: 'نمای کلی' },
  { key: 'focus', label: 'فوکوس' },
  { key: 'habits', label: 'عادت‌ها' },
  { key: 'study', label: 'مطالعه' },
  { key: 'nutrition', label: 'تغذیه' },
  { key: 'consistency', label: 'استمرار' },
  { key: 'xp', label: 'XP و سطوح' },
  { key: 'analytics', label: 'تحلیل' },
]

function metricValue(domain: Domain, row: ActivityRow): number {
  if (domain === 'focus') return row.focus_minutes
  if (domain === 'habits') return percentOf(row.completed, row.total_habits)
  return row.score
}

function metricUnit(domain: Domain): string {
  if (domain === 'focus' || domain === 'study') return ' دقیقه'
  if (domain === 'nutrition') return ' کالری'
  if (domain === 'xp') return ' XP'
  if (domain === 'habits' || domain === 'consistency') return '%'
  return ''
}

function buildActivityPoints(domain: Domain, days: ActivityRow[]): Point[] {
  return days.map((row) => ({ date: row.date, label: shortDate(row.date), value: metricValue(domain, row) }))
}

function buildFocusPoints(sessions: FocusSession[]): Point[] {
  const grouped = new Map<string, number>()
  for (const session of sessions) {
    if (session.mode !== 'study') continue
    grouped.set(session.date, (grouped.get(session.date) ?? 0) + focusMinutes(session))
  }
  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, label: shortDate(date), value }))
}

function buildXpPoints(events: XPEvent[]): Point[] {
  const grouped = new Map<string, number>()
  for (const event of events) grouped.set(event.at.slice(0, 10), (grouped.get(event.at.slice(0, 10)) ?? 0) + event.amount)
  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, label: shortDate(date), value }))
}

/** Sum of the last 7 rows minus the 7 before them — a real period comparison. */
function periodDelta(days: ActivityRow[] | undefined, pick: (row: ActivityRow) => number): number {
  if (!days || days.length < 2) return 0
  const recent = days.slice(-7)
  const previous = days.slice(-14, -7)
  if (!previous.length) return 0
  const total = (rows: ActivityRow[]) => rows.reduce((sum, row) => sum + pick(row), 0)
  return Math.round(total(recent) - total(previous))
}

/** Same comparison for ratio metrics, where summing percentages is meaningless. */
function periodAvgDelta(days: ActivityRow[] | undefined, pick: (row: ActivityRow) => number,
                        keep?: (row: ActivityRow) => boolean): number {
  if (!days || days.length < 2) return 0
  const recent = days.slice(-7).filter((row) => !keep || keep(row))
  const previous = days.slice(-14, -7).filter((row) => !keep || keep(row))
  if (!recent.length || !previous.length) return 0
  const avg = (rows: ActivityRow[]) => rows.reduce((sum, row) => sum + pick(row), 0) / rows.length
  return Math.round((avg(recent) - avg(previous)) * 10) / 10
}

/** Sum over items whose timestamp falls in [from, to) — ISO strings compare lexicographically. */
/**
 * One honest sentence about the ۳۰-day direction, computed from the same day
 * rows the charts use. A page of five stat tiles makes the user do the
 * comparison themselves; this states it, and says nothing when there is no
 * data to compare — an empty window is not "steady".
 */
function trendNarrative(days: ActivityRow[] | undefined, totalFocus: number, habitRate: number): string {
  if (!days || days.length < 8) return ''
  const scored = days.filter((row) => row.score > 0)
  if (scored.length === 0) return ''

  const recent = days.slice(-7)
  const previous = days.slice(-14, -7)
  const avg = (rows: ActivityRow[]) =>
    rows.length === 0 ? 0 : rows.reduce((sum, row) => sum + row.score, 0) / rows.length
  const recentAvg = avg(recent)
  const previousAvg = avg(previous)
  const activeDays = days.filter((row) => row.score > 0).length

  if (previous.length === 0) {
    return totalFocus > 0
      ? `در 30 روز اخیر ${fa(activeDays)} روز امتیاز ثبت شده و ${fa(totalFocus)} دقیقه تمرکز داری. برای مقایسهٔ هفتگی به 14 روز داده نیاز است.`
      : `در 30 روز اخیر ${fa(activeDays)} روز امتیاز ثبت شده است.`
  }

  const diff = Math.round(recentAvg - previousAvg)
  const focusNote = totalFocus > 0 ? ` و در مجموع ${fa(totalFocus)} دقیقه تمرکز` : ''
  const habitNote = habitRate > 0 ? `؛ تکمیل عادت‌های امروز ${fa(habitRate)}% است` : ''

  if (diff > 0) {
    return `هفت روز اخیر بهتر از هفتهٔ قبل بوده: میانگین امتیاز روزانه از ${fa(Math.round(previousAvg))} به ${fa(Math.round(recentAvg))} رسیده${focusNote}${habitNote}.`
  }
  if (diff < 0) {
    return `هفت روز اخیر از هفتهٔ قبل ضعیف‌تر بوده: میانگین امتیاز روزانه از ${fa(Math.round(previousAvg))} به ${fa(Math.round(recentAvg))} رسیده${focusNote}${habitNote}.`
  }
  return `هفت روز اخیر با هفتهٔ قبل برابر است: میانگین امتیاز روزانه هر دو ${fa(Math.round(recentAvg))}${focusNote}${habitNote}.`
}

function windowSum<T extends { at?: string; date?: string }>(items: T[], from: string, to: string | undefined,
                                                              pick: (item: T) => number): number {
  const stamp = (item: T) => String(item.at ?? item.date ?? '')
  return items.filter((item) => stamp(item) >= from && (to === undefined || stamp(item) < to))
    .reduce((total, item) => total + pick(item), 0)
}

/** Empty-state shortcut has to leave the page — a CTA that only re-sets state is a dead button. */
const DOMAIN_CTA: Record<Domain, { view: View; label: string }> = {
  overview: { view: 'checklist', label: 'ثبت فعالیت امروز' },
  focus: { view: 'focus', label: 'شروع یک جلسه Focus' },
  habits: { view: 'habits', label: 'ثبت عادت امروز' },
  study: { view: 'focus', label: 'شروع یک جلسه Focus' },
  nutrition: { view: 'calories', label: 'ثبت وعده غذایی' },
  consistency: { view: 'checklist', label: 'ثبت فعالیت امروز' },
  xp: { view: 'focus', label: 'شروع یک جلسه Focus' },
  analytics: { view: 'checklist', label: 'ثبت فعالیت امروز' },
}

/** Window the "current value" number describes, so Change and Current never read as the same period. */
const DOMAIN_WINDOW: Record<Domain, string> = {
  overview: 'امروز',
  focus: '7 روز اخیر',
  habits: 'امروز',
  study: '7 روز اخیر',
  nutrition: 'امروز',
  consistency: 'امروز',
  xp: '7 روز اخیر',
  analytics: '30 روز اخیر',
}

/** Nutrition has no server-side yesterday to compare against — don't claim a weekly change. */
const HAS_WEEK_COMPARISON: Record<Domain, boolean> = {
  overview: true, focus: true, habits: true, study: true,
  nutrition: false, consistency: true, xp: true, analytics: true,
}

export default function Progress({ onNavigate }: { onNavigate?: (view: View) => void } = {}) {
  const [domain, setDomain] = useState<Domain>('overview')
  const [overviewMetric, setOverviewMetric] = useState<OverviewMetric>('consistency')
  const [activity, setActivity] = useState<{ days: ActivityRow[] } | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null)
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([])
  const [nutrition, setNutrition] = useState<NutritionDay | null>(null)
  const [xp, setXp] = useState<{ events: XPEvent[]; total: number } | null>(null)
  const [achievementCount, setAchievementCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Stable day keys so period deltas stay pure during render.
  const [weekAgoKey] = useState(() => isoDay(new Date(Date.now() - 7 * 86400000)))
  const [twoWeeksAgoKey] = useState(() => isoDay(new Date(Date.now() - 14 * 86400000)))
  // Current → Trend → Change → History must all describe ONE metric (Section
  // 9.3). On Overview that metric is whatever the switcher picks, so the panel
  // never shows a "current value" from a different series than its chart.
  // «تحلیل» early-returns AnalyticsPage, so its hooks stay on overview values.
  const active: Domain = domain === 'overview' || domain === 'analytics' ? overviewMetric : domain

  useEffect(() => {
    Promise.allSettled([getActivity(30), getAnalytics(30), getFocusHistory(100), getNutritionDay(), getXPHistory(100), getAchievements()]).then(([activityResult, analyticsResult, focusResult, nutritionResult, xpResult, achievementResult]) => {
      if (activityResult.status === 'fulfilled') setActivity(activityResult.value)
      if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value)
      if (focusResult.status === 'fulfilled') setFocusSessions(focusResult.value.sessions)
      if (nutritionResult.status === 'fulfilled') setNutrition(nutritionResult.value)
      if (xpResult.status === 'fulfilled') setXp(xpResult.value)
      if (achievementResult.status === 'fulfilled') setAchievementCount(achievementResult.value.unlocked_count)
      if ([activityResult, analyticsResult, focusResult, nutritionResult, xpResult, achievementResult].every((result) => result.status === 'rejected')) setError('داده‌های تحلیلی در دسترس نیست.')
    }).finally(() => setLoading(false))
  }, [])

  const days = activity?.days
  const points = useMemo<Point[]>(() => {
    if (active === 'xp') return xp ? buildXpPoints(xp.events) : []
    if (active === 'nutrition') {
      if (!nutrition) return []
      return nutrition.totals.calories > 0 ? [{ date: nutrition.date, label: shortDate(nutrition.date), value: nutrition.totals.calories }] : []
    }
    if (active === 'study') return buildFocusPoints(focusSessions)
    return days ? buildActivityPoints(active, days) : []
  }, [days, active, focusSessions, nutrition, xp])

  const latest = days?.at(-1)
  const totalFocus = days?.reduce((sum, row) => sum + row.focus_minutes, 0) ?? 0
  const habitRate = latest ? percentOf(latest.completed, latest.total_habits) : 0
  const studySessions = useMemo(() => focusSessions.filter((session) => session.mode === 'study'
    && session.status !== 'active' && session.status !== 'paused'), [focusSessions])

  // Derived-per-render values (habitRate) stay out of the dependency list: the
  // React Compiler refuses to memoize when a dep is recomputed each render.
  const currentValue = useMemo(() => {
    const today = days?.at(-1)
    switch (active) {
      case 'focus': return (days ?? []).slice(-7).reduce((sum, row) => sum + row.focus_minutes, 0)
      case 'habits': return today ? percentOf(today.completed, today.total_habits) : 0
      case 'study': return windowSum(studySessions, weekAgoKey, undefined, focusMinutes)
      case 'nutrition': return nutrition?.totals.calories ?? 0
      case 'xp': return xp ? windowSum(xp.events, weekAgoKey, undefined, (event) => event.amount) : 0
      default: return today?.score ?? 0
    }
  }, [active, days, studySessions, weekAgoKey, nutrition, xp])

  const delta = useMemo(() => {
    switch (active) {
      case 'focus': return periodDelta(days, (row) => row.focus_minutes)
      case 'habits': return periodAvgDelta(days, (row) => percentOf(row.completed, row.total_habits),
        (row) => row.total_habits > 0)
      case 'consistency': return periodAvgDelta(days, (row) => row.score)
      case 'study': return windowSum(studySessions, weekAgoKey, undefined, focusMinutes)
        - windowSum(studySessions, twoWeeksAgoKey, weekAgoKey, focusMinutes)
      case 'xp': return xp
        ? windowSum(xp.events, weekAgoKey, undefined, (event) => event.amount)
          - windowSum(xp.events, twoWeeksAgoKey, weekAgoKey, (event) => event.amount)
        : 0
      default: return 0
    }
  }, [active, days, studySessions, weekAgoKey, twoWeeksAgoKey, xp])

  const history = useMemo(() => {
    switch (active) {
      case 'focus':
      case 'study': {
        const studyOnly = active === 'study'
        return focusSessions
          .filter((session) => !studyOnly || session.mode === 'study')
          .filter((session) => session.status !== 'active' && session.status !== 'paused')
          .map((session) => ({
            id: session.id,
            title: session.session_name || session.label || 'جلسه فوکوس',
            subtitle: `${shortDate(session.date)} · ${session.subject || 'بدون موضوع'}`,
            meta: `${fa(focusMinutes(session))} دقیقه`,
          }))
      }
      case 'xp':
        return (xp?.events ?? []).map((event) => ({
          id: event.id,
          title: event.reason,
          subtitle: new Date(event.at).toLocaleDateString(PERSIAN_LATN),
          meta: `${event.amount >= 0 ? '+' : '−'}${fa(Math.abs(event.amount))} XP`,
        }))
      case 'nutrition':
        return Object.values(nutrition?.meals ?? {}).flatMap((meal) => meal.entries.map((entry) => ({
          id: entry.id,
          title: entry.food_name,
          subtitle: meal.label,
          meta: `${fa(entry.calories)} کالری`,
        })))
      default:
        return (days ?? []).filter((row) => row.score > 0).slice(-20).reverse().map((row) => ({
          id: row.date,
          title: shortDate(row.date),
          subtitle: `${fa(row.completed)} / ${fa(row.total_habits)} عادت · ${fa(row.focus_minutes)} دقیقه فوکوس`,
          meta: `${fa(row.score)}%`,
        }))
    }
  }, [active, focusSessions, xp, nutrition, days])

  // Before the loading/error returns: a hook after them would run
  // conditionally.
  const narrative = useMemo(
    () => trendNarrative(days, totalFocus, habitRate),
    // days/totalFocus/habitRate are derived per render, which is exactly what
    // the existing memoization policy in this file already accepts.
    // eslint-disable-next-line react-hooks/preserve-manual-memoization
    [days, totalFocus, habitRate],
  )

  if (loading) return <div className="progress-page"><PageSkeleton title cards={3} /></div>
  if (error) return <ErrorState title="تحلیل در دسترس نیست" message={error} icon={<CircleHelp size={24} />}
    action={<Button variant="primary" onClick={() => window.location.reload()}>تلاش دوباره</Button>} />

  const domainLabel = DOMAINS.find((item) => item.key === domain)?.label ?? ''
  const hasPoints = points.some((point) => point.value !== 0)

  return <div className="page-view progress-page">
    <header className="page-header">
      <div><span className="section-label">PROGRESS SYSTEM</span><h1>پیشرفت <em>واقعی</em></h1><p className="page-sub">هر عدد از داده‌های ثبت‌شده‌ی خودت می‌آید؛ خلاصه‌ای برای تصمیم امروز.</p></div>
    </header>

    <Tabs
      label="حوزه‌های پیشرفت"
      value={domain}
      onChange={setDomain}
      tabs={DOMAINS.map(({ key, label }) => ({ value: key, label }))}
    />

    {domain === 'overview' && <section className="progress-overview">
      {narrative && <p className="progress-narrative">{narrative}</p>}
      <div className="progress-stat-row">
        <StatBlock label="امتیاز رشد (XP)" value={fa(xp?.total ?? 0)} delta={periodDelta(days, (row) => row.xp)} />
        <StatBlock label="سطح" value={latest ? fa(latest.level) : null} hint={latest ? `امتیاز امروز ${fa(latest.score)}%` : undefined} />
        <StatBlock label="استریک" value={`${fa(analytics?.summary?.active_streak ?? 0)} روز`} hint={achievementCount ? `${fa(achievementCount)} دستاورد باز شده` : undefined} />
        <StatBlock label="فوکوس 30 روز" value={`${fa(totalFocus)} دقیقه`} delta={periodDelta(days, (row) => row.focus_minutes)} />
        <StatBlock label="تکمیل عادت‌ها" value={`${fa(habitRate)}%`} delta={periodAvgDelta(days, (row) => percentOf(row.completed, row.total_habits), (row) => row.total_habits > 0)} />
      </div>
    </section>}

    {/* Analytics is not a top-level destination — it is this page's «تحلیل»
        tab, rendered under the same header and tab bar so the way back is
        always visible. */}
    {domain === 'analytics'
      ? <Suspense fallback={<Skeleton height="260px" />}><AnalyticsPage embedded /></Suspense>
      : <section className="progress-domain-panel">
      <SectionHeader kicker="DOMAIN TREND" title={domainLabel} action={
        domain === 'overview'
          ? <SegmentedControl<OverviewMetric>
              label="معیار نمودار"
              value={overviewMetric}
              onChange={setOverviewMetric}
              options={[
                { value: 'consistency', label: 'استمرار' },
                { value: 'focus', label: 'فوکوس' },
                { value: 'habits', label: 'عادت‌ها' },
                { value: 'study', label: 'مطالعه' },
              ]}
              className="progress-metric-switch"
            />
          : <span className="progress-trend"><TrendingUp size={14} /> داده‌های ثبت‌شده</span>
      } />

      {/* Current → Trend → Change → History (Section 9.3 template). On wide
          screens the trend and its history sit side by side, so the space to
          the right of the chart carries the record list instead of sitting
          empty. */}
      <div className="progress-domain-body">
        <div className="progress-domain-main">
          <div className="progress-metric-head">
            <StatBlock label="مقدار فعلی" value={`${fa(currentValue)}${metricUnit(active)}`} delta={delta}
              hint={DOMAIN_WINDOW[active]} />
          </div>

          {hasPoints
            ? <div className="bklit-chart progress-trend-chart">
                <AreaChart data={points} xDataKey="date" dateLabels={points.map((point) => point.label)} animationDuration={900}
                  margin={{ top: 24, right: 16, bottom: 24, left: 16 }} style={{ height: 200 }}>
                  <Area dataKey="value" />
                  <XAxis />
                </AreaChart>
              </div>
            : <EmptyState
              title={`${domainLabel} هنوز شروع نشده`}
              description="وقتی اولین داده‌ی واقعی این حوزه ثبت شود، روند و تاریخچه‌اش اینجا ساخته می‌شود."
              action={<Button variant="primary" onClick={() => onNavigate?.(DOMAIN_CTA[active].view)}>
                {DOMAIN_CTA[active].label}
              </Button>}
            />}

          {hasPoints && <div className="progress-change-row">
            <ProgressBar label="پیشرفت همین حوزه نسبت به بیشترین مقدار بازه" value={(() => {
              const max = Math.max(...points.map((point) => point.value), 1)
              return percentOf(currentValue, max)
            })()} showValue />
            {HAS_WEEK_COMPARISON[active] && <span className="progress-delta-note">
              {delta === 0 ? 'تغییری نسبت به هفته قبل ثبت نشده' : `${delta > 0 ? 'رشد' : 'کاهش'} ${formatNumber(Math.abs(delta))} ${metricUnit(active).trim()} نسبت به هفته قبل`}
            </span>}
          </div>}
        </div>

        {history.length > 0 && <aside className="progress-domain-side">
          <h3 className="progress-history-title">تاریخچه <span>{fa(history.length)}</span></h3>
          <ul className="progress-history-list">
            {history.slice(0, 25).map((row) => <li key={row.id}><ListRow title={row.title} subtitle={row.subtitle} meta={row.meta} /></li>)}
          </ul>
        </aside>}
      </div>
    </section>}

    {domain === 'xp' && xp && xp.events.length === 0 && <EmptyState title="هنوز رویداد XP ثبت نشده" description="هر امتیاز از یک رویداد مشخص می‌آید؛ با ثبت اولین فوکوس یا عادت اینجا ساخته می‌شود." />}
  </div>
}
