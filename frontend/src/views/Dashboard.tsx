import { useCallback, useEffect, useState } from 'react'
import { Check, Flame, Star, Target, TrendingUp, Trophy } from 'lucide-react'
import { getDashboard, getGoals, getOverview, toggleHabit,
  type DashboardResponse, type Goal, type OverviewResponse } from '../api'

type Props = {
  onNavigate: (view: 'habits' | 'activity' | 'focus' | 'connections' | 'goals') => void
  data: { today: string; jalali_today?: string } | null
  loading: boolean
  unread: number
}

/* Deterministic-per-day greeting rotation so the page feels alive without
   being random on every refresh. */
const GREETING_POOL = [
  { text: 'امروز یک فرصت تازه برای جلو رفتنه', emoji: '🌅' },
  { text: 'استریک‌ات منتظرته؛ نشکنش', emoji: '🔥' },
  { text: 'قدم‌های کوچک، مسیرهای بزرگ', emoji: '🚶' },
  { text: 'هر روز یک درصد بهتر', emoji: '📈' },
  { text: 'قهرمان‌ها همین‌جا شروع می‌کنند', emoji: '🏆' },
  { text: 'پیشرفت یعنی ادامه دادن، نه کامل بودن', emoji: '💪' },
  { text: 'امروز روزِ رکورد زدنه', emoji: '⚡' },
]

function dailyGreeting(hour: number): { timeGreeting: string; pool: { text: string; emoji: string } } {
  const timeGreeting = hour < 5 ? 'شب بخیر' : hour < 12 ? 'صبح بخیر' : hour < 17 ? 'وقت بخیر' : 'عصر بخیر'
  const dayIndex = Math.floor(Date.now() / 86_400_000)
  return { timeGreeting, pool: GREETING_POOL[dayIndex % GREETING_POOL.length] }
}

export default function Dashboard({ onNavigate, data, loading }: Props) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [error, setError] = useState('')
  const [todayBoard, setTodayBoard] = useState<DashboardResponse | null>(null)
  const [goal, setGoal] = useState<Goal | null>(null)
  const [completing, setCompleting] = useState(false)
  const [celebrate, setCelebrate] = useState(false)

  const loadExtras = useCallback(() => {
    getDashboard().then(setTodayBoard).catch(() => undefined)
    getGoals().then((rows) =>
      setGoal(rows.goals.find((g) => !g.done) ?? null)).catch(() => undefined)
  }, [])

  useEffect(() => {
    getOverview().then(setOverview).catch(() => setError('بارگذاری داشبورد ناموفق بود.'))
    loadExtras()
  }, [loadExtras])

  const nextHabit = todayBoard?.habits.find((h) => !h.completed) ?? null

  async function completeNext() {
    if (!nextHabit || completing || !todayBoard) return
    setCompleting(true)
    try {
      await toggleHabit(nextHabit.id, todayBoard.today)
      if (document.documentElement.dataset.motion !== 'reduced') {
        setCelebrate(true)
        window.setTimeout(() => setCelebrate(false), 950)
      }
      const [board, fresh] = await Promise.all([
        getDashboard(), getOverview().catch(() => overview),
      ])
      setTodayBoard(board)
      if (fresh) setOverview(fresh)
    } catch { /* non-fatal */ } finally { setCompleting(false) }
  }

  if (error) return <div className="empty-state">{error}</div>
  if (loading || !overview) return <ViewSkel />

  const { profile, week_activity: week, focus, group_rank } = overview
  const todayRow = week[week.length - 1]
  const firstName = profile.display_name.split(' ')[0] || ''
  const pending = profile.today.progress

  const hour = new Date().getHours()
  const { timeGreeting, pool } = dailyGreeting(hour)
  const jalali = data?.jalali_today?.replaceAll('-', ' / ') ?? ''

  return <div className="dash-view">
    <header className="dash-hero">
      <div className="dash-greeting">
        <div>
          <span className="section-label">PERSONAL GROWTH OS</span>
          <h1>{timeGreeting} {firstName} 👋</h1>
          <p className="dash-date">
            {jalali && <>امروز <b>{jalali}</b> · </>}
            <span className="hero-motto">{pool.emoji} {pool.text}</span>
          </p>
        </div>
        <button className="btn cta-depth hero-cta" onClick={() => onNavigate('focus')}>
          🚀 شروع Focus
        </button>
      </div>

      <div className={`daily-status-pill ${pending >= 100 ? 'complete' : ''}`}>
        <span>{pending >= 100 ? '🎉 امروز رو کامل کردی!' : pending > 0 ? `🔥 ${pending}% امروز انجام شده` : "🌱 هنوز شروع نکردی — یکی از عادت‌ها رو بزن"}</span>
      </div>

      {(nextHabit || goal) && <div className="nextup-strip">
        {nextHabit && (
          <button className={`nextup-card ${celebrate ? 'celebrate pop' : ''}`}
            onClick={() => void completeNext()} disabled={completing}>
            <span className="nextup-check">{completing ? '…' : <Check size={15} strokeWidth={3} />}</span>
            <span className="nextup-copy">
              <small>NEXT UP</small>
              <b>{nextHabit.name}</b>
            </span>
          </button>
        )}
        {goal && (
          <button className="nextup-card goal" onClick={() => onNavigate('goals')}>
            <span className="nextup-emoji"><Target size={15} /></span>
            <span className="nextup-copy">
              <small>CURRENT GOAL</small>
              <b>{goal.title} · {goal.progress_pct}%</b>
            </span>
          </button>
        )}
      </div>}
    </header>

    <section className="stat-strip">
      <div className="stat-chip"><Flame size={15} /><div><small>استریک فعلی</small><b>{profile.checkin_streak.current} روز</b></div></div>
      <div className="stat-chip"><Star size={15} /><div><small>XP امروز</small><b>{todayRow?.xp ?? 0}</b></div></div>
      <div className="stat-chip"><TrendingUp size={15} /><div><small>سطح</small><b>Lv.{profile.level.level} · {profile.level.title}</b></div></div>
      <div className="stat-chip"><Trophy size={15} /><div><small>رتبه گروه</small><b>{group_rank ? `#${group_rank}` : '—'}</b></div></div>
    </section>

    <section className="daily-progress-panel">
      <ProgressRing pct={pending} done={profile.today.submitted} />
      <div className="dp-meta">
        <span className="section-label">TODAY'S PROGRESS</span>
        <h2>پیشرفت امروز</h2>
        <p>{profile.today.submitted ? 'لیست امروز تحویل داده شد ✅' : 'هنوز تحویل ندادی — فرصت هست!'}</p>
        <div className="dp-mini">
          <div><small>XP امروز</small><b>⭐ {(profile as unknown as { season?: { xp: number } }).season?.xp ?? todayRow?.xp ?? 0}</b></div>
          <div><small>زمان فوکوس</small><b>🧠 {focus.today_minutes} دقیقه</b></div>
          <div><small>بهترین استریک</small><b>🔥 {profile.checkin_streak.best}</b></div>
          <div><small>رتبه</small><b>🏆 {group_rank ? `#${group_rank}` : '—'}</b></div>
        </div>
      </div>
    </section>

    <section className="week-activity">
      <span className="section-label">THIS WEEK</span>
      <div className="week-bars">
        {week.map((row) => (
          <div key={row.date} className={`week-bar l${row.level}`} title={`${row.date} · ${row.score}%`}>
            <i style={{ height: `${Math.max(row.score, 4)}%` }} />
            <small>{['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'][new Date(row.date + 'T00:00:00').getDay()]}</small>
          </div>
        ))}
      </div>
      <button className="link-btn" onClick={() => onNavigate('activity')}>نمایش نمودار کامل فعالیت ←</button>
    </section>
  </div>
}

function ProgressRing({ pct, done }: { pct: number; done: boolean }) {
  const radius = 62
  const circ = 2 * Math.PI * radius
  return <div className="dp-ring-wrap">
    <svg viewBox="0 0 150 150" width={150} height={150} role="img" aria-label={`${pct}%`}>
      <circle cx={75} cy={75} r={radius} className="ring-bg" />
      <circle cx={75} cy={75} r={radius} className="ring-fg" strokeDasharray={circ}
        strokeDashoffset={circ * (1 - pct / 100)} />
    </svg>
    <div className="dp-ring-center">
      <b>{pct}%</b>
      <small>{done ? 'تحویل شد ✓' : 'در جریان'}</small>
    </div>
  </div>
}

function ViewSkel() {
  return <div className="skeleton-view" aria-busy="true">
    <div className="skel skel-title" /><div className="skel-row"><div className="skel skel-tile" /><div className="skel skel-tile" /></div>
    <div className="skel skel-card tall" />
  </div>
}
