import { useEffect, useMemo, useState } from 'react'
import { getActivity, getWeeklyReview, type ActivityRow, type WeeklyReviewResponse } from '../api'

const RANGES = [7, 30, 90, 365] as const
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

export default function AnalyticsPage() {
  const [range, setRange] = useState<number>(30)
  const [days, setDays] = useState<ActivityRow[] | null>(null)
  const [weekly, setWeekly] = useState<WeeklyReviewResponse | null>(null)

  useEffect(() => {
    getActivity(range).then((d) => setDays(d.days)).catch(() => setDays([]))
    getWeeklyReview().then(setWeekly).catch(() => undefined)
  }, [range])

  const insights = useMemo(() => {
    if (!days) return []
    const out: string[] = []

    const byWeekday: Record<number, number[]> = {}
    for (const row of days) {
      if (row.score <= 0) continue
      const wd = new Date(row.date + 'T00:00:00').getDay()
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

    {weekly && weekly.comparison && (
      <section className="weekly-review-card glass">
        <span className="section-label">WEEKLY REVIEW · مقایسه با هفته قبل</span>
        <div className="wr-grid">
          {(Object.keys(weekly.comparison) as (keyof typeof weekly.comparison)[]).map((field) => {
            const delta = weekly.comparison?.[field]
            if (delta == null || !isFinite(delta)) return null
            const labels: Record<string, string> = {
              submitted: 'تحویل', perfect: 'روز کامل', active_days: 'روز فعال',
              xp: 'امتیاز رشد', focus_minutes: 'تمرکز',
            }
            const positive = field === 'submitted' || field === 'perfect' || field === 'active_days' || field === 'xp' || field === 'focus_minutes'
            const good = delta >= 0
            if (!positive && !good && delta === 0) return null
            return <div key={field} className={`wr-chip ${good ? 'up' : 'down'}`}>
              <small>{labels[field] ?? field}</small>
              <b>{delta >= 0 ? '+' : ''}{delta}%</b>
            </div>
          })}
        </div>
      </section>
    )}

    {!days && <div className="skeleton-view"><div className="skel skel-card tall" /></div>}
    {days && <>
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
  </div>
}
