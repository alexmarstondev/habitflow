import { useEffect, useState, type ReactNode } from 'react'
import { Check, Circle } from 'lucide-react'
import {
  getActivity, getDashboard, getDailyReport, getNutritionDay, getOverview, toggleHabit,
  type ActivityEvent, type ActivityRow, type DailyReportResponse,
  type DashboardResponse, type LevelInfo,
} from '../api'
import { qk, useApiQuery, useRefresh } from '../queries'
import type { View } from '../lib/nav'
import { Avatar } from '../components/ui/Avatar'
import { ProgressRing } from '../components/ui/ProgressRing'
import { Modal } from '../components/ui/Modal'
import { SectionHeader } from '../components/ui/SectionHeader'
import { StatBlock } from '../components/ui/StatBlock'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { ZentraIcon, type ZentraName } from '../components/ui/ZentraIcon'
import { LineChart } from '../components/ui/charts/line-chart'
import { Line } from '../components/ui/charts/line'
import { XAxis } from '../components/ui/charts/x-axis'
import { animatePageEnter, useCountThrough } from '../lib/motion/anime'
import { percentOf, toFaDigits } from '../lib/format'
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

const EVENT_ICON: Record<ActivityEvent['type'], ZentraName> = {
  focus: 'focus', habit: 'habit', checklist: 'checklist',
  calorie: 'calories', achievement: 'achievement', challenge: 'challenge', group: 'group',
}

const EVENT_LABELS: Record<ActivityEvent['type'], string> = {
  focus: 'تمرکز', habit: 'عادت', checklist: 'چک‌لیست',
  calorie: 'تغذیه', achievement: 'دستاورد', challenge: 'چالش', group: 'گروه',
}

/** Statuses the feed actually emits, rendered in Persian (Section 2/8). */
const EVENT_STATUS: Record<string, string> = {
  completed: 'تکمیل شد', submitted: 'ثبت شد', abandoned: 'رها شد',
}

/** شنبه → جمعه, the Persian week order; `day` is JS `Date.getDay()` (0=Sunday). */
const WEEK_RHYTHM: { day: number; label: string; name: string }[] = [
  { day: 6, label: 'ش', name: 'شنبه' },
  { day: 0, label: 'ی', name: 'یکشنبه' },
  { day: 1, label: 'د', name: 'دوشنبه' },
  { day: 2, label: 'س', name: 'سه‌شنبه' },
  { day: 3, label: 'چ', name: 'چهارشنبه' },
  { day: 4, label: 'پ', name: 'پنجشنبه' },
  { day: 5, label: 'ج', name: 'جمعه' },
]

type NextAction = {
  key: 'today' | 'focus' | 'habits' | 'checklist' | 'calories' | 'report'
  message: string
  cta: string
  view?: View
}

/**
 * One prioritised suggestion (Section 4). Fixed precedence — Focus > Habits >
 * Checklist > Calories — and never more than one primary action.
 */
function nextActionFor(input: {
  viewingToday: boolean
  submitted: boolean
  focusMinutes: number
  pendingHabits: number
  pendingChecklist: number
  caloriesShort: boolean
}): NextAction {
  if (!input.viewingToday) {
    return { key: 'today', message: 'در حال مرور روز دیگری هستی؛ اقدام بعدی فقط برای امروز است.', cta: 'بازگشت به امروز' }
  }
  if (input.submitted) {
    return { key: 'report', message: 'امروزت ثبت شد.', cta: 'گزارش روز' }
  }
  if (input.focusMinutes === 0) {
    return { key: 'focus', message: 'یک جلسه تمرکز امروز شروع کن', cta: 'شروع تمرکز', view: 'focus' }
  }
  if (input.pendingHabits > 0) {
    return {
      key: 'habits',
      message: `${toFaDigits(String(input.pendingHabits))} عادت برای تکمیل باقی مانده`,
      cta: 'ادامه بده',
      view: 'habits',
    }
  }
  if (input.pendingChecklist > 0) {
    return { key: 'checklist', message: 'چک‌لیست امروز ناقص است', cta: 'ادامه بده', view: 'checklist' }
  }
  if (input.caloriesShort) {
    return { key: 'calories', message: 'هدف کالری امروز هنوز کامل نشده', cta: 'ادامه بده', view: 'calories' }
  }
  return { key: 'report', message: 'همه‌چیز امروز ثبت شد.', cta: 'گزارش روز' }
}

function eventTime(iso: string): string {
  const value = new Date(iso)
  if (Number.isNaN(value.getTime())) return ''
  return toFaDigits(`${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`)
}

function dayLabel(dateKey: string, today: string): string {
  if (dateKey === today) return 'امروز'
  if (dateKey === shiftDate(today, -1)) return 'دیروز'
  const value = new Date(`${dateKey}T12:00:00`)
  if (Number.isNaN(value.getTime())) return dateKey
  return value.toLocaleDateString('fa-IR', { month: 'long', day: 'numeric' })
}

export default function Dashboard({ onNavigate, data, loading, unread, onDateChange, onOpenNotifications, onDashboardChanged }: Props) {
  const [board, setBoard] = useState<DashboardResponse | null>(data)
  const [actionError, setActionError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)

  const { data: overview, isError: overviewFailed } = useApiQuery(qk.overview, getOverview)
  const { data: activity } = useApiQuery(qk.activity(30), () => getActivity(30))
  const { data: nutrition } = useApiQuery(qk.nutritionDay, getNutritionDay)
  const refreshOverview = useRefresh(qk.overview)
  const error = overviewFailed && !overview ? 'بارگذاری داشبورد ناموفق بود.' : ''

  // The last 3–5, not a second full Activity page.
  const recent = (activity?.events ?? []).slice(0, 5)

  // Micro-motion (Anime.js): Home's activity feed is the one list without a
  // CSS stagger — reveal it once, when data actually lands. No-op when empty
  // or under reduced motion (handled inside the helper).
  useEffect(() => {
    animatePageEnter('.home-activity .activity-event', { delayStep: 45, duration: 340 })
  }, [recent.length])

  // Percent counts through on change (check-off, date switch) — never on load.
  // Both targets live past the loading gates below; a null board just skips.
  const boardPercent = board && board.stats.total_items > 0
    ? percentOf(board.stats.completed_items, board.stats.total_items)
    : null
  useCountThrough(boardPercent, '.home-status-pct', (v) => toFaDigits(String(Math.round(v))))
  // …and the hero ring's centre number ticks alongside it (the arc itself is
  // CSS-transitioned in motion.css).
  useCountThrough(boardPercent, '.home-hero .ring strong', (v) => `${toFaDigits(String(Math.round(v)))}%`)

  const [lastSynced, setLastSynced] = useState(data)
  if (data && data !== lastSynced) {
    setLastSynced(data)
    setBoard(data)
  }

  const nextHabit = board?.habits.find((h) => !h.completed) ?? null

  async function completeNext() {
    if (!nextHabit || completing || !board) return
    setActionError('')
    setCompleting(true)
    const prevBoard = board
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

      const fresh = await getDashboard()
      setBoard(fresh)
      onDashboardChanged?.(fresh)
      // Re-read the overview so the ring and focus counts follow the toggle. If
      // that refetch fails the query keeps the data it already holds, so a
      // completed habit can never knock the page over to an error state.
      void refreshOverview()
    } catch {
      setBoard(prevBoard)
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

  function runAction(action: NextAction) {
    if (action.key === 'report') { void openDailyReport(); return }
    if (action.key === 'today') { onDateChange?.(board?.today ?? ''); return }
    if (action.key === 'habits') { void completeNext(); return }
    if (action.view) onNavigate(action.view)
  }

  if (error) return <ErrorState message={error} />
  if (loading || !overview || !board) return <HomeSkeleton />

  const { profile, week_activity: week, focus } = overview
  const level: LevelInfo = profile.level
  const stats = board.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || ''
  const weeklyAverage = week.length ? Math.round(week.reduce((sum, row) => sum + row.score, 0) / week.length) : 0
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current
  const hour = new Date().getHours()
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const viewingToday = board.selected_date === board.today
  const selectedDateLabel = viewingToday ? 'امروز' : board.selected_jalali_date
  const pendingChecklist = board.checklist.filter((item) => !item.done).length
  const pendingHabits = stats.total_habits - stats.completed_habits
  const calories = nutrition && viewingToday ? nutrition.totals.calories : null
  const calorieTarget = nutrition?.targets.calories ?? 0
  const caloriesShort = calories !== null && calorieTarget > 0 && calories < calorieTarget

  const action = nextActionFor({
    viewingToday,
    submitted,
    focusMinutes: focus.today_minutes,
    pendingHabits,
    pendingChecklist,
    caloriesShort,
  })

  const todayPercent = percentOf(stats.completed_items, stats.total_items)
  const statusLine: ReactNode = stats.total_items > 0
    ? <span>امروز <b className="home-status-pct">{toFaDigits(String(todayPercent))}</b>٪ پیش رفتی</span>
    : 'امروزت رو شروع کن'

  // Today's real items — habits first, then checklist — as one ✓/○ list.
  const heroItems: { key: string; text: string; done: boolean }[] = [
    ...board.habits.slice(0, 3).map((habit) => ({ key: `h-${habit.id}`, text: habit.name, done: habit.completed ?? false })),
    ...board.checklist.slice(0, 3).map((item) => ({ key: `c-${item.id}`, text: item.text, done: item.done ?? false })),
  ].slice(0, 5)

  const groups: { date: string; events: ActivityEvent[] }[] = []
  for (const event of recent) {
    const date = event.occurredAt.slice(0, 10)
    const last = groups[groups.length - 1]
    if (last && last.date === date) last.events.push(event)
    else groups.push({ date, events: [event] })
  }

  return (
    <div className="home-view">
      {actionError && <p className="dash-inline-error" role="alert">{actionError}</p>}

      <HomeHeader
        profile={profile}
        firstName={firstName}
        hour={hour}
        jalali={jalali}
        statusLine={statusLine}
        level={level}
        streak={streak}
        unread={unread}
        board={board}
        selectedDateLabel={selectedDateLabel}
        onNavigate={onNavigate}
        onOpenNotifications={onOpenNotifications}
        onDateChange={onDateChange}
      />

      <div className="home-grid">
        <div className="home-primary">
          <TodayHero
            stats={stats}
            focusMinutes={focus.today_minutes}
            submitted={submitted}
            calories={calories}
            calorieTarget={calorieTarget}
            items={heroItems}
            onContinue={() => runAction(action)}
            busy={completing || reportBusy}
            celebrate={celebrate}
          />

          <NextActionCard action={action} onRun={() => runAction(action)} busy={completing || reportBusy} />

          <QuickActions onNavigate={onNavigate} />
        </div>

        <div className="home-rail">
          <MomentumCard
            streak={streak}
            best={profile.checkin_streak.best}
            weekly={weeklyAverage}
            hasWeekData={week.length > 0}
          />

          <WeeklyRhythm week={week} />

          <RecentActivity groups={groups} today={board.today} onNavigate={onNavigate} />
        </div>
      </div>

      {reportOpen && report && <DailyReportDialog report={report} onClose={() => setReportOpen(false)} />}
    </div>
  )
}

/* -------------------------------------------------------------------------
   1 — Personal header: who I am, real status, real date. No brand slogans,
   no level titles, no stock copy — name, numbers and the day selector only.
   ------------------------------------------------------------------------- */
function HomeHeader({
  profile, firstName, hour, jalali, statusLine, level, streak, unread, board,
  selectedDateLabel, onNavigate, onOpenNotifications, onDateChange,
}: {
  profile: { display_name: string; photo_url?: string | null; avatar_icon?: string | null }
  firstName: string
  hour: number
  jalali: string
  statusLine: ReactNode
  level: LevelInfo
  streak: number
  unread: number
  board: DashboardResponse
  selectedDateLabel: string
  onNavigate: (view: View) => void
  onOpenNotifications?: () => void
  onDateChange?: (date: string) => void
}) {
  const viewingToday = board.selected_date === board.today
  return (
    <header className="home-header">
      <button className="home-avatar-action" onClick={() => onNavigate('profile')} aria-label="ویرایش پروفایل و عکس">
        <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={profile.display_name} size={56} ring />
      </button>
      <div className="home-id">
        <h1>{firstName ? `${timeGreeting(hour)} ${firstName}` : 'خوش آمدی'}</h1>
        <p>
          {statusLine}
          {jalali && <span className="home-id-date">امروز {jalali}</span>}
        </p>
      </div>
      <div className="home-chips">
        <span className="home-chip">سطح {toFaDigits(String(level.level))}</span>
        <span className="home-chip is-streak">{toFaDigits(String(streak))} روز استمرار</span>
        {unread > 0 && (
          <button className="home-notice" onClick={onOpenNotifications ?? (() => onNavigate('dashboard'))}>
            {toFaDigits(String(unread))} پیام جدید
          </button>
        )}
      </div>
      {onDateChange && (
        <div className="home-date-nav" aria-label="انتخاب روز">
          <button aria-label="روز بعد" disabled={board.selected_date >= board.today}
            onClick={() => onDateChange(shiftDate(board.selected_date, 1))}>›</button>
          <b>{selectedDateLabel}</b>
          <button aria-label="روز قبل" disabled={!viewingToday && board.selected_date <= board.today}
            onClick={() => onDateChange(shiftDate(board.selected_date, -1))}>‹</button>
        </div>
      )}
    </header>
  )
}

/* -------------------------------------------------------------------------
   2 — Today hero: the dominant surface. Real ring, real counts, real
   ✓/○ list and one «ادامه بده» — nothing invented, nothing mocked.
   ------------------------------------------------------------------------- */
function TodayHero({
  stats, focusMinutes, submitted, calories, calorieTarget, items, onContinue, busy, celebrate,
}: {
  stats: DashboardResponse['stats']
  focusMinutes: number
  submitted: boolean
  calories: number | null
  calorieTarget: number
  items: { key: string; text: string; done: boolean }[]
  onContinue: () => void
  busy: boolean
  celebrate: boolean
}) {
  // Completed count ticks through the "n / m" line whenever a check-off lands.
  useCountThrough(stats.total_items > 0 ? stats.completed_items : null,
    '.hero-completion b',
    (v) => `${toFaDigits(String(Math.round(v)))} / ${toFaDigits(String(stats.total_items))}`)
  return (
    <section className="home-hero" aria-label="امروز">
      <div className="hero-top">
        <ProgressRing
          value={percentOf(stats.completed_items, stats.total_items)}
          size={132}
          label={submitted ? 'تحویل شد ✓' : 'در جریان'}
        />
        <div className="hero-copy">
          <span className="home-label">امروز</span>
          <p className="hero-completion">
            <b>{toFaDigits(String(stats.completed_items))} / {toFaDigits(String(stats.total_items))}</b> فعالیت کامل شده
          </p>
          <ProgressBar
            label="پیشرفت امروز"
            value={percentOf(stats.completed_items, stats.total_items)}
            showValue
          />
          <div className="hero-stats">
            <StatBlock label="تمرکز" value={<>{toFaDigits(String(focusMinutes))} دقیقه</>} />
            {/* A stat only appears when its denominator is real — no "۰ / ۰". */}
            {stats.total_habits > 0 && (
              <StatBlock label="عادت‌ها" value={<>{toFaDigits(String(stats.completed_habits))} / {toFaDigits(String(stats.total_habits))}</>} />
            )}
            {stats.total_checklist > 0 && (
              <StatBlock label="چک‌لیست" value={<>{toFaDigits(String(stats.completed_checklist))} / {toFaDigits(String(stats.total_checklist))}</>} />
            )}
            {calories !== null && (
              <StatBlock label="کالری" value={<>{toFaDigits(String(calories))}{calorieTarget > 0 && <> / {toFaDigits(String(calorieTarget))}</>}</>} />
            )}
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <ul className="hero-checklist">
          {items.map((item) => (
            <li key={item.key} className={item.done ? 'is-done' : ''}>
              <span className="hc-mark" aria-hidden="true">
                {item.done ? <Check size={13} /> : <Circle size={13} />}
              </span>
              <span className="hc-text">{item.text}</span>
              <span className="hc-state">{item.done ? 'انجام شد' : 'مانده'}</span>
            </li>
          ))}
        </ul>
      )}

      <Button variant="secondary" className={`hero-continue${celebrate ? ' celebrate' : ''}`}
        onClick={onContinue} disabled={busy}>
        ادامه بده
      </Button>
    </section>
  )
}

/* -------------------------------------------------------------------------
   3 — Next action: exactly one primary CTA, derived from real state.
   ------------------------------------------------------------------------- */
function NextActionCard({ action, onRun, busy }: { action: NextAction; onRun: () => void; busy: boolean }) {
  return (
    <section className="home-next" aria-label="قدم بعدی">
      <span className="home-label">قدم بعدی</span>
      <p className="next-message">{action.message}</p>
      <Button variant="primary" className="next-cta" onClick={onRun} disabled={busy}>
        {action.cta}
      </Button>
    </section>
  )
}

/* -------------------------------------------------------------------------
   4 — Quick actions: four destinations, line icons, labels — never emoji,
   never icon-only.
   ------------------------------------------------------------------------- */
function QuickActions({ onNavigate }: { onNavigate: (view: View) => void }) {
  const actions: { view: View; icon: ZentraName; label: string }[] = [
    { view: 'focus', icon: 'focus', label: 'شروع تمرکز' },
    { view: 'habits', icon: 'habit', label: 'ثبت عادت' },
    { view: 'checklist', icon: 'checklist', label: 'چک‌لیست' },
    { view: 'calories', icon: 'calories', label: 'ثبت وعده' },
  ]
  return (
    <nav className="home-quick" aria-label="دسترسی سریع">
      {actions.map(({ view, icon, label }) => (
        <button key={view} type="button" onClick={() => onNavigate(view)}>
          <ZentraIcon name={icon} size={16} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

/* -------------------------------------------------------------------------
   5 — Momentum: current streak, personal best and this week's consistency,
   as one compact surface (not three cards).
   ------------------------------------------------------------------------- */
function MomentumCard({ streak, best, weekly, hasWeekData }: { streak: number; best: number; weekly: number; hasWeekData: boolean }) {
  useCountThrough(streak, '.momentum-figures div:nth-child(1) b', (v) => toFaDigits(String(Math.round(v))))
  useCountThrough(best, '.momentum-figures div:nth-child(2) b', (v) => toFaDigits(String(Math.round(v))))
  useCountThrough(weekly, '.momentum-figures div:nth-child(3) b', (v) => `${toFaDigits(String(Math.round(v)))}٪`)
  return (
    <section className="home-momentum" aria-label="استمرار">
      <span className="home-label">استمرار</span>
      <div className="momentum-figures">
        <div><b>{toFaDigits(String(streak))}</b><span>روز جاری</span></div>
        <div><b>{toFaDigits(String(best))}</b><span>بهترین رکورد</span></div>
        <div><b>{toFaDigits(String(weekly))}٪</b><span>این هفته</span></div>
      </div>
      <ProgressBar label="نظم این هفته" value={weekly} showValue size="sm" />
      {!hasWeekData && <small className="momentum-empty">هنوز داده‌ای برای این هفته ثبت نشده.</small>}
    </section>
  )
}

/* -------------------------------------------------------------------------
   6 — Weekly rhythm: the real week scores as one compact trend line —
   no axes theatre, no decoration, شنبه → جمعه in Persian order.
   ------------------------------------------------------------------------- */
function WeeklyRhythm({ week }: { week: ActivityRow[] }) {
  const activeDays = week.filter((row) => row.score > 0).length
  const labelByDay = new Map(WEEK_RHYTHM.map(({ day, label }) => [day, label]))
  const rows = [...week]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => {
      const day = new Date(`${row.date}T12:00:00`).getDay()
      return { date: row.date, label: labelByDay.get(day) ?? row.date.slice(8), value: row.score }
    })
  return (
    <section className="home-week" aria-label="ریتم هفته">
      <span className="home-label">این هفته</span>
      {rows.length > 0 && (
        <div className="bklit-chart home-week-chart">
          <LineChart data={rows} xDataKey="date" dateLabels={rows.map((row) => row.label)} aspectRatio="3 / 1" animationDuration={700}
            margin={{ top: 16, right: 12, bottom: 24, left: 12 }}>
            <Line dataKey="value" strokeWidth={2} />
            <XAxis />
          </LineChart>
        </div>
      )}
      {activeDays === 0 && <small className="week-empty">هنوز داده‌ای برای این هفته ثبت نشده.</small>}
    </section>
  )
}

/* -------------------------------------------------------------------------
   7 — Recent activity: a real vertical timeline, last five events only.
   ------------------------------------------------------------------------- */
function RecentActivity({ groups, today, onNavigate }: {
  groups: { date: string; events: ActivityEvent[] }[]
  today: string
  onNavigate: (view: View) => void
}) {
  return (
    <section className="home-activity" aria-label="فعالیت‌های اخیر">
      <SectionHeader
        title="فعالیت‌های اخیر"
        action={<button className="dash-link" onClick={() => onNavigate('activity')}>همه</button>}
      />
      {groups.length === 0
        ? <EmptyState
            title="هنوز فعالیتی ثبت نشده"
            description="اولین قدم امروزت را بردار."
          />
        : groups.map((group) => (
          <div className="activity-day" key={group.date}>
            <h3>{dayLabel(group.date, today)}</h3>
            <ol className="activity-timeline">
              {group.events.map((event) => (
                <li className="activity-event" key={event.id}>
                  <span className="ae-time">{eventTime(event.occurredAt)}</span>
                  <span className="ae-mark" aria-hidden="true">
                    <ZentraIcon name={EVENT_ICON[event.type] ?? 'activity'} size={13} />
                  </span>
                  <button type="button" className="ae-body" onClick={() => onNavigate('activity')}>
                    <b>{event.title}</b>
                    <small>
                      {EVENT_LABELS[event.type]}
                      {event.subtitle ? ` · ${event.subtitle}` : ''}
                    </small>
                  </button>
                  <span className="ae-meta">
                    {event.durationMinutes ? `${toFaDigits(String(event.durationMinutes))} دقیقه` : (event.status ? EVENT_STATUS[event.status] : '')}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
    </section>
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
    <pre className="daily-report-preview">{report.text}</pre>
    <div className="report-actions">
      <Button variant="primary" onClick={() => void copy()}>{copied ? 'کپی شد ✓' : 'کپی در کلیپ‌بورد'}</Button>
      <Button variant="ghost" onClick={download}>دانلود فایل txt</Button>
    </div>
  </Modal>
}

function SkeletonBlock({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`home-skel ${className}`.trim()}>{children}</section>
}

/** Mirrors the real layout: header · hero · next · quick · rail. */
function HomeSkeleton() {
  return (
    <div className="home-view home-skeleton" role="status" aria-busy="true" aria-label="در حال بارگذاری خانه">
      <header className="home-header home-skel-head">
        <Skeleton width="56px" height="56px" radius="50%" />
        <div className="home-id home-skel-copy">
          <Skeleton width="min(240px, 60%)" height="24px" />
          <Skeleton width="160px" height="12px" />
        </div>
        <Skeleton width="96px" height="30px" radius="999px" />
      </header>

      <div className="home-grid">
        <div className="home-primary">
          <SkeletonBlock className="home-skel-hero">
            <Skeleton width="132px" height="132px" radius="50%" />
            <div className="home-skel-copy">
              <Skeleton width="80px" height="12px" />
              <Skeleton width="min(240px, 80%)" height="16px" />
              <Skeleton width="100%" height="8px" radius="999px" />
              <Skeleton width="100%" height="56px" />
            </div>
          </SkeletonBlock>
          <SkeletonBlock className="home-skel-next">
            <Skeleton width="72px" height="12px" />
            <Skeleton width="min(260px, 90%)" height="16px" />
            <Skeleton width="140px" height="42px" radius="var(--radius-md)" />
          </SkeletonBlock>
          <div className="home-skel-quick">
            <Skeleton height="44px" />
            <Skeleton height="44px" />
            <Skeleton height="44px" />
            <Skeleton height="44px" />
          </div>
        </div>

        <div className="home-rail">
          <SkeletonBlock>
            <Skeleton width="72px" height="12px" />
            <Skeleton width="100%" height="58px" />
          </SkeletonBlock>
          <SkeletonBlock>
            <Skeleton width="72px" height="12px" />
            <Skeleton width="100%" height="64px" />
          </SkeletonBlock>
          <SkeletonBlock>
            <Skeleton width="140px" height="22px" />
            <Skeleton width="100%" height="54px" />
            <Skeleton width="100%" height="54px" />
          </SkeletonBlock>
        </div>
      </div>
    </div>
  )
}
