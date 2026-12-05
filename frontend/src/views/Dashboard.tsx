import { useEffect, useState, type ReactNode } from 'react'
import { Check, Circle, Pause, Play } from 'lucide-react'
import {
  getActivity, getDashboard, getDailyReport, getNutritionDay, getOverview, saveNote, toggleHabit,
  type ActivityEvent, type ActivityRow, type DailyReportResponse,
  type DashboardResponse, type LevelInfo,
} from '../api'
import { qk, useApiQuery, useRefresh } from '../queries'
import type { View } from '../lib/nav'
import { Avatar } from '../components/ui/Avatar'
import { WelcomeArt } from '../components/Hero/WelcomeArt'
import { ProgressRing } from '../components/ui/ProgressRing'
import { DailyReportDialog } from '../components/DailyReportDialog'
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
import { PERSIAN_LATN, formatNumber, isoDay, parseDay, percentOf, toFaDigits } from '../lib/format'
import {
  RADIO_STATE_EVENT,
  describeTrack,
  emitRadioCommand,
  loadRadioPrefs,
  stationById,
  type RadioStateEventDetail,
} from '../lib/radio'
import { notifyNative } from '../lib/native'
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
  /** Guests get the radio card stripped — the guest banner promises no extras. */
  guestMode?: boolean
}

function shiftDate(date: string, amount: number): string {
  const value = parseDay(date)
  value.setDate(value.getDate() + amount)
  return isoDay(value)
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
 * Checklist — and never more than one primary action. Calories is a coming
 * soon destination, so it never becomes the thing Home pushes you toward.
 */
function nextActionFor(input: {
  viewingToday: boolean
  submitted: boolean
  focusMinutes: number
  pendingHabits: number
  pendingChecklist: number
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
  const value = parseDay(dateKey)
  if (Number.isNaN(value.getTime())) return dateKey
  return value.toLocaleDateString(PERSIAN_LATN, { month: 'long', day: 'numeric' })
}

export default function Dashboard({ onNavigate, data, loading, unread, onDateChange, onOpenNotifications, onDashboardChanged, guestMode = false }: Props) {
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
      notifyNative('habits', 'عادت ثبت شد', nextHabit.name)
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

  /** Complete a habit directly from Home, without opening the Habits route. */
  async function toggleOneHabit(habitId: string) {
    if (completing || !board) return
    const target = board.habits.find((h) => h.id === habitId)
    if (!target) return
    setActionError('')
    setCompleting(true)
    const prevBoard = board
    const nowDone = !target.completed
    setBoard({
      ...board,
      habits: board.habits.map((h) => h.id === habitId ? { ...h, completed: nowDone } : h),
      stats: {
        ...board.stats,
        completed_habits: Math.max(0, board.stats.completed_habits + (nowDone ? 1 : -1)),
        completed_items: Math.max(0, board.stats.completed_items + (nowDone ? 1 : -1)),
      },
    })
    try {
      await toggleHabit(habitId, board.today)
      const fresh = await getDashboard()
      setBoard(fresh)
      onDashboardChanged?.(fresh)
      void refreshOverview()
      if (nowDone) {
        notifyNative('habits', 'عادت ثبت شد', target.name)
        if (document.documentElement.dataset.motion !== 'reduced') {
          setCelebrate(true)
          window.setTimeout(() => setCelebrate(false), 950)
        }
      }
    } catch {
      setBoard(prevBoard)
      setActionError('ثبت عادت انجام نشد؛ وضعیت قبلی حفظ شد.')
    } finally {
      setCompleting(false)
    }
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
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const viewingToday = board.selected_date === board.today
  const selectedDateLabel = viewingToday ? 'امروز' : board.selected_jalali_date
  const pendingChecklist = board.checklist.filter((item) => !item.done).length
  const pendingHabits = stats.total_habits - stats.completed_habits
// Calories are a beta destination, and the backend happily answers with a
// default 2000 kcal day for anyone - so "the endpoint answered" is not the
// same as "the user is tracking calories". Show the number only when there is
// something real behind it; otherwise Today would advertise a metric the user
// never set up (directive 12: calories only if enabled/available).
const caloriesInUse = Boolean(nutrition && (
  nutrition.totals.calories > 0
  || nutrition.favorites.length > 0
  || nutrition.recent.length > 0
  || Object.values(nutrition.meals ?? {}).some((meal) => (meal.entries?.length ?? 0) > 0)
))
const calories = nutrition && caloriesInUse && viewingToday ? nutrition.totals.calories : null
const calorieTarget = nutrition && caloriesInUse ? nutrition.targets.calories : 0

  const action = nextActionFor({
    viewingToday,
    submitted,
    focusMinutes: focus.today_minutes,
    pendingHabits,
    pendingChecklist,
  })

  const todayPercent = percentOf(stats.completed_items, stats.total_items)
  const statusLine: ReactNode = stats.total_items > 0
    ? <span>امروز <b className="home-status-pct">{toFaDigits(String(todayPercent))}</b>% پیش رفتی</span>
    : 'امروزت رو شروع کن'

  // Today's real items — habits first, then checklist — as one ✓/○ list.
  const heroItems: { key: string; text: string; done: boolean; habitId?: string }[] = [
    ...board.habits.slice(0, 3).map((habit) => ({
      key: `h-${habit.id}`, text: habit.name, done: habit.completed ?? false, habitId: String(habit.id),
    })),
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

      {!guestMode && <HomeRadioCard />}

      <div className="home-grid">
        {/* The hero is the screen's one dominant surface, so it spans the full
            width instead of being boxed into a column. Everything else reads as
            supporting detail beneath it. */}
        <TodayHero
          stats={stats}
          focusMinutes={focus.today_minutes}
          submitted={submitted}
          calories={calories}
          calorieTarget={calorieTarget}
          items={heroItems}
          onToggleHabit={(id) => void toggleOneHabit(id)}
          onContinue={() => runAction(action)}
          busy={completing || reportBusy}
          celebrate={celebrate}
          level={level}
        />

        <JourneyCard streak={streak} onNavigate={onNavigate} />

        <div className="home-primary">
          <div className="home-today">
            <NextActionCard action={action} onRun={() => runAction(action)} busy={completing || reportBusy} />

            <MetricRings rings={[
              {
                key: 'focus',
                label: 'تمرکز',
                // A 60-minute day is the reference target; without a session yet
                // the honest answer is "nothing logged", not 0 of 60.
                value: focus.today_minutes > 0 ? percentOf(focus.today_minutes, 60) : null,
                caption: focus.today_minutes > 0
                  ? `${toFaDigits(String(focus.today_minutes))} از 60 دقیقه`
                  : 'هنوز ثبت نشده',
              },
              {
                key: 'habits',
                label: 'عادت‌ها',
                value: stats.total_habits > 0 ? percentOf(stats.completed_habits, stats.total_habits) : null,
                caption: stats.total_habits > 0
                  ? `${toFaDigits(String(stats.completed_habits))} از ${toFaDigits(String(stats.total_habits))}`
                  : 'هنوز عادتی نداری',
              },
              {
                key: 'calories',
                label: 'کالری',
                value: calories != null && calorieTarget > 0 ? percentOf(calories, calorieTarget) : null,
                caption: calories != null && calorieTarget > 0
                  ? `${formatNumber(calories)} از ${formatNumber(calorieTarget)}`
                  : 'کالری‌شمار فعال نیست',
              },
              {
                key: 'checklist',
                label: 'چک‌لیست',
                value: board.checklist.length > 0
                  ? percentOf(board.checklist.filter((item) => item.done).length, board.checklist.length)
                  : null,
                caption: board.checklist.length > 0
                  ? `${toFaDigits(String(board.checklist.filter((item) => item.done).length))} از ${toFaDigits(String(board.checklist.length))}`
                  : 'چک‌لیست خالی است',
              },
            ]} />
          </div>

          <QuickActions
            onNavigate={onNavigate}
            focusMinutes={focus.today_minutes}
            habits={{ done: stats.completed_habits, total: stats.total_habits }}
            checklist={{ done: stats.completed_checklist, total: stats.total_checklist }}
            caloriesActive={calories != null}
          />
        </div>

        <div className="home-rail">
          <NextRewardCard level={level} onNavigate={onNavigate} />

          <MomentumCard
            streak={streak}
            best={profile.checkin_streak.best}
            weekly={weeklyAverage}
            hasWeekData={week.length > 0}
          />

          <HomeCozyCard />

          <WeeklyRhythm week={week} />

          <DailyNoteCard key={board.selected_date} date={board.selected_date} initial={board.note} />

          <RecentActivity groups={groups} today={board.today} onNavigate={onNavigate} />
        </div>
      </div>

      {/* The personal dedication already lives in the sidebar footer
          (shell/Sidebar.tsx) and must not be repeated in page content. */}

      {reportOpen && report && <DailyReportDialog report={report} onClose={() => setReportOpen(false)} />}
    </div>
  )
}

/* -------------------------------------------------------------------------
   1 — Personal header: who I am, real status, real date. No brand slogans,
   no level titles, no stock copy — name, numbers and the day selector only.
   ------------------------------------------------------------------------- */
function HomeHeader({
  profile, firstName, jalali, statusLine, level, unread, board,
  selectedDateLabel, onNavigate, onOpenNotifications, onDateChange,
}: {
  profile: { display_name: string; photo_url?: string | null; avatar_icon?: string | null }
  firstName: string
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
      {/* Name comes from content (sr-only + the avatar), never an aria-label
          that can't contain the visible initials — keeps WCAG 2.5.3 intact. */}
      <button className="home-avatar-action" onClick={() => onNavigate('profile')}>
        <span className="sr-only">ویرایش پروفایل و عکس</span>
        <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={profile.display_name} size={56} ring />
      </button>
      <div className="home-id">
        <h1>{firstName ? `خوش آمدی، ${firstName}` : 'خوش آمدی'}</h1>
        <p>
          {statusLine}
          {jalali && <span className="home-id-date">امروز {jalali}</span>}
        </p>
      </div>
      <div className="home-meta">
        <div className="home-chips">
          <span className="home-chip">سطح {toFaDigits(String(level.level))}</span>
          {/* The streak used to sit here AND in the Momentum card - the same number
              twice on one screen. Momentum is its dedicated surface (current, best
              and the week's consistency), so the chip keeps level only. */}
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
      </div>
    </header>
  )
}

/* -------------------------------------------------------------------------
   2 — Today hero: the dominant surface. Real ring, real counts, real
   ✓/○ list and one «ادامه بده» — nothing invented, nothing mocked.
   ------------------------------------------------------------------------- */
function TodayHero({
  stats, focusMinutes, submitted, calories, calorieTarget, items, onContinue, onToggleHabit, busy, celebrate, level,
}: {
  stats: DashboardResponse['stats']
  focusMinutes: number
  submitted: boolean
  calories: number | null
  calorieTarget: number
  items: { key: string; text: string; done: boolean; habitId?: string }[]
  onContinue: () => void
  onToggleHabit?: (id: string) => void
  busy: boolean
  celebrate: boolean
  level: LevelInfo
}) {
  // Completed count ticks through the "n / m" line whenever a check-off lands.
  // Passing null leaves the static text alone: the animated writer would
  // otherwise recreate the very "n / 0" the guard below refuses to render.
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
          <span className="home-label">ماموریت امروز</span>
          {stats.total_items > 0 && (
            /* A completed count with no denominator is stale data, not progress.
               Rendering `3 / 0` claimed recorded work was unfinishable, so the
               ratio only appears when the day actually has items in it. */
            <p className="hero-completion">
              <b><bdi dir="ltr">{toFaDigits(String(stats.completed_items))} / {toFaDigits(String(stats.total_items))}</bdi></b> فعالیت کامل شده
            </p>
          )}
          <ProgressBar
            label="پیشرفت امروز"
            value={percentOf(stats.completed_items, stats.total_items)}
            showValue
          />
          <div className="hero-stats">
            <StatBlock label="تمرکز" value={<>{toFaDigits(String(focusMinutes))} دقیقه</>} />
            {/* A stat only appears when its denominator is real — no "0 / 0". */}
            {stats.total_habits > 0 && (
              <StatBlock label="عادت‌ها" value={<bdi dir="ltr">{toFaDigits(String(stats.completed_habits))} / {toFaDigits(String(stats.total_habits))}</bdi>} />
            )}
            {stats.total_checklist > 0 && (
              <StatBlock label="چک‌لیست" value={<bdi dir="ltr">{toFaDigits(String(stats.completed_checklist))} / {toFaDigits(String(stats.total_checklist))}</bdi>} />
            )}
            {calories !== null && (
              <StatBlock label="کالری" value={<bdi dir="ltr">{toFaDigits(String(calories))}{calorieTarget > 0 && ` / ${toFaDigits(String(calorieTarget))}`}</bdi>} />
            )}
          </div>
          {/* Real XP state: the level curve lives on the server, so the bar and
              the "to next level" copy are derived, never estimated here. */}
          <div className="hero-level">
            <div className="hero-level-head">
              <span>امتیاز تجربه</span>
              <bdi dir="ltr">
                {toFaDigits(String(level.xp_into_level))} / {toFaDigits(String(level.xp_into_level + level.xp_for_next))} XP
              </bdi>
            </div>
            <ProgressBar value={level.progress} />
            <small>تا مرحله بعد</small>
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <ul className="hero-checklist">
          {items.map((item) => {
            const mark = <span className="hc-mark" aria-hidden="true">
              {item.done ? <Check size={14} /> : <Circle size={14} />}
            </span>
            const text = <span className="hc-text">{item.text}</span>
            const state = <span className="hc-state">{item.done ? 'انجام شد' : 'مانده'}</span>
            return item.habitId ? (
              <li key={item.key} className={`is-toggle${item.done ? ' is-done' : ''}`}>
                <button type="button" className="hc-action" disabled={busy}
                  onClick={() => onToggleHabit?.(item.habitId!)}
                  aria-pressed={item.done}
                  aria-label={`${item.done ? 'لغو تکمیل' : 'تکمیل'} ${item.text}`}>
                  {mark}{text}{state}
                </button>
              </li>
            ) : (
              <li key={item.key} className={item.done ? 'is-done' : ''}>
                {mark}{text}{state}
              </li>
            )
          })}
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
   2b — Journey: the single place the mountain artwork lives on Home. It is a
   contained banner, never a page-wide wallpaper, and every figure is real.
   ------------------------------------------------------------------------- */
function JourneyCard({ streak, onNavigate }: {
  streak: number
  onNavigate: (view: View) => void
}) {
  return (
    <section className="home-journey" aria-label="مسیر پیشرفت">
      <div className="journey-art"><WelcomeArt /></div>
      <div className="journey-copy">
        <span className="home-label">مسیر تو</span>
        <h2>هر قدم کوچک، تو را بالاتر می برد.</h2>
        <p>
          {streak > 0
            ? `${toFaDigits(String(streak))} روز پیاپی تا امروز — همین مسیر را ادامه بده.`
            : 'امروز اولین قدم همین مسیر را شروع کن.'}
        </p>
        <Button variant="secondary" className="journey-cta" onClick={() => onNavigate('progress')}>
          ادامه مسیر
        </Button>
      </div>
    </section>
  )
}

/* The next level is a real reward: the remaining XP comes from the server's
   level curve. No invented currency, no fake countdown. */
function NextRewardCard({ level, onNavigate }: {
  level: LevelInfo
  onNavigate: (view: View) => void
}) {
  const remaining = Math.max(0, level.xp_for_next - level.xp_into_level)
  return (
    <section className="home-reward" aria-label="جایزه بعدی">
      <span className="reward-icon"><ZentraIcon name="achievement" size={22} /></span>
      <div className="reward-copy">
        <span className="home-label">جایزه بعدی</span>
        <b>مرحلهٔ بعدی</b>
        <small>{toFaDigits(String(remaining))} XP تا مرحله بعد</small>
      </div>
      <button className="reward-link" type="button"
        onClick={() => onNavigate('achievements')} aria-label="دستاوردها">›</button>
    </section>
  )
}

/* -------------------------------------------------------------------------
   3 — Next action: exactly one primary CTA, derived from real state.
   ------------------------------------------------------------------------- */
/* -------------------------------------------------------------------------
   Today's score — four rings, one hue each. Four identical green circles read as
   one number repeated; giving each domain its own colour is what makes the row
   scannable. Every figure is real data, and a metric with no denominator yet is
   reported as "not started" rather than drawn as 0%.
   ------------------------------------------------------------------------- */
type MetricRing = {
  key: 'focus' | 'habits' | 'calories' | 'checklist'
  label: string
  value: number | null
  caption: string
}

function MetricRings({ rings }: { rings: MetricRing[] }) {
  return (
    <div className="home-metrics">
      {rings.map((ring) => (
        <div key={ring.key} className={`metric-card is-${ring.key}`}>
          {ring.value == null
            /* role="img" because aria-label is prohibited on a bare div — the
               same shape ProgressRing uses, so the empty state is announced
               instead of being an unnamed node. */
            ? <div className="metric-empty" role="img" aria-label={`${ring.label}: هنوز داده‌ای ثبت نشده`} />
            : <ProgressRing value={ring.value} size={78} label={ring.label} />}
          <div className="metric-copy">
            <b>{ring.label}</b>
            <small>{ring.caption}</small>
          </div>
        </div>
      ))}
    </div>
  )
}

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
function QuickActions({ onNavigate, focusMinutes, habits, checklist, caloriesActive }: {
  onNavigate: (view: View) => void
  focusMinutes: number
  habits: { done: number; total: number }
  checklist: { done: number; total: number }
  caloriesActive: boolean
}) {
  // Icon + title + a real line of state. The subtitle is what turns four
  // identical pills into four distinct choices, and sourcing it from the same
  // board the rest of Home reads means it can never disagree with the hero.
  const pendingHabits = habits.total - habits.done
  const pendingChecklist = checklist.total - checklist.done
  const actions: { view: View; icon: ZentraName; label: string; hint: string }[] = [
    {
      view: 'focus', icon: 'focus', label: 'شروع تمرکز',
      hint: focusMinutes > 0 ? 'ادامه جلسه امروز' : 'حالت تمرکز عمیق',
    },
    {
      view: 'habits', icon: 'habit', label: 'ثبت عادت',
      hint: habits.total === 0 ? 'هنوز عادتی نداری'
        : pendingHabits > 0 ? `${toFaDigits(String(pendingHabits))} عادت مانده`
          : 'همه انجام شد',
    },
    {
      view: 'checklist', icon: 'checklist', label: 'چک‌لیست',
      hint: checklist.total === 0 ? 'چک‌لیست خالی است'
        : pendingChecklist > 0 ? `${toFaDigits(String(pendingChecklist))} کار مانده`
          : 'همه انجام شد',
    },
    {
      view: 'calories', icon: 'calories', label: 'ثبت وعده',
      hint: caloriesActive ? 'پیگیری کالری روز' : 'کالری‌شمار فعال نیست',
    },
  ]
  return (
    <nav className="home-quick" aria-label="دسترسی سریع">
      {actions.map(({ view, icon, label, hint }) => (
        <button key={view} type="button" onClick={() => onNavigate(view)}>
          <ZentraIcon name={icon} size={16} />
          <span className="quick-copy">
            <b>{label}</b>
            <small>{hint}</small>
          </span>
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
  useCountThrough(weekly, '.momentum-figures div:nth-child(3) b', (v) => `${toFaDigits(String(Math.round(v)))}%`)
  return (
    <section className="home-momentum" aria-label="استمرار">
      <span className="home-label">استمرار</span>
      <div className="momentum-figures">
        <div><b>{toFaDigits(String(streak))}</b><span>روز جاری</span></div>
        <div><b>{toFaDigits(String(best))}</b><span>بهترین رکورد</span></div>
        <div><b>{toFaDigits(String(weekly))}%</b><span>این هفته</span></div>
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
      const day = parseDay(row.date).getDay()
      return { date: row.date, label: labelByDay.get(day) ?? row.date.slice(8), value: row.score }
    })
  const best = rows.reduce((max, row) => Math.max(max, row.value), 0)

  return (
    <section className="home-week" aria-label="ریتم هفته">
      <div className="home-week-head">
        <span className="home-label">این هفته</span>
        {/* Only when the week actually has scores, so a zero can never be read
            as a measurement. */}
        {activeDays > 0 && <small>{toFaDigits(activeDays)} روز ثبت‌شده</small>}
      </div>

      {activeDays > 0 ? (
        <div className="bklit-chart home-week-chart">
          <LineChart data={rows} xDataKey="date" dateLabels={rows.map((row) => row.label)} aspectRatio="3 / 1" animationDuration={700}
            margin={{ top: 16, right: 12, bottom: 24, left: 12 }}>
            <Line dataKey="value" strokeWidth={2} />
            <XAxis />
          </LineChart>
          <span className="home-week-peak">بیشترین امتیاز هفته {toFaDigits(Math.round(best))}</span>
        </div>
      ) : (
        /* The old version dropped a single <small> into a panel reserved for a
           170px chart, which read as a broken render rather than an honest
           "nothing recorded yet". This states it and explains what will fill it. */
        <div className="week-empty">
          <p>هنوز چیزی برای این هفته ثبت نشده.</p>
          <span>با انجام یک عادت، یک تست یا یک جلسه تمرکز، ریتم هفته از همین‌جا شکل می‌گیرد.</span>
        </div>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------
   6b — Daily note. The backend has stored `day.note` all along (the Telegram
   flow asks for it, the daily report prints it) and `api.ts` had a `saveNote`
   wrapper with zero call sites, so the field was invisible from the web — a
   feature that existed everywhere except the screen people actually use.

   Saving is explicit (a button, never an invisible debounce) and a failure says
   so in place: text is never reported as stored while it is not.
   ------------------------------------------------------------------------- */
function DailyNoteCard({ date, initial }: { date: string; initial: string }) {
  const [text, setText] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  // Changing the viewed day remounts this card through its `key` (see the call
  // site), so there is no effect resetting state mid-typing — the editor is
  // seeded once, at mount, from the day it belongs to.

  const dirty = text !== saved

  async function save() {
    if (!dirty || status === 'saving') return
    setStatus('saving')
    try {
      const result = await saveNote(date, text.trim())
      setText(result.note)
      setSaved(result.note)
      setStatus('saved')
    } catch {
      // No toast that vanishes, no optimistic "saved" — the failure sits next to
      // the button with the text intact so it can be retried.
      setStatus('error')
    }
  }

  return (
    <section className="home-note" aria-label="یادداشت روز">
      <div className="home-note-head">
        <span className="home-label">یادداشت روز</span>
        {status === 'saving' && <small>در حال ذخیره…</small>}
        {status === 'saved' && !dirty && <small className="home-note-saved">ذخیره شد</small>}
      </div>
      <textarea
        className="home-note-input"
        value={text}
        rows={3}
        maxLength={500}
        aria-label={`یادداشت ${date}`}
        placeholder="امروز چه گذشت؟ یک خط هم که شده بنویس…"
        onChange={(event) => {
          setText(event.target.value)
          if (status === 'error') setStatus('idle')
        }}
      />
      <div className="home-note-actions">
        <Button
          variant="secondary"
          disabled={!dirty}
          loading={status === 'saving'}
          onClick={() => void save()}
        >
          ذخیره
        </Button>
        {status === 'error' && (
          <span className="home-note-error" role="alert">ذخیره نشد؛ متن پیش توست و دوباره می‌توانی تلاش کنی.</span>
        )}
        {dirty && status !== 'error' && <span className="home-note-hint">تغییرات هنوز ذخیره نشده</span>}
      </div>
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
                    <ZentraIcon name={EVENT_ICON[event.type] ?? 'activity'} size={14} />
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

/* -------------------------------------------------------------------------
   Home — live radio strip: what's on right now, one tap drives the shared
   shell player (no second audio element anywhere on the page).
   ------------------------------------------------------------------------- */
function HomeRadioCard() {
  const [prefs] = useState(() => loadRadioPrefs())
  const [state, setState] = useState<RadioStateEventDetail | null>(null)

  useEffect(() => {
    const onState = (event: Event) => setState((event as CustomEvent<RadioStateEventDetail>).detail)
    window.addEventListener(RADIO_STATE_EVENT, onState)
    emitRadioCommand({ type: 'status' })
    return () => window.removeEventListener(RADIO_STATE_EVENT, onState)
  }, [])

  const station = stationById(state?.stationId ?? prefs.stationId)
  const playing = state?.playing ?? false
  const trackLine = state?.track ? describeTrack(state.track) : null
  const line = trackLine ?? (playing ? 'پخش زندهٔ ایستگاه در جریان است' : `${station.genre} · پخش ۲۴ ساعته`)

  return (
    <section className="home-radio" aria-label="رادیوی زنترا">
      <span className="home-label">رادیو زنترا</span>
      <div className="home-radio-body">
        <span className="rp-art" aria-hidden="true">{station.mark}</span>
        <div className="home-radio-copy">
          <b>{station.title}</b>
          <small>{state?.loading ? 'در حال دریافت…' : line}</small>
        </div>
        <span className="home-radio-live" aria-hidden="true"><i />۲۴ ساعته</span>
        <button
          className="rp-play"
          aria-label={playing ? 'توقف پخش رادیو' : 'پخش رادیوی ۲۴ ساعته'}
          aria-pressed={playing}
          onClick={() => emitRadioCommand({ type: 'toggle' })}
        >
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------------------
   Home — the day's verse: a couplet from the public-domain Persian canon,
   rotated deterministically by the calendar day. Real literature with real
   attribution — never generated filler.
   ------------------------------------------------------------------------- */
const HOME_VERSES: { text: string; by: string }[] = [
  { text: 'بنی‌آدم اعضای یک پیکرند / که در آفرینش ز یک گوهرند', by: 'سعدی' },
  { text: 'بیا تا قدر یکدیگر بدانیم / که تا ناگه ز یکدیگر نمانیم', by: 'مولانا' },
  { text: 'الا یا ایها الساقی ادر کأساً و ناولها / که عشق آسان نمود اول ولی افتاد مشکل‌ها', by: 'حافظ' },
  { text: 'عبادت به جز خدمت خلق نیست / به تسبیح و سجاده و دلق نیست', by: 'سعدی' },
  { text: 'میازار موری که دانه‌کش است / که جان دارد و جان شیرین خوش است', by: 'فردوسی' },
  { text: 'اگر آن ترک شیرازی به دست آرد دل ما را / به خال هندویش بخشم سمرقند و بخارا را', by: 'حافظ' },
]

// Resolved once at module load (never inside render — the suite forbids
// impure calls there); one verse per calendar day.
const HOME_VERSE_INDEX = Math.floor(Date.now() / 86_400_000) % HOME_VERSES.length

function HomeCozyCard() {
  const verse = HOME_VERSES[HOME_VERSE_INDEX]
  return (
    <section className="home-cozy" aria-label="مصرع امروز">
      <span className="home-label">یک مصرع برای امروز</span>
      <blockquote>
        <p>{verse.text}</p>
        <footer>— {verse.by}</footer>
      </blockquote>
    </section>
  )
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
