import { CircleHelp } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { getActivity, getWeeklyReview, type ActivityRow, type WeeklyReviewResponse } from '../api'

const RANGES = [30, 90, 180, 365] as const
const WEEKDAYS_FA = ['دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه', 'یکشنبه']

function Bars({ rows, field }: { rows: ActivityRow[]; field: 'xp' | 'focus_minutes' }) {
  const max = Math.max(...rows.map((r) => r[field]), 1)
  return <div className="bar-chart" dir="ltr">
    {rows.map((r) => (
      <div key={r.date} className="bar-col" title={`${r.date}: ${r[field]}`}>
        <i style={{ height: `${Math.max(r[field] / max * 100, r[field] ? 4 : 0)}%` }} />
      </div>
    ))}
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

export default function AnalyticsPage() {
  const [range, setRange] = useState<number>(30)
  const [days, setDays] = useState<ActivityRow[] | null>(null)
  const [weekly, setWeekly] = useState<WeeklyReviewResponse | null>(null)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let active = true
    getActivity(range)
      .then((data) => { if (active) setDays(data.days ?? []) })
      .catch(() => { if (active) { setDays([]); setError('بارگذاری فعالیت با خطا مواجه شد. اتصال اینترنت را بررسی کن.') } })
    getWeeklyReview().then((data) => { if (active) setWeekly(data) }).catch(() => undefined)
    return () => { active = false }
  }, [nonce, range])

  const insights = useMemo(() => {
    if (!days) return []
    const out: string[] = []

    const byWeekday: Record<number, number[]> = {}
    for (const row of days) {
      if (row.score <= 0) continue
      const wd = (new Date(row.date + 'T00:00:00').getDay() + 6) % 7
      ;(byWeekday[wd] ||= []).push(row.score)
    }
    const averages = Object.entries(byWeekday)
      .map(([wd, scores]) => ({ wd: Number(wd), avg: scores.reduce((a, b) => a + b, 0) / scores.length }))
      .filter((e) => e.avg > 0)
    if (averages.length >= 3) {
      const best = averages.sort((a, b) => b.avg - a.avg)[0]
      out.push(`بیشترین بهره‌وری شما در روزهای ${WEEKDAYS_FA[best.wd]} بوده.`)
    }

    const activeDays = days.filter((r) => r.submitted).length
    if (range === 30 && activeDays >= 5) {
      out.push(`در ${activeDays} روز از ۳۰ روز گذشته لیستت را تحویل دادی.`)
    }
    return out
  }, [days, range])

  function chooseRange(value: number) {
    setRange(value)
    setDays(null)
    setError('')
  }

  function retry() {
    setDays(null)
    setError('')
    setNonce((value) => value + 1)
  }

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">GROWTH ANALYTICS</span><h1>تحلیل <em>پیشرفت</em></h1></div>
      <div className="range-tabs">
        {RANGES.map((value) => (
          <button key={value} className={range === value ? 'active' : ''} onClick={() => chooseRange(value)}>
            {value === 365 ? 'یک سال' : `${value} روز`}
          </button>
        ))}
      </div>
    </header>

    {weekly && (
      <section className="weekly-review-card glass">
        <span className="section-label">WEEKLY REVIEW · مقایسه با هفته قبل</span>
        <div className="wr-grid">
          {(() => {
            const deltas = currentDeltas(weekly)
            const labels: Record<keyof typeof deltas, string> = {
              submitted: 'تحویل', perfect: 'روز کامل', active_days: 'روز فعال',
              xp: 'امتیاز رشد', focus_minutes: 'تمرکز',
            }
            return (Object.keys(deltas) as (keyof typeof deltas)[]).map((field) => {
              const delta = deltas[field]
              if (delta == null || !Number.isFinite(delta)) return null
              return <div key={field} className={`wr-chip ${delta >= 0 ? 'up' : 'down'}`}>
                <small>{labels[field]}</small>
                <b>{delta >= 0 ? '+' : ''}{delta.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪</b>
              </div>
            })
          })()}
        </div>
      </section>
    )}

    {!days && !error && <div className="skeleton-view"><div className="skel skel-card tall" /></div>}
    {error && <div className="error-state">
      <CircleHelp size={25} />
      <b>تحلیل در دسترس نیست</b>
      <p>{error}</p>
      <button className="btn secondary" onClick={retry}>تلاش دوباره</button>
    </div>}
    {days && !error && <>
      {days.length === 0 ? <div className="empty-state"><CircleHelp size={25} /><b>در این بازه داده‌ای ثبت نشده</b><p>برای این بازه فعالیتی وجود ندارد.</p></div> : <>
        <div className="section-head"><div><span className="section-label">GROWTH POINTS / DAILY</span><h2>امتیاز رشد</h2></div></div>
        <Bars rows={days.slice(-Math.min(range, 60))} field="xp" />

        <div className="section-head"><div><span className="section-label">FOCUS MINUTES / DAILY</span><h2>زمان فوکوس</h2></div></div>
        <Bars rows={days.slice(-Math.min(range, 60))} field="focus_minutes" />

        {insights.length > 0 && <>
          <div className="section-head"><div><span className="section-label">AUTO INSIGHTS</span><h2>بینش‌های خودکار</h2></div></div>
          <ul className="insight-list">
            {insights.map((insight) => <li key={insight}>{insight}</li>)}
          </ul>
        </>}
      </>}
    </>}
  </div>
}
