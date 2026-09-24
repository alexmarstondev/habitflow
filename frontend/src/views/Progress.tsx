import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, CircleHelp, Focus, HeartPulse, Leaf, Sparkles, Target, TrendingUp, Trophy, Zap } from 'lucide-react'
import { getActivity, getAnalytics, getAchievements, getNutritionDay, getXPHistory, type ActivityRow, type AnalyticsResponse, type NutritionDay, type XPEvent } from '../api'
import './Progress.css'

type Domain = 'overview' | 'focus' | 'habits' | 'consistency' | 'study' | 'health' | 'nutrition' | 'xp'
type Point = { date: string; value: number; label: string }

const DOMAINS: { key: Domain; label: string; icon: typeof Activity }[] = [
  { key: 'overview', label: 'نمای کلی', icon: BarChart3 },
  { key: 'focus', label: 'فوکوس', icon: Focus },
  { key: 'habits', label: 'عادت‌ها', icon: Target },
  { key: 'consistency', label: 'استمرار', icon: Activity },
  { key: 'study', label: 'مطالعه', icon: BarChart3 },
  { key: 'health', label: 'سلامت', icon: HeartPulse },
  { key: 'nutrition', label: 'تغذیه', icon: Leaf },
  { key: 'xp', label: 'XP و سطوح', icon: Trophy },
]

function fa(value: number): string { return value.toLocaleString('fa-IR', { maximumFractionDigits: 1 }) }
function dateLabel(value: string): string { return new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' }).format(new Date(`${value}T00:00:00`)) }

function metricValue(domain: Domain, row: ActivityRow): number {
  if (domain === 'focus') return row.focus_minutes
  if (domain === 'habits') return row.total_habits ? Math.round(row.completed / row.total_habits * 100) : 0
  if (domain === 'consistency') return row.score
  return row.score
}

function metricUnit(domain: Domain): string {
  if (domain === 'focus') return 'دقیقه'
  if (domain === 'habits' || domain === 'consistency') return 'امتیاز'
  return ''
}

function buildActivityPoints(domain: Domain, days: ActivityRow[]): Point[] {
  return days.map((row) => ({ date: row.date, value: metricValue(domain, row), label: `${dateLabel(row.date)} · ${fa(metricValue(domain, row))} ${metricUnit(domain)}` }))
}

function buildXpPoints(events: XPEvent[]): Point[] {
  const grouped = new Map<string, number>()
  for (const event of events) grouped.set(event.at.slice(0, 10), (grouped.get(event.at.slice(0, 10)) ?? 0) + event.amount)
  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value, label: `${dateLabel(date)} · ${value >= 0 ? '+' : ''}${fa(value)} XP` }))
}

function Chart({ points, domain, analyticsOpen }: { points: Point[]; domain: Domain; analyticsOpen: boolean }) {
  const [active, setActive] = useState<number | null>(null)
  const width = 720
  const height = 220
  const padX = 28
  const padY = 24
  const values = points.map((point) => point.value)
  const min = Math.min(0, ...values)
  const max = Math.max(1, ...values)
  const range = max - min || 1
  const coords = points.map((point, index) => ({
    x: padX + (points.length <= 1 ? (width - padX * 2) / 2 : index * (width - padX * 2) / (points.length - 1)),
    y: height - padY - ((point.value - min) / range) * (height - padY * 2),
  }))
  const line = coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  const area = coords.length ? `${line} L ${coords.at(-1)?.x} ${height - padY} L ${coords[0]?.x} ${height - padY} Z` : ''

  if (!points.length) return <div className="progress-chart-empty"><CircleHelp size={24} /><b>برای این حوزه داده‌ای ثبت نشده</b><p>وقتی فعالیت واقعی ثبت شود، روند آن اینجا دیده می‌شود.</p></div>

  const current = active == null ? coords.length - 1 : active
  return <div className={`progress-chart ${analyticsOpen ? 'is-open' : ''}`}>
    <div className="progress-chart-head"><div><span className="section-label">LAST 30 DAYS</span><b>{points.length} نقطه داده واقعی</b></div><span className="chart-current">{fa(points[current]?.value ?? 0)} {metricUnit(domain)}</span></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`روند ${DOMAINS.find((item) => item.key === domain)?.label}`}>
      <defs><linearGradient id={`progress-fill-${domain}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".22" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
      {[0, 1, 2].map((row) => <line key={row} x1={padX} x2={width - padX} y1={padY + row * (height - padY * 2) / 2} y2={padY + row * (height - padY * 2) / 2} className="chart-grid-line" />)}
      {area && <path d={area} fill={`url(#progress-fill-${domain})`} />}
      <path d={line} className="chart-line" />
      {coords.map((point, index) => <circle key={points[index].date} cx={point.x} cy={point.y} r={index === current ? 5 : 3.5} className={`chart-point ${index === current ? 'active' : ''}`} onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} tabIndex={0} aria-label={points[index].label} />)}
    </svg>
    <div className="chart-axis"><span>{dateLabel(points[0].date)}</span><span>{dateLabel(points.at(-1)?.date ?? points[0].date)}</span></div>
    <div className="chart-focus-label">{points[current]?.label}</div>
  </div>
}

export default function Progress() {
  const [domain, setDomain] = useState<Domain>('overview')
  const [activity, setActivity] = useState<{ days: ActivityRow[] } | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null)
  const [nutrition, setNutrition] = useState<NutritionDay | null>(null)
  const [xp, setXp] = useState<{ events: XPEvent[]; total: number } | null>(null)
  const [achievementCount, setAchievementCount] = useState<number | null>(null)
  const [analyticsOpen, setAnalyticsOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.allSettled([getActivity(30), getAnalytics(30), getNutritionDay(), getXPHistory(100), getAchievements()]).then(([activityResult, analyticsResult, nutritionResult, xpResult, achievementResult]) => {
      if (activityResult.status === 'fulfilled') setActivity(activityResult.value)
      if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value)
      if (nutritionResult.status === 'fulfilled') setNutrition(nutritionResult.value)
      if (xpResult.status === 'fulfilled') setXp(xpResult.value)
      if (achievementResult.status === 'fulfilled') setAchievementCount(achievementResult.value.unlocked_count)
      if ([activityResult, analyticsResult, nutritionResult, xpResult, achievementResult].every((result) => result.status === 'rejected')) setError('داده‌های تحلیلی در دسترس نیست.')
    }).finally(() => setLoading(false))
  }, [])

  const points = useMemo(() => {
    if (domain === 'xp') return xp ? buildXpPoints(xp.events) : []
    if (domain === 'nutrition') return nutrition?.meals ? nutrition.totals.calories > 0 ? [{ date: nutrition.date, value: nutrition.totals.calories, label: `${dateLabel(nutrition.date)} · ${fa(nutrition.totals.calories)} کالری` }] : [] : []
    if (domain === 'study' || domain === 'health' || domain === 'overview') return activity ? buildActivityPoints('consistency', activity.days) : []
    return activity ? buildActivityPoints(domain, activity.days) : []
  }, [activity, domain, nutrition, xp])

  const latest = activity?.days.at(-1)
  const hasData = latest != null || xp?.total != null || nutrition?.totals.calories != null

  if (loading) return <div className="skeleton-view progress-skeleton"><div className="skel skel-title" /><div className="skel skel-card tall" /><div className="skel-row"><div className="skel skel-tile" /><div className="skel skel-tile" /><div className="skel skel-tile" /></div></div>
  if (error) return <div className="error-state"><CircleHelp size={25} /><b>تحلیل در دسترس نیست</b><p>{error}</p><button className="btn secondary" onClick={() => window.location.reload()}>تلاش دوباره</button></div>

  return <div className="page-view progress-page">
    <header className="page-header"><div><span className="section-label">PROGRESS SYSTEM</span><h1>پیشرفت <em>واقعی</em></h1><p className="page-sub">هر عدد از داده‌های ثبت‌شده‌ی خودت می‌آید؛ خلاصه‌ای برای تصمیم امروز.</p></div><button className={`btn secondary ${analyticsOpen ? 'active' : ''}`} onClick={() => setAnalyticsOpen((open) => !open)}><BarChart3 size={15} /> {analyticsOpen ? 'بستن تحلیل' : 'باز کردن تحلیل'}</button></header>
    <nav className="progress-domains" aria-label="حوزه‌های پیشرفت">{DOMAINS.map(({ key, label, icon: Icon }) => <button key={key} className={domain === key ? 'active' : ''} onClick={() => setDomain(key)}><Icon size={15} />{label}</button>)}</nav>

    {domain === 'overview' && <section className="progress-overview">
      <div className="progress-score"><div className="progress-score-ring" style={{ '--score': `${(latest?.score ?? 0) * 3.6}deg` } as React.CSSProperties}><div><b>{fa(latest?.score ?? 0)}</b><small>Score امروز</small></div></div><div><span className="section-label">OVERALL PROGRESS</span><h2>{hasData ? 'روند امروز از داده‌های واقعی ساخته شده' : 'هنوز داده‌ای برای امروز نیست'}</h2><p>این score از ترکیب عادت، چک‌این و فوکوس روزانه می‌آید.</p></div></div>
      <div className="progress-contributions">{[['focus', 'فوکوس', latest?.focus_minutes ?? 0, 'دقیقه'], ['habits', 'عادت‌ها', latest?.total_habits ? Math.round(latest.completed / latest.total_habits * 100) : 0, 'درصد'], ['consistency', 'استمرار', latest?.score ?? 0, 'Score']].map(([key, label, value, unit]) => <button key={key as string} onClick={() => setDomain(key as Domain)}><span><b>{label}</b><small>{fa(Number(value))} {unit}</small></span><i><em style={{ width: `${Math.min(100, Number(value))}%` }} /></i></button>)}</div>
    </section>}

    <section className="progress-domain-panel"><div className="progress-domain-title"><div><span className="section-label">{domain === 'overview' ? 'RECENT SIGNAL' : 'DOMAIN TREND'}</span><h2>{DOMAINS.find((item) => item.key === domain)?.label}</h2></div><span className="progress-trend"><TrendingUp size={14} /> داده‌های ثبت‌شده</span></div><Chart points={points} domain={domain} analyticsOpen={analyticsOpen} /></section>

    {analyticsOpen && <section className="progress-analytics-panel"><div className="progress-domain-title"><div><span className="section-label">ANALYTICS</span><h2>جزئیات قابل اتکا</h2></div><span className="progress-trend"><Sparkles size={14} /> progressive disclosure</span></div><div className="analytics-grid">
      {domain === 'focus' && <><Metric label="مجموع ۳۰ روز" value={`${fa(activity?.days.reduce((sum, row) => sum + row.focus_minutes, 0) ?? 0)} دقیقه`} /><Metric label="میانگین روز" value={`${fa((activity?.days.reduce((sum, row) => sum + row.focus_minutes, 0) ?? 0) / Math.max(1, activity?.days.length ?? 0))} دقیقه`} /><Metric label="بهترین روز" value={activity?.days.length ? `${fa(Math.max(...activity.days.map((row) => row.focus_minutes)))} دقیقه` : '—'} /></>}
      {domain === 'habits' && <><Metric label="نرخ تکمیل" value={`${fa(analytics?.summary.active_streak ?? 0)} روز فعال`} /><Metric label="بهترین عادت" value={analytics?.summary.best_habit ?? '—'} /><Metric label="نیازمند توجه" value={analytics?.summary.worst_habit ?? '—'} /></>}
      {domain === 'consistency' && <><Metric label="روزهای ثبت‌شده" value={`${fa(activity?.days.filter((row) => row.submitted).length ?? 0)} روز`} /><Metric label="امتیاز کل" value={fa(xp?.total ?? 0)} /><Metric label="سطح فعلی" value={latest ? `سطح ${latest.level}` : '—'} /></>}
      {domain === 'nutrition' && <><Metric label="کالری مصرف‌شده" value={nutrition ? fa(nutrition.totals.calories) : '—'} /><Metric label="پروتئین" value={nutrition ? `${fa(nutrition.totals.protein)} گرم` : '—'} /><Metric label="باقی‌مانده" value={nutrition ? fa(nutrition.remaining.calories) : '—'} /></>}
      {domain === 'xp' && <><Metric label="کل XP" value={fa(xp?.total ?? 0)} /><Metric label="رویدادهای ثبت‌شده" value={fa(xp?.events.length ?? 0)} /><Metric label="دستاوردها" value={achievementCount == null ? '—' : fa(achievementCount)} /></>}
      {(domain === 'study' || domain === 'health' || domain === 'overview') && <Metric label="وضعیت داده" value={hasData ? 'ثبت‌شده' : 'خالی'} />}
    </div></section>}

    {domain === 'xp' && xp && <section className="xp-ledger"><div className="progress-domain-title"><div><span className="section-label">XP LEDGER</span><h2>هر امتیاز از کجا آمده؟</h2></div><span className="ledger-total">{fa(xp.total)} XP</span></div>{xp.events.length === 0 ? <div className="progress-chart-empty"><Zap size={22} /><b>هنوز رویداد XP ثبت نشده</b></div> : <ul>{xp.events.slice(0, 12).map((event) => <li key={event.id}><span className={event.amount >= 0 ? 'positive' : 'negative'}>{event.amount >= 0 ? '+' : ''}{fa(event.amount)}</span><b>{event.reason}</b><time>{new Date(event.at).toLocaleDateString('fa-IR')}</time></li>)}</ul>}</section>}
  </div>
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="analytics-metric"><span>{label}</span><b>{value}</b></div> }
