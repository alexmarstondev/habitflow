import { useEffect, useState } from 'react'
import {
  Apple, ArrowUpLeft, Check, CircleDot, ClipboardCheck,
  Flame, Plus, Target, Timer, Trophy, Utensils, Zap,
} from 'lucide-react'
import {
  getAchievements, getActivity, getChallenges, getDashboard, getDailyReport, getFocusHistory,
  getGoals, getNutritionDay, getOverview, toggleHabit,
  type AchievementView, type ActivityRow, type ChallengeItem, type DailyReportResponse,
  type DashboardResponse, type FocusSession, type Goal, type LevelInfo, type NutritionDay,
  type OverviewResponse,
} from '../api'
import type { View } from '../lib/nav'
import { Avatar } from '../components/Avatar'
import './Dashboard.css'

type Props = {
  onNavigate: (view: View) => void
  data: DashboardResponse | null
  loading: boolean
  unread: number
  selectedDate?: string
  onDateChange?: (date: string) => void
  onAddHabit?: () => void
  onOpenNotifications?: () => void
  onDashboardChanged?: (data: DashboardResponse) => void
}

type HomeEventKind = 'focus' | 'habit' | 'checklist' | 'achievement' | 'challenge'
type HomeEvent = { id: string; kind: HomeEventKind; title: string; detail: string; at: string; timestamp: number }

type HomeMetricProps = { icon: typeof Target; label: string; value: string; hint: string; onClick: () => void }

const WEEK_DAYS = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش']

function timeGreeting(hour: number): string {
  return hour < 5 ? 'شب بخیر' : hour < 12 ? 'صبح بخیر' : hour < 17 ? 'وقت بخیر' : 'عصر بخیر'
}

function formatNumber(value: number): string {
  return value.toLocaleString('fa-IR', { maximumFractionDigits: 1 })
}

function formatDate(value: string): string {
  const date = new Date(`${value}T12:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'short', day: 'numeric' }).format(date)
}

function timestampOf(value: string | null | undefined): number {
  const timestamp = Date.parse(value ?? '')
  return Number.isFinite(timestamp) ? timestamp : 0
}

function buildRecentActivity(
  days: ActivityRow[],
  sessions: FocusSession[],
  achievements: AchievementView[],
  challenges: ChallengeItem[],
): HomeEvent[] {
  const events: HomeEvent[] = []
  const latestDay = [...days].sort((a, b) => b.date.localeCompare(a.date)).find((row) => row.completed > 0 || row.checklist_done > 0)
  if (latestDay) {
    const timestamp = timestampOf(`${latestDay.date}T23:59:00`)
    if (latestDay.completed > 0) events.push({ id: `habit-${latestDay.date}`, kind: 'habit', title: 'عادت‌ها انجام شد', detail: `${latestDay.completed} از ${latestDay.total_habits} عادت`, at: formatDate(latestDay.date), timestamp })
    if (latestDay.checklist_done > 0) events.push({ id: `checklist-${latestDay.date}`, kind: 'checklist', title: 'چک‌لیست پیش رفت', detail: `${latestDay.checklist_done} مورد تکمیل شد`, at: formatDate(latestDay.date), timestamp: timestamp - 1 })
  }
  sessions.slice(0, 4).forEach((session) => {
    const timestamp = timestampOf(session.at)
    if (!timestamp) return
    events.push({
      id: `focus-${session.id}`,
      kind: 'focus',
      title: session.session_name || session.label || 'جلسه تمرکز',
      detail: `${session.minutes} دقیقه تمرکز`,
      at: new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' }).format(new Date(timestamp)),
      timestamp,
    })
  })
  achievements.filter((item) => item.unlocked && item.unlocked_at).slice(0, 3).forEach((item) => {
    const timestamp = timestampOf(item.unlocked_at)
    if (!timestamp) return
    events.push({
      id: `achievement-${item.key}`,
      kind: 'achievement',
      title: item.title,
      detail: 'دستاورد باز شد',
      at: new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' }).format(new Date(timestamp)),
      timestamp,
    })
  })
  challenges.filter((item) => item.status === 'active' || item.status === 'completed').slice(0, 2).forEach((item) => events.push({
    id: `challenge-${item.id}`,
    kind: 'challenge',
    title: item.title,
    detail: item.status === 'completed' ? 'چالش تکمیل شد' : 'چالش فعال',
    at: item.status === 'completed' ? 'اخیر' : 'فعال',
    timestamp: item.status === 'completed' ? 1 : 0,
  }))
  return events.sort((a, b) => b.timestamp - a.timestamp).slice(0, 5)
}

function buildInsight(week: ActivityRow[], focusMinutes: number, average: number, activeDays: number): string {
  if (!week.length) return ''
  if (average >= 80) return `این هفته ${formatNumber(average)}٪ پیشرفت داری؛ ریمت تا امروز حفظ شده است.`
  if (focusMinutes > 0 && activeDays < week.length) return `${formatNumber(focusMinutes)} دقیقه تمرکز ثبت شده؛ فقط روزهای باقی‌مانده را کامل کن.`
  return `${activeDays} روز فعال از ${week.length} روز؛ قدم بعدی را از بخش امروز انتخاب کن.`
}

export default function Dashboard({ onNavigate, data, loading, unread, onDateChange, onAddHabit, onOpenNotifications, onDashboardChanged }: Props) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [board, setBoard] = useState<DashboardResponse | null>(data)
  const [activity, setActivity] = useState<ActivityRow[]>([])
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([])
  const [achievements, setAchievements] = useState<AchievementView[]>([])
  const [challenges, setChallenges] = useState<ChallengeItem[]>([])
  const [nutrition, setNutrition] = useState<NutritionDay | null>(null)
  const [goals, setGoals] = useState<Goal[]>([])
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [completing, setCompleting] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [lastSynced, setLastSynced] = useState(data)

  if (data && data !== lastSynced) {
    setLastSynced(data)
    setBoard(data)
  }

  useEffect(() => {
    let active = true
    const keep = <T,>(request: Promise<T>, apply: (value: T) => void) => {
      void request.then((value) => { if (active) apply(value) }).catch(() => undefined)
    }
    const overviewRequest = getOverview()
    keep(overviewRequest, (value) => { setOverview(value); setError('') })
    keep(getGoals(), ({ goals: nextGoals }) => setGoals(nextGoals.filter((goal) => !goal.done).slice(0, 3)))
    keep(getActivity(30), (value) => setActivity(value.days))
    keep(getFocusHistory(20), (value) => setFocusSessions(value.sessions))
    keep(getAchievements(), (value) => setAchievements(value.achievements))
    keep(getChallenges(), (value) => setChallenges([...value.official, ...value.groups]))
    keep(getNutritionDay(), setNutrition)
    void overviewRequest.catch(() => { if (active) setError('اطلاعات Home بارگذاری نشد.') })
    return () => { active = false }
  }, [reloadKey])

  const nextHabit = board?.habits.find((habit) => !habit.completed) ?? null
  const viewingToday = board?.selected_date === board?.today

  async function completeNext() {
    if (!nextHabit || completing || !board || !viewingToday) return
    setCompleting(true)
    const previousBoard = board
    const previousOverview = overview
    setBoard({
      ...board,
      habits: board.habits.map((habit) => habit.id === nextHabit.id ? { ...habit, completed: true } : habit),
      stats: {
        ...board.stats,
        completed_habits: board.stats.completed_habits + 1,
        completed_items: board.stats.completed_items + 1,
        progress: board.stats.total_items > 0 ? Math.round(((board.stats.completed_items + 1) / board.stats.total_items) * 100) : board.stats.progress,
      },
    })
    try {
      await toggleHabit(nextHabit.id, board.today)
      if (document.documentElement.dataset.motion !== 'reduced') {
        setCelebrate(true)
        window.setTimeout(() => setCelebrate(false), 950)
      }
      const [fresh, freshOverview] = await Promise.all([getDashboard(), getOverview().catch(() => previousOverview)])
      setBoard(fresh)
      onDashboardChanged?.(fresh)
      if (freshOverview) setOverview(freshOverview)
    } catch {
      setBoard(previousBoard)
      setOverview(previousOverview)
    } finally {
      setCompleting(false)
    }
  }

  async function openDailyReport() {
    setNotice('')
    try {
      setReport(await getDailyReport(board?.selected_date))
      setReportOpen(true)
    } catch {
      setNotice('گزارش روز بارگذاری نشد.')
    }
  }

  if (error && (!overview || !board)) return <HomeError message={error} onRetry={() => { setError(''); setReloadKey((value) => value + 1) }} />
  if (loading || !overview || !board) return <HomeSkeleton />

  const { profile, week_activity: week, focus } = overview
  const level: LevelInfo = profile.level
  const stats = board.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || 'کاربر'
  const streak = profile.checkin_streak.current
  const weeklyAverage = week.length ? Math.round(week.reduce((sum, row) => sum + row.score, 0) / week.length) : 0
  const activeDays = week.filter((row) => row.score > 0).length
  const consistency = week.length ? Math.round(activeDays / week.length * 100) : 0
  const pendingHabits = Math.max(0, stats.total_habits - stats.completed_habits)
  const pendingChecklist = Math.max(0, stats.total_checklist - stats.completed_checklist)
  const recentEvents = buildRecentActivity(activity, focusSessions, achievements, challenges)
  const insight = buildInsight(week, focus.week_minutes, weeklyAverage, activeDays)
  const calorieValue = nutrition ? `${formatNumber(nutrition.totals.calories)} / ${formatNumber(nutrition.targets.calories)}` : '—'
  const selectedDateLabel = viewingToday ? 'امروز' : board.selected_jalali_date
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const primaryAction = !viewingToday
    ? { label: 'بازگشت به امروز', hint: 'این روز فقط برای مشاهده است', icon: Target, run: () => onDateChange?.(board.today) }
    : nextHabit
      ? { label: nextHabit.name, hint: 'تکمیل عادت بعدی', icon: Check, run: () => void completeNext() }
      : { label: 'شروع Focus', hint: 'یک پارت برای کار مهم بعدی', icon: Timer, run: () => onNavigate('focus') }
  const PrimaryIcon = primaryAction.icon

  return <div className="home-view">
    <div className="home-stagger">
      <div className="home-command-center">
        <header className="home-header home-profile-panel">
          <div className="home-profile">
            <button className="home-avatar-action" onClick={() => onNavigate('profile')} aria-label="باز کردن پروفایل">
              <Avatar photoUrl={profile.photo_url} name={profile.display_name} size={68} ring />
            </button>
            <div className="home-greeting"><span className="home-kicker">ZENTRA · {jalali}</span><h1>{timeGreeting(new Date().getHours())}، {firstName}</h1><p>{profile.today.submitted ? 'امروز ثبت شده؛ ادامه‌ی مسیر با توست.' : 'یک قدم کوچک برای امروز انتخاب کن.'}</p></div>
          </div>
          <div className="home-header-stats">
            <div className="home-level"><div className="home-stat-label"><Zap size={14} /> سطح {level.level}</div><div className="home-level-line"><b>{formatNumber(level.xp_total)} XP</b><span>{level.xp_into_level} / {level.xp_for_next}</span></div><div className="home-progress" role="progressbar" aria-valuenow={Math.round(level.progress)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(0, Math.min(100, level.progress))}%` }} /></div><small>{level.title}</small></div>
            <div className="home-streak"><Flame size={17} /><b>{formatNumber(streak)}</b><span>استریک فعلی</span></div>
          </div>
        </header>

        <section className="home-chart-panel">
          <div className="home-section-head"><div><span className="home-kicker">WEEKLY OVERVIEW</span><h2>روند ۷ روز اخیر</h2></div><button className="home-link" onClick={() => onNavigate('activity')}>جزئیات <ArrowUpLeft size={14} /></button></div>
          <WeeklyChart rows={week} />
          <div className="home-chart-footer"><span><strong>{formatNumber(weeklyAverage)}٪</strong> میانگین هفته</span><span><strong>{formatNumber(focus.week_minutes)}′</strong> تمرکز هفته</span><span><strong>{activeDays}</strong> روز فعال</span></div>
        </section>
      </div>

      {unread > 0 && <button className="home-unread" onClick={onOpenNotifications ?? (() => onNavigate('dashboard'))}>{unread} پیام جدید داری <ArrowUpLeft size={14} /></button>}
      {notice && <div className="home-notice" role="alert">{notice}</div>}

      <section className="home-today">
        <div className="home-section-head"><div><span className="home-kicker">TODAY</span><h2>{viewingToday ? 'امروز تو' : `روز ${selectedDateLabel}`}</h2></div><button className="home-link" onClick={() => void openDailyReport()}>گزارش روز <ArrowUpLeft size={14} /></button></div>
        <div className="home-summary-grid">
          <HomeMetric icon={CircleDot} label="عادت‌ها" value={`${stats.completed_habits}/${stats.total_habits}`} hint={pendingHabits ? `${formatNumber(pendingHabits)} باقی مانده` : 'کامل شده'} onClick={() => onNavigate('habits')} />
          <HomeMetric icon={ClipboardCheck} label="چک‌لیست" value={`${stats.completed_checklist}/${stats.total_checklist}`} hint={pendingChecklist ? `${formatNumber(pendingChecklist)} باقی مانده` : 'کامل شده'} onClick={() => onNavigate('checklist')} />
          <HomeMetric icon={Timer} label="تمرکز" value={`${formatNumber(focus.today_minutes)}′`} hint="امروز" onClick={() => onNavigate('focus')} />
          <HomeMetric icon={Utensils} label="کالری" value={calorieValue} hint="مصرف / هدف" onClick={() => onNavigate('calories')} />
        </div>
        <div className={`home-next-action${celebrate ? ' celebrate' : ''}`}><span className="home-next-icon"><PrimaryIcon size={18} /></span><div><span>NEXT ACTION</span><b>{primaryAction.label}</b><small>{primaryAction.hint}</small></div><button className="btn primary" onClick={primaryAction.run} disabled={completing}>{completing ? '...' : 'انجام'}</button></div>
      </section>

      <section className="home-quick-actions" aria-label="دسترسی سریع">
        <QuickAction icon={Timer} label="Focus" hint="جلسه عمیق" onClick={() => onNavigate('focus')} />
        <QuickAction icon={Plus} label="عادت" hint="افزودن مورد" onClick={onAddHabit ?? (() => onNavigate('habits'))} />
        <QuickAction icon={ClipboardCheck} label="چک‌لیست" hint="وظایف امروز" onClick={() => onNavigate('checklist')} />
        <QuickAction icon={Apple} label="غذا" hint="ثبت سریع" onClick={() => onNavigate('calories')} />
      </section>

      <div className="home-secondary-grid">
        <section className="home-momentum"><div className="home-section-head"><div><span className="home-kicker">MOMENTUM</span><h2>ریتم تو</h2></div><Flame size={18} className="home-accent-icon" /></div><div className="home-momentum-stats"><div><b>{formatNumber(streak)}</b><span>استریک فعلی</span></div><div><b>{formatNumber(profile.checkin_streak.best)}</b><span>بهترین رکورد</span></div><div><b>{formatNumber(consistency)}٪</b><span>تداوم هفته</span></div></div><div className="home-week-dots">{week.map((row) => <span key={row.date} className={row.score > 0 ? 'active' : ''} title={`${row.date} · ${row.score}%`} />)}</div></section>
        <section className="home-recent"><div className="home-section-head"><div><span className="home-kicker">RECENT ACTIVITY</span><h2>آخرین فعالیت‌ها</h2></div></div>{recentEvents.length ? <div className="home-event-list">{recentEvents.map((event) => <div className="home-event" key={event.id}><span className={`home-event-icon ${event.kind}`}><EventIcon kind={event.kind} /></span><div><b>{event.title}</b><small>{event.detail}</small></div><time>{event.at}</time></div>)}</div> : <div className="home-empty">هنوز فعالیتی ثبت نشده است.</div>}</section>
      </div>

      <div className="home-bottom-grid">
        {goals.length > 0 && <section className="home-goals"><div className="home-section-head"><div><span className="home-kicker">GOALS</span><h2>هدف‌های فعال</h2></div><button className="home-link" onClick={() => onNavigate('progress')}>همه <ArrowUpLeft size={14} /></button></div><div className="home-goal-list">{goals.map((goal) => <button className="home-goal" key={goal.id} onClick={() => onNavigate('progress')}><span className="home-goal-icon"><Target size={17} /></span><span><b>{goal.title}</b><small>{goal.category}</small></span><strong>{Math.round(goal.progress_pct)}٪</strong></button>)}</div></section>}
        {insight && <section className="home-insight"><div className="home-insight-icon"><Trophy size={18} /></div><div><span className="home-kicker">INSIGHT</span><p>{insight}</p></div></section>}
      </div>
    </div>
    {reportOpen && report && <DailyReportDialog report={report} onClose={() => setReportOpen(false)} />}
  </div>
}

function WeeklyChart({ rows }: { rows: ActivityRow[] }) {
  const [activeIndex, setActiveIndex] = useState(Math.max(0, rows.length - 1))
  const width = 620
  const height = 190
  const hasData = rows.length >= 3 && rows.some((row) => row.score > 0 || row.completed > 0 || row.checklist_done > 0 || row.focus_minutes > 0)
  const points = rows.map((row, index) => ({ row, x: rows.length > 1 ? index / (rows.length - 1) * width : width / 2, y: height - Math.max(0, Math.min(100, row.score)) / 100 * (height - 24) - 12 }))
  const active = points[Math.min(activeIndex, Math.max(0, points.length - 1))]
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const area = points.length ? `${line} L ${width} ${height} L 0 ${height} Z` : ''
  if (!hasData) return <div className="home-chart-empty"><div className="home-chart-empty-mark"><CircleDot size={19} /></div><b>روند هفتگی هنوز شکل نگرفته</b><p>{rows.length ? 'داده کافی برای رسم خطی معنادار وجود ندارد.' : 'اولین فعالیت‌هایت را ثبت کن تا نمودار واقعی شکل بگیرد.'}</p><div className="home-chart-empty-days">{rows.map((row) => <span key={row.date}>{WEEK_DAYS[new Date(row.date + 'T00:00:00').getDay()]}</span>)}</div></div>
  return <div className="home-chart">
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="نمودار فعالیت هفت روز اخیر">
      <defs><linearGradient id="home-area-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent-bright)" stopOpacity=".25" /><stop offset="1" stopColor="var(--accent-bright)" stopOpacity="0" /></linearGradient></defs>
      <path className="home-chart-area" d={area} />
      <path className="home-chart-grid" d={`M0 24 H${width} M0 82 H${width} M0 140 H${width}`} />
      <path className="home-chart-line" d={line} />
      {points.map((point, index) => <g key={point.row.date} className="home-chart-point" tabIndex={0} role="button" aria-label={`${formatDate(point.row.date)}؛ امتیاز ${point.row.score} درصد`} onMouseEnter={() => setActiveIndex(index)} onFocus={() => setActiveIndex(index)} onClick={() => setActiveIndex(index)}><circle cx={point.x} cy={point.y} r={activeIndex === index ? 6 : 4} /><title>{`${formatDate(point.row.date)} · ${point.row.score}%`}</title></g>)}
    </svg>
    <div className="home-chart-detail" aria-live="polite">{active ? <><b>{formatDate(active.row.date)}</b><span><Timer size={12} /> {formatNumber(active.row.focus_minutes)}′ Focus</span><span><CircleDot size={12} /> {active.row.completed}/{active.row.total_habits} عادت</span><span><ClipboardCheck size={12} /> {formatNumber(active.row.checklist_done)} چک‌لیست</span><span><Zap size={12} /> امتیاز {formatNumber(active.row.score)}</span></> : <span>برای دیدن جزئیات، یک روز را انتخاب کن.</span>}</div>
    <div className="home-chart-labels">{rows.map((row) => <span key={row.date}>{WEEK_DAYS[new Date(row.date + 'T00:00:00').getDay()]}</span>)}</div>
  </div>
}

function HomeMetric({ icon: Icon, label, value, hint, onClick }: HomeMetricProps) {
  return <button className="home-metric" onClick={onClick}><span className="home-metric-icon"><Icon size={17} /></span><span><small>{label}</small><b>{value}</b><em>{hint}</em></span><ArrowUpLeft size={14} /></button>
}

function QuickAction({ icon: Icon, label, hint, onClick }: { icon: typeof Timer; label: string; hint: string; onClick: () => void }) {
  return <button className="home-quick-action" onClick={onClick}><span><Icon size={18} /></span><b>{label}</b><small>{hint}</small></button>
}

function EventIcon({ kind }: { kind: HomeEventKind }) {
  if (kind === 'focus') return <Timer size={15} />
  if (kind === 'habit') return <CircleDot size={15} />
  if (kind === 'checklist') return <ClipboardCheck size={15} />
  if (kind === 'achievement') return <Trophy size={15} />
  return <Target size={15} />
}

function HomeSkeleton() {
  return <div className="home-skeleton" aria-busy="true"><div className="skeleton-home-header" /><div className="skeleton-home-chart" /><div className="skeleton-home-row"><div /><div /><div /><div /></div><div className="skeleton-home-panel" /></div>
}

function HomeError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="home-error"><CircleDot size={25} /><h2>Home در دسترس نیست</h2><p>{message}</p><button className="btn primary" onClick={onRetry}>تلاش دوباره</button></div>
}

function DailyReportDialog({ report, onClose }: { report: DailyReportResponse; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    await navigator.clipboard.writeText(report.text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }
  function download() {
    const blob = new Blob([report.text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `zentra-daily-report-${report.date}.txt`
    anchor.click()
    URL.revokeObjectURL(url)
  }
  return <div className="modal-backdrop" onClick={onClose}><div className="modal wide report-modal" role="dialog" aria-modal="true" aria-label="گزارش روز" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="بستن">×</button><span className="section-label">DAILY REPORT</span><h2>گزارش روز</h2><pre className="daily-report-preview">{report.text}</pre><div className="report-actions"><button className="btn primary" onClick={() => void copy()}>{copied ? 'کپی شد ✓' : 'کپی در کلیپ‌بورد'}</button><button className="btn ghost" onClick={download}>دانلود فایل txt</button></div></div></div>
}
