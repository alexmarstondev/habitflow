import { useEffect, useState } from 'react'
import {
  BarChart3, Check, Clock, Flame, LineChart, Target, Timer,
} from 'lucide-react'
import {
  getDashboard, getGoals, getOverview, toggleHabit,
  type ActivityRow, type DashboardResponse, type Goal, type LevelInfo, type OverviewResponse,
} from '../api'
import type { View } from '../shell/Sidebar'
import './Dashboard.css'

type Props = {
  onNavigate: (view: View) => void
  data: DashboardResponse | null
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
  { text: 'امروز روزِ رکورد زدنه', emoji: '⚡' },
]

function dailyGreeting(hour: number): { timeGreeting: string; pool: { text: string; emoji: string } } {
  const timeGreeting =
    hour < 5 ? 'شب بخیر' : hour < 12 ? 'صبح بخیر' : hour < 17 ? 'وقت بخیر' : 'عصر بخیر'
  const dayIndex = Math.floor(Date.now() / 86_400_000)
  return { timeGreeting, pool: GREETING_POOL[dayIndex % GREETING_POOL.length] }
}

export default function Dashboard({ onNavigate, data, loading, unread }: Props) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [todayBoard, setTodayBoard] = useState<DashboardResponse | null>(data)
  const [goal, setGoal] = useState<Goal | null>(null)
  const [error, setError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [celebrate, setCelebrate] = useState(false)

  useEffect(() => { if (data) setTodayBoard(data) }, [data])

  useEffect(() => {
    getOverview()
      .then(setOverview)
      .catch(() => setError('بارگذاری داشبورد ناموفق بود.'))
    getGoals()
      .then((rows) => setGoal(rows.goals.find((g) => !g.done) ?? null))
      .catch(() => undefined)
  }, [])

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
        getDashboard(),
        getOverview().catch(() => overview),
      ])
      setTodayBoard(board)
      if (fresh) setOverview(fresh)
    } catch { /* non-fatal */ } finally { setCompleting(false) }
  }

  if (error) return <div className="empty-state">{error}</div>
  if (loading || !overview || !todayBoard) return <ViewSkel />

  const { profile, week_activity: week, focus, group_rank: groupRank } = overview
  const level: LevelInfo = profile.level
  const stats = todayBoard.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || ''
  const pending = stats.progress
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current

  const hour = new Date().getHours()
  const { timeGreeting, pool } = dailyGreeting(hour)
  const jalali = todayBoard.jalali_today?.replaceAll('-', ' / ') ?? ''

  return (
    <div className="dash-view">
      <div className="stagger">
        <header className="hd-hero">
          <div className="hd-greet">
            <span className="eyebrow">PERSONAL GROWTH OS</span>
            <h1>{firstName ? `${timeGreeting} ${firstName}` : 'خوش آمدی 👋'}</h1>
            <p className="hd-sub">
              {jalali && <>امروز <b>{jalali}</b> · </>}
              <span className="hd-motto">{pool.emoji} {pool.text}</span>
            </p>
          </div>

          <div className="hd-level card">
            <div className="hd-level-badge">
              <span className="hd-level-emoji">{level.emoji}</span>
              <div>
                <small>سطح</small>
                <b>{level.level}</b>
              </div>
            </div>
            <div className="hd-xp">
              <div className="hd-xp-top">
                <span>{level.title}</span>
                <span className="hd-xp-num font-num">
                  {level.xp_into_level} / {level.xp_for_next} XP
                </span>
              </div>
              <div className="hd-xp-bar" role="progressbar"
                aria-valuenow={Math.round(level.progress)} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ width: `${Math.max(0, Math.min(100, level.progress))}%` }} />
              </div>
              <small className="hd-xp-sub">
                {Math.round(level.progress)}٪ تا سطح {level.level + 1} · {level.next_title} {level.next_emoji}
              </small>
            </div>
          </div>
        </header>

        {unread > 0 && (
          <button className="hd-unread" onClick={() => onNavigate('dashboard')}>
            🔔 {unread} پیام جدید داری
          </button>
        )}

        <section className="card hd-today">
          <ProgressRing pct={pending} done={submitted} />
          <div className="hd-today-meta">
            <span className="section-label">TODAY'S PROGRESS</span>
            <h2>پیشرفت امروز</h2>
            <p>{submitted ? 'لیست امروز تحویل شد ✅' : 'هنوز تحویل نشده — فرصت هست!'}</p>
            <div className="hd-today-stats">
              <div><small>عادت‌ها</small><b className="font-num">{stats.completed_habits}/{stats.total_habits}</b></div>
              <div><small>چک‌لیست</small><b className="font-num">{stats.completed_checklist}/{stats.total_checklist}</b></div>
              <div><small>استریک</small><b className="font-num">{streak} روز</b></div>
              <div><small>فوکوس</small><b className="font-num">{focus.today_minutes}′</b></div>
            </div>
          </div>
          {nextHabit && (
            <button className={`hd-next ${celebrate ? 'celebrate' : ''}`} onClick={() => void completeNext()} disabled={completing}>
              <span className="hd-next-check">{completing ? '…' : <Check size={15} strokeWidth={3} />}</span>
              <span className="hd-next-copy">
                <small>گام بعدی</small>
                <b>{nextHabit.name}</b>
              </span>
            </button>
          )}
        </section>

        <section className="hd-quick" aria-label="دسترسی سریع">
          <QuickCard icon={Flame} label="عادت‌ها" hint="روزتو بساز" onClick={() => onNavigate('habits')} />
          <QuickCard icon={Timer} label="تمرکز" hint="Focus Mode" onClick={() => onNavigate('focus')} />
          <QuickCard icon={BarChart3} label="پیشرفت" hint="گزارش ماه" onClick={() => onNavigate('progress')} />
          <QuickCard icon={LineChart} label="آمار" hint="تحلیل‌ها" onClick={() => onNavigate('analytics')} />
        </section>

        {goal && (
          <button className="card hd-goal" onClick={() => onNavigate('goals')}>
            <span className="hd-goal-ico"><Target size={16} /></span>
            <span className="hd-goal-copy">
              <small>هدف فعال</small>
              <b>{goal.title}</b>
            </span>
            <span className="hd-goal-pct font-num">{goal.progress_pct}٪</span>
          </button>
        )}

        <section className="card hd-week">
          <div className="hd-week-head">
            <span className="section-label">THIS WEEK</span>
            <button className="hd-link" onClick={() => onNavigate('activity')}>نمایش کامل ←</button>
          </div>
          <div className="week-bars">
            {week.map((row: ActivityRow) => (
              <div key={row.date} className={`week-bar l${row.level}`} title={`${row.date} · ${row.score}%`}>
                <i style={{ height: `${Math.max(row.score, 4)}%` }} />
                <small>{['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'][new Date(row.date + 'T00:00:00').getDay()]}</small>
              </div>
            ))}
          </div>
          <div className="hd-week-foot">
            <span><Clock size={13} /> {focus.week_minutes} دقیقه فوکوس این هفته</span>
            {groupRank != null && <span><Flame size={13} /> رتبه گروه #{groupRank}</span>}
          </div>
        </section>
      </div>
    </div>
  )
}

function QuickCard({ icon: Icon, label, hint, onClick }: {
  icon: typeof Flame
  label: string
  hint: string
  onClick: () => void
}) {
  return (
    <button className="hd-quick-card" onClick={onClick}>
      <span className="hd-quick-ico"><Icon size={18} strokeWidth={2} /></span>
      <span className="hd-quick-label">{label}</span>
      <span className="hd-quick-hint">{hint}</span>
    </button>
  )
}

function ProgressRing({ pct, done }: { pct: number; done: boolean }) {
  const radius = 62
  const circ = 2 * Math.PI * radius
  const value = Math.max(0, Math.min(100, pct))
  return (
    <div className="dp-ring-wrap">
      <svg viewBox="0 0 150 150" width={148} height={148} role="img" aria-label={`${value}%`}>
        <circle cx={75} cy={75} r={radius} className="ring-bg" />
        <circle cx={75} cy={75} r={radius} className="ring-fg" strokeDasharray={circ}
          strokeDashoffset={circ * (1 - value / 100)} />
      </svg>
      <div className="dp-ring-center">
        <b className="font-num">{value}%</b>
        <small>{done ? 'تحویل شد ✓' : 'در جریان'}</small>
      </div>
    </div>
  )
}

function ViewSkel() {
  return (
    <div className="skeleton-view" aria-busy="true">
      <div className="skel skel-title" />
      <div className="skel-row"><div className="skel skel-tile" /><div className="skel skel-tile" /></div>
      <div className="skel skel-card tall" />
      <div className="skel skel-title" style={{ height: 70 }} />
    </div>
  )
}
