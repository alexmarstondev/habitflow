import { useEffect, useState } from 'react'
import {
  BarChart3, Check, ClipboardCheck, Clock, Flame, Timer,
} from 'lucide-react'
import {
  getDashboard, getOverview, toggleHabit,
  getActivity, getDailyReport, type ActivityRow, type ActivitySummary, type DashboardResponse, type LevelInfo, type OverviewResponse, type DailyReportResponse,
} from '../api'
import type { View } from '../lib/nav'
import './Dashboard.css'

type Props = {
  onNavigate: (view: View) => void
  data: DashboardResponse | null
  loading: boolean
  unread: number
  selectedDate?: string
  onDateChange?: (date: string) => void
}

function shiftDate(date: string, amount: number): string {
  const value = new Date(`${date}T12:00:00`)
  value.setDate(value.getDate() + amount)
  return value.toISOString().slice(0, 10)
}

/* A small rotating set of Farsi "mottos" so the home screen feels alive
   without changing on every refresh (deterministic per calendar day). */
const MOTTOS = [
  { text: 'امروز یک فرصت تازه برای جلو رفتنه' },
  { text: 'استریک‌ات منتظرته؛ نشکنش' },
  { text: 'قدم‌های کوچک، مسیرهای بزرگ' },
  { text: 'هر روز یک درصد بهتر' },
  { text: 'امروز روزِ رکورد زدنه' },
]

function timeGreeting(hour: number): string {
  return hour < 5 ? 'شب بخیر' : hour < 12 ? 'صبح بخیر' : hour < 17 ? 'وقت بخیر' : 'عصر بخیر'
}
function dayMotto(): { text: string } {
  return MOTTOS[Math.floor(Date.now() / 86_400_000) % MOTTOS.length]
}
const WEEK_DAYS = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش']

export default function Dashboard({ onNavigate, data, loading, unread, onDateChange }: Props) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [board, setBoard] = useState<DashboardResponse | null>(data)
  const [error, setError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const [activity, setActivity] = useState<{ days: ActivityRow[]; summary: ActivitySummary } | null>(null)
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [reportOpen, setReportOpen] = useState(false)

  const [lastSynced, setLastSynced] = useState(data)
  if (data && data !== lastSynced) {
    setLastSynced(data)
    setBoard(data)
  }

  useEffect(() => {
    getOverview().then(setOverview).catch(() => setError('بارگذاری داشبورد ناموفق بود.'))
    getActivity(30).then(({ days, summary }) => setActivity({ days, summary })).catch(() => undefined)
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

  const { profile, week_activity: week, focus, group_rank: groupRank } = overview
  const level: LevelInfo = profile.level
  const stats = board.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || ''
  const pending = stats.progress
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current
  const hour = new Date().getHours()
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const motto = dayMotto()
  const viewingToday = board.selected_date === board.today

  return (
    <div className="dash-view">
      <div className="stagger">
        <header className="dash-hero">
          <div className="dash-greet">
            <span className="eyebrow">ZENTRA</span>
            <h1>{firstName ? `${timeGreeting(hour)} ${firstName}` : 'خوش آمدی'}</h1>
            <p className="dash-sub">
              {jalali && <>امروز <b>{jalali}</b> · </>}
              <span className="dash-motto">{motto.text}</span>
            </p>
          </div>
          <div className="dash-date-nav" aria-label="انتخاب روز">
            <button aria-label="روز بعد" onClick={() => onDateChange?.(shiftDate(board.selected_date, 1))}><ChevronRightIcon /></button>
            <b>{viewingToday ? 'امروز' : board.selected_date}</b>
            <button aria-label="روز قبل" onClick={() => onDateChange?.(shiftDate(board.selected_date, -1))}><ChevronLeftIcon /></button>
          </div>

          <div className="dash-level card hover-lift">
            <div className="dl-badge">
              <span className="dl-emoji">{level.emoji}</span>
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

        {unread > 0 && (
          <button className="dash-unread hover-lift" onClick={() => onNavigate('dashboard')}>
            {unread} پیام جدید داری
          </button>
        )}

        <section className="dash-today card hover-lift">
          <div className="dt-ring">
            <ProgressRing pct={pending} done={submitted} />
          </div>
          <div className="dt-body">
            <span className="section-label">TODAY&apos;S PROGRESS</span>
            <h2>پیشرفت امروز</h2>
            <p>{submitted ? 'لیست امروز تحویل شد' : 'هنوز تحویل نشده — فرصت هست!'}</p>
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

        <section className="dash-quick" aria-label="دسترسی سریع">
          <QuickCard icon={Flame} label="عادت‌ها" hint="روزتو بساز" onClick={() => onNavigate('habits')} />
          <QuickCard icon={ClipboardCheck} label="چک‌لیست" hint="وظایف امروز" onClick={() => onNavigate('checklist')} />
          <QuickCard icon={Timer} label="تمرکز" hint="تمرکز عمیق" onClick={() => onNavigate('focus')} />
          <QuickCard icon={BarChart3} label="پیشرفت" hint="گزارش ماه" onClick={() => onNavigate('progress')} />
          <QuickCard icon={ClipboardCheck} label="گزارش روز" hint="کپی یا دانلود" onClick={() => void openDailyReport()} />
        </section>

        <section className="dash-week card">
          <div className="dw-head">
            <span className="section-label">THIS WEEK</span>
            <button className="dash-link" onClick={() => onNavigate('activity')}>نمایش کامل ←</button>
          </div>
          <div className="week-bars">
            {week.map((row: ActivityRow) => (
              <div key={row.date} className={`week-bar l${row.level}`} title={`${row.date} · ${row.score}%`}>
                <i style={{ height: `${Math.max(row.score, 4)}%` }} />
                <small>{WEEK_DAYS[new Date(row.date + 'T00:00:00').getDay()]}</small>
              </div>
            ))}
          </div>
          <div className="dw-foot">
            <span><Clock size={13} /> {focus.week_minutes} دقیقه فوکوس این هفته</span>
            {groupRank != null && <span><Flame size={13} /> رتبه گروه #{groupRank}</span>}
          </div>
        </section>

        {activity && <section className="dash-activity card">
          <div className="dw-head">
            <div><span className="section-label">MY ACTIVITY · 30 DAYS</span><h2>فعالیت من</h2></div>
            <button className="dash-link" onClick={() => onNavigate('activity')}>جزئیات ←</button>
          </div>
          <div className="dash-activity-grid">
            {activity.days.slice(-30).map((row) => (
              <span key={row.date} className={`activity-dot l${Math.min(4, Math.max(0, Math.ceil(row.score / 25)))}`}
                title={`${row.date} · ${row.score}%`} aria-label={`${row.date} · ${row.score}%`} />
            ))}
          </div>
          <div className="dash-activity-foot">
            <span>{activity.summary.active_days} روز فعال</span>
            <span>{activity.summary.total_xp.toLocaleString('fa-IR')} XP</span>
            <span>{activity.summary.total_focus_minutes} دقیقه تمرکز</span>
          </div>
        </section>}
      </div>
      {reportOpen && report && <DailyReportDialog report={report} onClose={() => setReportOpen(false)} />}
    </div>
  )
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
        <button className="btn3d" onClick={() => void copy()}>{copied ? 'کپی شد ✓' : 'کپی در کلیپ‌بورد'}</button>
        <button className="btn" onClick={download}>دانلود فایل txt</button>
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
