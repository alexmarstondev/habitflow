import { useEffect, useState, createElement } from 'react'
import {
  Apple, CalendarDays, Check, ClipboardCheck, Flame, Plus, Timer, ArrowUpLeft, CircleDot,
  CheckCircle2, Focus, ListChecks, Target, Trophy, Users, Utensils,
} from 'lucide-react'
import {
  getActivity, getDashboard, getDailyReport, getGoals, getNutritionDay, getOverview, toggleHabit,
  type ActivityEvent, type ActivityRow, type DailyReportResponse, type DashboardResponse, type Goal,
  type LevelInfo, type NutritionDay, type OverviewResponse,
} from '../api'
import type { View } from '../lib/nav'
import { Avatar } from '../components/Avatar'
import { ProgressRing } from '../components/ProgressRing'
import { Modal } from '../components/ui/Modal'
import { SectionHeader } from '../components/ui/SectionHeader'
import { StatBlock } from '../components/ui/StatBlock'
import { ListRow } from '../components/ui/ListRow'
import { StreakStrip } from '../components/ui/StreakStrip'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { toFaDigits } from '../lib/format'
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
const WEEK_DAY_BY_INDEX = [6, 0, 1, 2, 3, 4, 5]

const EVENT_ICONS: Record<ActivityEvent['type'], typeof Focus> = {
  focus: Focus, habit: CheckCircle2, checklist: ListChecks,
  calorie: Utensils, achievement: Trophy, challenge: Target, group: Users,
}

const EVENT_LABELS: Record<ActivityEvent['type'], string> = {
  focus: 'فوکوس', habit: 'عادت', checklist: 'چک‌لیست',
  calorie: 'تغذیه', achievement: 'دستاورد', challenge: 'چالش', group: 'گروه',
}

type NextAction = { key: string; label: string; hint: string; view: View; pending: number }

/**
 * Single prioritised suggestion. Fixed precedence (Section 9.1 item 4):
 * Focus > Habits > Checklist > Calories — never more than one suggestion.
 */
function nextActionFor(input: {
  viewingToday: boolean
  focusMinutes: number
  pendingHabits: number
  pendingChecklist: number
  nutrition?: NutritionDay | null
}): NextAction | null {
  if (!input.viewingToday) return null
  if (input.focusMinutes === 0) {
    return { key: 'focus', label: 'شروع Focus روزانه', hint: 'هنوز امروز فوکوسی ثبت نشده', view: 'focus', pending: 1 }
  }
  if (input.pendingHabits > 0) {
    return { key: 'habits', label: `${toFaDigits(String(input.pendingHabits))} عادت باقی‌مانده`, hint: 'عادت‌های امروز را کامل کن', view: 'habits', pending: input.pendingHabits }
  }
  if (input.pendingChecklist > 0) {
    return { key: 'checklist', label: `${toFaDigits(String(input.pendingChecklist))} مورد چک‌لیست باقی است`, hint: 'چک‌لیست امروز را تمام کن', view: 'checklist', pending: input.pendingChecklist }
  }
  const targets = input.nutrition?.targets
  if (targets && input.nutrition) {
    const consumed = input.nutrition.meals
      ? Object.values(input.nutrition.meals).flat().reduce((sum, entry) => sum + (entry.calories ?? 0), 0)
      : 0
    if (consumed < (targets.calories ?? 0)) {
      return { key: 'calories', label: 'ثبت وعده غذایی', hint: 'هدف کالری امروز هنوز کامل نشده', view: 'calories', pending: 1 }
    }
  }
  return null
}

export default function Dashboard({ onNavigate, data, loading, unread, onDateChange, onAddHabit, onOpenNotifications, onDashboardChanged }: Props) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [board, setBoard] = useState<DashboardResponse | null>(data)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)
  const [goals, setGoals] = useState<Goal[]>([])
  const [recent, setRecent] = useState<ActivityEvent[]>([])
  const [nutrition, setNutrition] = useState<NutritionDay | null>(null)
  const [twoWeeks, setTwoWeeks] = useState<ActivityRow[]>([])

  const [lastSynced, setLastSynced] = useState(data)
  if (data && data !== lastSynced) {
    setLastSynced(data)
    setBoard(data)
  }

  useEffect(() => {
    getOverview().then(setOverview).catch(() => setError('بارگذاری داشبورد ناموفق بود.'))
    getGoals().then(({ goals: nextGoals }) => setGoals(nextGoals.filter((goal) => !goal.done).slice(0, 3))).catch(() => undefined)
    getActivity(14).then((payload) => {
      setRecent(payload.events.slice(0, 5))
      setTwoWeeks(payload.days.slice(-14))
    }).catch(() => undefined)
    getNutritionDay().then(setNutrition).catch(() => undefined)
  }, [])

  const nextHabit = board?.habits.find((h) => !h.completed) ?? null

  async function completeNext() {
    if (!nextHabit || completing || !board) return
    setActionError('')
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
      setActionError('ثبت عادت انجام نشد؛ وضعیت قبلی حفظ شد.')
    } finally { setCompleting(false) }
  }

  async function openDailyReport() {
    if (reportBusy) return
    setActionError('')
    setReportBusy(true)
    try {
      setReport(await getDailyReport(board?.selected_date))
      setReportOpen(true)
    } catch {
      setActionError('گزارش روز بارگذاری نشد.')
    } finally {
      setReportBusy(false)
    }
  }

  if (error) return <ErrorState message={error} />
  if (loading || !overview || !board) return <DashSkeleton />

  const { profile, week_activity: week, focus } = overview
  const level: LevelInfo = profile.level
  const stats = board.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || ''
  const pending = stats.progress
  const weeklyAverage = week.length ? Math.round(week.reduce((sum, row) => sum + row.score, 0) / week.length) : 0
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current
  const hour = new Date().getHours()
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const viewingToday = board.selected_date === board.today
  const selectedDateLabel = viewingToday ? 'امروز' : board.selected_jalali_date
  const weekLabel = viewingToday ? 'این هفته' : 'هفته جاری · زمینه امروز'
  const pendingChecklist = board.checklist.filter((item) => !item.done).length
  const suggestion = nextActionFor({
    viewingToday,
    focusMinutes: focus.today_minutes,
    pendingHabits: stats.total_habits - stats.completed_habits,
    pendingChecklist,
    nutrition,
  })
  const streakDays = (twoWeeks.length ? twoWeeks : week).map((row) => ({ date: row.date, active: row.score > 0 }))
  const hasWeekData = week.some((row) => row.score > 0)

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
            <button aria-label="روز بعد" disabled={board.selected_date >= board.today} onClick={() => onDateChange?.(shiftDate(board.selected_date, 1))}><ChevronRightIcon /></button>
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
              {/* Left as local markup: `.dl-xp-bar i` is themed per-height in
                  Dashboard.css (and cyberpunk-2077 in themes.css), so swapping
                  in the ProgressBar primitive would need those rules rewritten
                  and cannot be visually verified here. */}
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
            {hasWeekData
              ? <><strong className="dash-score">{toFaDigits(String(weeklyAverage))}<small>٪</small></strong>
                <span className="dash-muted">میانگین عملکرد از داده‌های ثبت‌شده</span></>
              : <EmptyState title="هنوز داده‌ای برای این هفته ثبت نشده" description="اولین روز فعالیتت را ثبت کن تا نمودار هفته شکل بگیرد." action={<Button variant="primary" onClick={() => onNavigate('habits')}>ثبت اولین فعالیت</Button>} />}
          </div>
          <div className="dash-overview-chart" aria-label="فعالیت هفت روز اخیر">
            <div className="dash-chart-head"><span>فعالیت ۷ روز اخیر</span><button onClick={() => onNavigate('activity')}>جزئیات <ArrowUpLeft size={14} /></button></div>
            {hasWeekData
              ? <div className="week-bars">
                {week.map((row: ActivityRow) => (
                  <div
                    key={row.date}
                    className={`week-bar l${row.level}`}
                    role="img"
                    aria-label={`${row.date}: ${toFaDigits(String(row.score))} درصد پیشرفت`}
                    title={`${row.date} · ${row.score}%`}
                  >
                    <i style={{ height: `${Math.max(row.score, 4)}%` }} />
                    <small>{WEEK_DAYS[WEEK_DAY_BY_INDEX[new Date(row.date + 'T00:00:00').getDay()]]}</small>
                  </div>
                ))}
              </div>
              : <Skeleton height="120px" />}
          </div>
        </section>

        {unread > 0 && (
          <button className="dash-unread hover-lift" onClick={onOpenNotifications ?? (() => onNavigate('dashboard'))}>
            {toFaDigits(String(unread))} پیام جدید داری
          </button>
        )}
        {actionError && <p className="dash-inline-error" role="alert">{actionError}</p>}

        <section className="dash-today card hover-lift">
          <div className="dt-ring">
            <ProgressRing
              value={pending}
              size={148}
              label={submitted ? 'تحویل شد ✓' : 'در جریان'}
              className="dt-progress-ring"
            />
          </div>
          <div className="dt-body">
            <span className="section-label">TODAY&apos;S PROGRESS</span>
            <h2>{viewingToday ? 'پیشرفت امروز' : `پیشرفت ${selectedDateLabel}`}</h2>
            <p>{viewingToday ? (submitted ? 'امروز ثبت شد' : 'وضعیت امروزت را همین‌جا جلو ببر.') : 'این خلاصه از روز انتخاب‌شده است؛ اقدام بعدی فقط برای امروز فعال است.'}</p>
            <button className="dash-link dt-report-link" disabled={reportBusy} onClick={() => void openDailyReport()}>
              {reportBusy ? 'در حال بارگذاری…' : 'گزارش روز'}
            </button>
             <div className="dt-stats">
              <StatBlock label="عادت‌ها" value={<>{toFaDigits(String(stats.completed_habits))}/{toFaDigits(String(stats.total_habits))}</>} />
              <StatBlock label="چک‌لیست" value={<>{toFaDigits(String(stats.completed_checklist))}/{toFaDigits(String(stats.total_checklist))}</>} />
              <StatBlock label="فوکوس" value={<>{toFaDigits(String(focus.today_minutes))}′</>} />
              <StatBlock label="استریک" value={<>{toFaDigits(String(streak))} روز</>} />
            </div>
          </div>
          {!viewingToday ? (
            <button className="dt-next" onClick={() => onDateChange?.(board.today)}>
              <span className="dt-next-check"><CalendarDays size={15} /></span>
              <span className="dt-next-copy"><small>بازگشت به</small><b>امروز</b></span>
            </button>
          ) : suggestion ? (
            suggestion.key === 'habits' && nextHabit
              ? <button className={`dt-next ${celebrate ? 'celebrate' : ''}`} onClick={() => void completeNext()} disabled={completing}>
                <span className="dt-next-check">{completing ? '…' : <Check size={15} strokeWidth={3} />}</span>
                <span className="dt-next-copy"><small>گام بعدی</small><b>{nextHabit.name}</b></span>
              </button>
              : <button className="dt-next" onClick={() => onNavigate(suggestion.view)}>
                <span className="dt-next-check"><Timer size={15} /></span>
                <span className="dt-next-copy"><small>{suggestion.hint}</small><b>{suggestion.label}</b></span>
              </button>
          ) : (
            <button className="dt-next" onClick={() => onNavigate('progress')}>
              <span className="dt-next-check"><CircleDot size={15} /></span>
              <span className="dt-next-copy"><small>همه‌چیز ثبت شده</small><b>دیدن گزارش</b></span>
            </button>
          )}
        </section>

         <section className="dash-quick" aria-label="دسترسی سریع">
           <QuickCard icon={Timer} label="شروع Focus" hint="یک جلسه عمیق" onClick={() => onNavigate('focus')} />
           <QuickCard icon={Plus} label="افزودن عادت" hint="یک قدم جدید" onClick={onAddHabit ?? (() => onNavigate('habits'))} />
           <QuickCard icon={ClipboardCheck} label="چک‌لیست" hint="وظایف امروز" onClick={() => onNavigate('checklist')} />
           <QuickCard icon={Apple} label="ثبت غذا" hint="سفره امروز" onClick={() => onNavigate('calories')} />
         </section>
        </div>

        {/* Rail: momentum, recent activity, goals (Section 9.1 items 6–9) */}
        <aside className="dash-rail">
          <section className="dash-momentum card">
            <SectionHeader kicker="MOMENTUM" title="ریتم ۱۴ روز اخیر" action={<Flame size={19} className="dash-accent-icon" />} />
            <div className="momentum-stats"><div><b className="font-num">{toFaDigits(String(streak))}</b><span>روز پیوسته</span></div><div><b className="font-num">{toFaDigits(String(profile.checkin_streak.best))}</b><span>بهترین رکورد</span></div></div>
            <StreakStrip days={streakDays} />
          </section>

          <section className="dash-habits card">
            <div className="dw-head"><div><span className="section-label">HABIT SNAPSHOT</span><h2>عادت‌های امروز</h2></div><button className="dash-link" onClick={() => onNavigate('habits')}>مشاهده همه</button></div>
            <div className="habit-progress-line"><i style={{ width: `${stats.total_habits ? (stats.completed_habits / stats.total_habits) * 100 : 0}%` }} /></div>
            <b className="habit-count">{toFaDigits(String(stats.completed_habits))} / {toFaDigits(String(stats.total_habits))} انجام شده</b>
            <div className="habit-mini-list">{board.habits.slice(0, 3).map((habit) => <span key={habit.id} className={habit.completed ? 'done' : ''}><i aria-hidden="true">{habit.completed ? <Check size={13} /> : <CircleDot size={13} />}</i><b>{habit.name}</b></span>)}</div>
          </section>

          <section className="dash-recent card">
            <SectionHeader kicker="RECENT ACTIVITY" title="فعالیت‌های اخیر" action={<button className="dash-link" onClick={() => onNavigate('activity')}>همه</button>} />
            {recent.length === 0
              ? <EmptyState title="هنوز فعالیتی ثبت نشده" description="با شروع یک جلسه Focus یا انجام یک عادت، اینجا پر می‌شود." />
              : <ul className="dash-recent-list">{recent.map((event) => <li key={event.id}>
                <ListRow
                  icon={createElement(EVENT_ICONS[event.type] ?? CircleDot, { size: 15 })}
                  title={event.title}
                  subtitle={[EVENT_LABELS[event.type], event.subtitle].filter(Boolean).join(' · ')}
                  meta={event.durationMinutes ? `${toFaDigits(String(event.durationMinutes))}′` : undefined}
                  onClick={() => onNavigate('activity')}
                />
              </li>)}</ul>}
          </section>

         {goals.length > 0 && <section className="dash-goals card">
           <div className="dw-head"><div><span className="section-label">ACTIVE GOALS</span><h2>هدف‌های فعال</h2></div><button className="dash-link" onClick={() => onNavigate('progress')}>جزئیات ←</button></div>
           <div className="dash-goals-list">{goals.map((goal) => <button key={goal.id} className="dash-goal" onClick={() => onNavigate('progress')}><span className="dg-ico"><CircleDot size={18} /></span><span className="dg-copy"><small>{goal.category}</small><b>{goal.title}</b></span><span className="dg-pct">{toFaDigits(String(Math.round(goal.progress_pct)))}٪</span></button>)}</div>
         </section>}
        </aside>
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
  return <Modal open onClose={onClose} title="گزارش روز" className="wide report-modal">
    <span className="section-label">DAILY REPORT</span>
    <pre className="daily-report-preview">{report.text}</pre>
    <div className="report-actions">
      <Button variant="primary" onClick={() => void copy()}>{copied ? 'کپی شد ✓' : 'کپی در کلیپ‌بورد'}</Button>
      <Button variant="ghost" onClick={download}>دانلود فایل txt</Button>
    </div>
  </Modal>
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

function DashSkeleton() {
  return (
    <div className="dash-view dash-skeleton-view" role="status" aria-busy="true" aria-label="در حال بارگذاری داشبورد">
      <div className="stagger">
        <section className="dash-skeleton-hero card">
          <Skeleton width="52px" height="52px" radius="50%" />
          <div className="dash-skeleton-copy">
            <Skeleton width="88px" height="10px" />
            <Skeleton width="min(260px, 70%)" height="24px" />
            <Skeleton width="min(360px, 92%)" height="12px" />
          </div>
        </section>
        <section className="dash-skeleton-overview card">
          <div className="dash-skeleton-copy">
            <Skeleton width="92px" height="10px" />
            <Skeleton width="118px" height="42px" />
            <Skeleton width="80%" height="12px" />
          </div>
          <Skeleton className="dash-skeleton-chart" height="164px" />
        </section>
        <section className="dash-skeleton-priority card">
          <div className="dash-skeleton-copy">
            <Skeleton width="80px" height="10px" />
            <Skeleton width="min(250px, 72%)" height="20px" />
            <Skeleton width="min(340px, 90%)" height="12px" />
          </div>
          <Skeleton width="116px" height="40px" />
        </section>
        <section className="dash-skeleton-today card">
          <Skeleton width="104px" height="104px" radius="50%" />
          <div className="dash-skeleton-copy">
            <Skeleton width="150px" height="19px" />
            <Skeleton width="min(360px, 88%)" height="12px" />
            <div className="dash-skeleton-stats">
              <Skeleton height="42px" />
              <Skeleton height="42px" />
              <Skeleton height="42px" />
              <Skeleton height="42px" />
            </div>
          </div>
        </section>
        <div className="dash-skeleton-quick">
          <Skeleton height="78px" />
          <Skeleton height="78px" />
          <Skeleton height="78px" />
          <Skeleton height="78px" />
        </div>
      </div>
      <aside className="dash-rail">
        <section className="card dash-skeleton-panel">
          <Skeleton width="126px" height="12px" />
          <Skeleton width="180px" height="29px" />
          <Skeleton height="32px" />
        </section>
        <section className="card dash-skeleton-panel">
          <Skeleton width="120px" height="12px" />
          <Skeleton width="190px" height="20px" />
          <Skeleton height="6px" />
          <Skeleton height="14px" />
          <Skeleton height="42px" />
        </section>
        <section className="card dash-skeleton-panel">
          <Skeleton width="132px" height="12px" />
          <Skeleton width="176px" height="20px" />
          <Skeleton height="46px" />
          <Skeleton height="46px" />
        </section>
      </aside>
    </div>
  )
}
