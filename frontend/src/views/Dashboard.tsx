import { useEffect, useState } from 'react'
import {
  Apple, Check, ClipboardCheck, Clock, Flame, Plus, Timer, ArrowUpLeft, CircleDot,
} from 'lucide-react'
import {
  getDashboard, getDailyReport, getGoals, getOverview, toggleHabit,
  type ActivityRow, type DailyReportResponse, type DashboardResponse, type Goal, type LevelInfo, type OverviewResponse,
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

function shiftDate(date: string, amount: number): string {
  const value = new Date(`${date}T12:00:00`)
  value.setDate(value.getDate() + amount)
  return value.toISOString().slice(0, 10)
}

function timeGreeting(hour: number): string {
  return hour < 5 ? 'شب بخیر' : hour < 12 ? 'صبح بخیر' : hour < 17 ? 'وقت بخیر' : 'عصر بخیر'
}
const WEEK_DAYS = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش']

export default function Dashboard({ onNavigate, data, loading, unread, onDateChange, onAddHabit, onOpenNotifications, onDashboardChanged }: Props) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [board, setBoard] = useState<DashboardResponse | null>(data)
  const [error, setError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [goals, setGoals] = useState<Goal[]>([])

  const [lastSynced, setLastSynced] = useState(data)
  if (data && data !== lastSynced) {
    setLastSynced(data)
    setBoard(data)
  }

  useEffect(() => {
    getOverview().then(setOverview).catch(() => setError('بارگذاری داشبورد ناموفق بود.'))
    getGoals().then(({ goals: nextGoals }) => setGoals(nextGoals.filter((goal) => !goal.done).slice(0, 3))).catch(() => undefined)
  }, [])

  const nextHabit = board?.habits.find((h) => !h.completed) ?? null

  async function completeNext() {
    if (!nextHabit || completing || !board) return
    setCompleting(true)
    const prevBoard = board
    const prevOverview = overview
    setBoard({
      ...board,
      habits: board.habits.map((h) => h.id === nextHabit.id ? { ...h, completed: true } : h),
      stats: {
        ...board.stats,
        completed_habits: board.stats.completed_habits + 1,
        completed_items: board.stats.completed_items + 1,
        progress: board.stats.total_items > 0
          ? Math.round(((board.stats.completed_items + 1) / board.stats.total_items) * 100)
          : board.stats.progress,
      },
    })
    try {
      await toggleHabit(nextHabit.id, board.today)
      if (document.documentElement.dataset.motion !== 'reduced') {
        setCelebrate(true)
        window.setTimeout(() => setCelebrate(false), 950)
      }

      const [fresh, ov] = await Promise.all([getDashboard(), getOverview().catch(() => prevOverview)])
      setBoard(fresh)
      onDashboardChanged?.(fresh)
      if (ov) setOverview(ov)
    } catch {
      setBoard(prevBoard)
      setOverview(prevOverview)
    } finally { setCompleting(false) }
  }

  async function openDailyReport() {
    try {
      setReport(await getDailyReport(board?.selected_date))
      setReportOpen(true)
    } catch { setError('گزارش روز بارگذاری نشد.') }
  }

  if (error) return <div className="empty-state">{error}</div>
  if (loading || !overview || !board) return <DashSkeleton />

  const { profile, week_activity: week, focus } = overview
  const level: LevelInfo = profile.level
  const stats = board.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || ''
  const pending = stats.progress
  const weeklyAverage = week.length ? Math.round(week.reduce((sum, row) => sum + row.score, 0) / week.length) : 0
  const activeWeekDays = week.filter((row) => row.score > 0).length
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current
  const hour = new Date().getHours()
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const viewingToday = board.selected_date === board.today
  const selectedDateLabel = viewingToday ? 'امروز' : board.selected_jalali_date
  const weekLabel = viewingToday ? 'این هفته' : 'هفته جاری · زمینه امروز'

  return (
    <div className="dash-view">
      <div className="stagger">
        <header className="dash-hero">
          <div className="dash-identity">
            <button className="dash-avatar-action" onClick={() => onNavigate('profile')} aria-label="ویرایش پروفایل و عکس">
              <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={profile.display_name} size={72} ring />
              <span aria-hidden="true">ویرایش</span>
            </button>
            <div className="dash-greet">
              <span className="eyebrow">ZENTRA</span>
              <h1>{firstName ? `${timeGreeting(hour)} ${firstName}` : 'خوش آمدی'}</h1>
              <p className="dash-sub">{jalali && <>امروز <b>{jalali}</b> · </>} {submitted ? 'امروزت ثبت شده.' : 'یک قدم کوچک برای امروز انتخاب کن.'}</p>
            </div>
          </div>
          <div className="dash-date-nav" aria-label="انتخاب روز">
            <button aria-label="روز بعد" onClick={() => onDateChange?.(shiftDate(board.selected_date, 1))}><ChevronRightIcon /></button>
             <b>{selectedDateLabel}</b>
            <button aria-label="روز قبل" onClick={() => onDateChange?.(shiftDate(board.selected_date, -1))}><ChevronLeftIcon /></button>
          </div>

          <div className="dash-level card hover-lift">
            <div className="dl-badge">
              <span className="dl-mark"><CircleDot size={22} /></span>
              <div><small>سطح</small><b className="font-num">{level.level}</b></div>
            </div>
            <div className="dl-xp">
              <div className="dl-xp-top">
                <span>{level.title}</span>
                <span className="dl-xp-num font-num">{level.xp_into_level} / {level.xp_for_next}</span>
              </div>
              <div className="dl-xp-bar" role="progressbar" aria-valuenow={Math.round(level.progress)} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ width: `${Math.max(0, Math.min(100, level.progress))}%` }} />
              </div>
              <small className="dl-xp-sub">{Math.round(level.progress)}٪ تا سطح {level.level + 1} · {level.next_emoji} {level.next_title}</small>
            </div>
          </div>
        </header>

        <section className="dash-overview">
          <div className="dash-overview-copy">
            <span className="section-label">WEEKLY OVERVIEW</span>
             <h2>{weekLabel}</h2>
            <strong className="dash-score">{weeklyAverage}<small>٪</small></strong>
            <span className="dash-muted">میانگین عملکرد از داده‌های ثبت‌شده</span>
            <div className="dash-overview-meta"><span><Clock size={14} /> {focus.week_minutes} دقیقه تمرکز</span><span><Flame size={14} /> {activeWeekDays} روز فعال</span></div>
          </div>
           <div className="dash-overview-chart" aria-label="فعالیت هفت روز اخیر">
             <div className="dash-chart-head"><span>روند ۷ روز اخیر</span><button onClick={() => onNavigate('activity')}>جزئیات <ArrowUpLeft size={14} /></button></div>
             <WeekChart rows={week} />
           </div>
        </section>

        {unread > 0 && (
           <button className="dash-unread hover-lift" onClick={onOpenNotifications ?? (() => onNavigate('dashboard'))}>
            {unread} پیام جدید داری
          </button>
        )}

        <section className="dash-today card hover-lift">
          <div className="dt-ring">
            <ProgressRing pct={pending} done={submitted} />
          </div>
          <div className="dt-body">
            <span className="section-label">TODAY&apos;S PROGRESS</span>
             <h2>{viewingToday ? 'پیشرفت امروز' : `پیشرفت ${selectedDateLabel}`}</h2>
             <p>{viewingToday ? (submitted ? 'امروز ثبت شد' : 'وضعیت امروزت را همین‌جا جلو ببر.') : 'این خلاصه از روز انتخاب‌شده است؛ اقدام بعدی فقط برای امروز فعال است.'}</p>
             <button className="dash-link dt-report-link" onClick={() => void openDailyReport()}>گزارش روز</button>
             <div className="dt-stats">
              <button className="dt-stat" onClick={() => onNavigate('habits')}>
                <small>عادت‌ها</small><b className="font-num">{stats.completed_habits}/{stats.total_habits}</b>
              </button>
              <button className="dt-stat" onClick={() => onNavigate('checklist')}>
                <small>چک‌لیست</small><b className="font-num">{stats.completed_checklist}/{stats.total_checklist}</b>
              </button>
              <button className="dt-stat" onClick={() => onNavigate('focus')}>
                <small>فوکوس</small><b className="font-num">{focus.today_minutes}′</b>
              </button>
              <div className="dt-stat"><small>استریک</small><b className="font-num">{streak} روز</b></div>
            </div>
          </div>
          {nextHabit && (
            <button className={`dt-next ${celebrate ? 'celebrate' : ''}`} onClick={() => void completeNext()} disabled={completing || !viewingToday}>
              <span className="dt-next-check">{completing ? '…' : <Check size={15} strokeWidth={3} />}</span>
              <span className="dt-next-copy"><small>گام بعدی</small><b>{nextHabit.name}</b></span>
            </button>
          )}
        </section>

         <section className="dash-focus-panel card hover-lift">
           <div className="dash-focus-copy"><span className="section-label">FOCUS SESSION</span><h2>امروز چه چیزی را کامل می‌کنی؟</h2><p>{focus.today_minutes ? `${focus.today_minutes} دقیقه تمرکز ثبت شده؛ ادامه بده.` : 'یک پارت کوتاه برای کار مهم بعدی بساز.'}</p></div>
           <div className="dash-focus-action"><span className="focus-action-icon"><Timer size={20} /></span><div><b>شروع تمرکز</b><small>تایمر عمیق · ۲۵ دقیقه</small></div><button className="btn primary" onClick={() => onNavigate('focus')}>شروع <ArrowUpLeft size={15} /></button></div>
           <div className="dash-quick" aria-label="دسترسی سریع">
             <QuickCard icon={Plus} label="افزودن عادت" hint="یک قدم جدید" onClick={onAddHabit ?? (() => onNavigate('habits'))} />
             <QuickCard icon={ClipboardCheck} label="چک‌لیست" hint="وظایف امروز" onClick={() => onNavigate('checklist')} />
             <QuickCard icon={Apple} label="ثبت غذا" hint="سفره امروز" onClick={() => onNavigate('calories')} />
           </div>
         </section>

        <section className="dash-lower-grid">
          <div className="dash-momentum card">
            <div className="dw-head"><div><span className="section-label">MOMENTUM</span><h2>ریتم تو</h2></div><Flame size={19} className="dash-accent-icon" /></div>
            <div className="momentum-stats"><div><b className="font-num">{streak}</b><span>روز پیوسته</span></div><div><b className="font-num">{profile.checkin_streak.best}</b><span>بهترین رکورد</span></div></div>
            <div className="momentum-dots">{week.map((row) => <span key={row.date} className={row.score > 0 ? 'is-active' : ''} title={row.date} />)}</div>
          </div>
          <div className="dash-habits card">
            <div className="dw-head"><div><span className="section-label">HABIT SNAPSHOT</span><h2>عادت‌های امروز</h2></div><button className="dash-link" onClick={() => onNavigate('habits')}>مشاهده همه</button></div>
            <div className="habit-progress-line"><i style={{ width: `${stats.total_habits ? (stats.completed_habits / stats.total_habits) * 100 : 0}%` }} /></div>
            <b className="habit-count">{stats.completed_habits} / {stats.total_habits} انجام شده</b>
            <div className="habit-mini-list">{board.habits.slice(0, 3).map((habit) => <span key={habit.id} className={habit.completed ? 'done' : ''}><i aria-hidden="true">{habit.completed ? <Check size={13} /> : <CircleDot size={13} />}</i><b>{habit.name}</b></span>)}</div>
          </div>
         </section>

         {goals.length > 0 && <section className="dash-goals card">
           <div className="dw-head"><div><span className="section-label">ACTIVE GOALS</span><h2>هدف‌های فعال</h2></div><button className="dash-link" onClick={() => onNavigate('progress')}>جزئیات ←</button></div>
           <div className="dash-goals-list">{goals.map((goal) => <button key={goal.id} className="dash-goal" onClick={() => onNavigate('progress')}><span className="dg-ico"><CircleDot size={18} /></span><span className="dg-copy"><small>{goal.category}</small><b>{goal.title}</b></span><span className="dg-pct">{Math.round(goal.progress_pct)}٪</span></button>)}</div>
         </section>}

       </div>
       {reportOpen && report && <DailyReportDialog report={report} onClose={() => setReportOpen(false)} />}
     </div>
   )
 }

function WeekChart({ rows }: { rows: ActivityRow[] }) {
  const width = 360
  const height = 122
  const points = rows.map((row, index) => {
    const x = rows.length > 1 ? index / (rows.length - 1) * width : width / 2
    const y = height - Math.max(0, Math.min(100, row.score)) / 100 * (height - 18) - 9
    return { x, y, row }
  })
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const area = points.length ? `${line} L ${width} ${height} L 0 ${height} Z` : ''
  return <div className="week-line-chart">
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="نمودار فعالیت هفت روز اخیر">
      <defs><linearGradient id="home-chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent-bright)" stopOpacity=".28" /><stop offset="1" stopColor="var(--accent-bright)" stopOpacity="0" /></linearGradient></defs>
      <path className="week-chart-area" d={area} />
      <path className="week-chart-grid" d="M0 24 H360 M0 61 H360 M0 98 H360" />
      <path className="week-chart-line" d={line} />
      {points.map((point) => <circle key={point.row.date} className="week-chart-point" cx={point.x} cy={point.y} r="4"><title>{`${point.row.date} · ${point.row.score}%`}</title></circle>)}
    </svg>
    <div className="week-line-labels">{rows.map((row) => <span key={row.date}>{WEEK_DAYS[new Date(row.date + 'T00:00:00').getDay()]}</span>)}</div>
  </div>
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
  return <div className="modal-backdrop" onClick={onClose}>
    <div className="modal wide report-modal" role="dialog" aria-modal="true" aria-label="گزارش روز" onClick={(event) => event.stopPropagation()}>
      <button className="modal-close" onClick={onClose} aria-label="بستن">×</button>
      <span className="section-label">DAILY REPORT</span>
      <h2>گزارش روز</h2>
      <pre className="daily-report-preview">{report.text}</pre>
      <div className="report-actions">
        <button className="btn primary" onClick={() => void copy()}>{copied ? 'کپی شد ✓' : 'کپی در کلیپ‌بورد'}</button>
        <button className="btn ghost" onClick={download}>دانلود فایل txt</button>
      </div>
    </div>
  </div>
}

function ChevronLeftIcon() { return <span aria-hidden="true">‹</span> }
function ChevronRightIcon() { return <span aria-hidden="true">›</span> }

function QuickCard({ icon: Icon, label, hint, onClick }: {
  icon: typeof Flame
  label: string
  hint: string
  onClick: () => void
}) {
  return (
    <button className="dquick hover-lift" onClick={onClick}>
      <span className="dq-ico"><Icon size={18} strokeWidth={2} /></span>
      <span className="dq-label">{label}</span>
      <span className="dq-hint">{hint}</span>
    </button>
  )
}

function ProgressRing({ pct, done }: { pct: number; done: boolean }) {
  const radius = 62
  const circ = 2 * Math.PI * radius
  const value = Math.max(0, Math.min(100, pct))
  return (
    <div className="dp-ring">
      <svg viewBox="0 0 150 150" width={148} height={148} role="img" aria-label={`${value}%`}>
        <circle cx={75} cy={75} r={radius} className="ring-bg" />
        <circle cx={75} cy={75} r={radius} className="ring-fg" strokeDasharray={circ} strokeDashoffset={circ * (1 - value / 100)} />
      </svg>
      <div className="dp-ring-center">
        <b className="font-num">{value}%</b>
        <small>{done ? 'تحویل شد ✓' : 'در جریان'}</small>
      </div>
    </div>
  )
}

function DashSkeleton() {
  return (
    <div className="skeleton-view" aria-busy="true">
      <div className="skel skel-title" />
      <div className="skel-row"><div className="skel skel-tile" /><div className="skel skel-tile" /></div>
      <div className="skel skel-card tall" />
      <div className="skel skel-title" style={{ height: 70 }} />
    </div>
  )
}
