import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, Circle, Flame } from 'lucide-react'
import {
  getActivity, getCalendarHistory, getDashboard, getDailyReport, getFriends, getMyGroups, getNotifications,
  getNutritionDay, getOverview, isQueuedOffline, saveNote, toggleHabit,
  type ActivityEvent, type ActivityRow, type CalendarHistoryResponse, type CalendarHistoryRow, type DailyReportResponse,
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
import { PERSIAN_LATN, isoDay, parseDay, percentOf, toFaDigits } from '../lib/format'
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
  // The year graph reads a 371-day snapshot — 53 whole weeks need the window
  // start (up to six days before today - 364), so the first column is never
  // half-empty. A check-off changes today's cell, so the toggle paths below
  // invalidate it alongside the overview.
  const yearQuery = useApiQuery(qk.calendar(371), () => getCalendarHistory(371))
  const refreshOverview = useRefresh(qk.overview)
  const refreshCalendar = useRefresh(qk.calendar(371))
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
  // …and the hero ring's centre number ticks alongside it (the arc itself is
  // CSS-transitioned in motion.css). The ring is the ONE place a percentage
  // appears — the header, the bar and the counts report different things.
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
      await toggleHabit(nextHabit.id, board.today, true)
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
      void refreshCalendar()
    } catch (reason) {
      // Queued offline: the optimistic state above stays — it is what becomes
      // true as soon as the connection is back.
      if (isQueuedOffline(reason)) return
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
      await toggleHabit(habitId, board.today, nowDone)
      const fresh = await getDashboard()
      setBoard(fresh)
      onDashboardChanged?.(fresh)
      void refreshOverview()
      void refreshCalendar()
      if (nowDone) {
        notifyNative('habits', 'عادت ثبت شد', target.name)
        if (document.documentElement.dataset.motion !== 'reduced') {
          setCelebrate(true)
          window.setTimeout(() => setCelebrate(false), 950)
        }
      }
    } catch (reason) {
      if (isQueuedOffline(reason)) return // kept offline: the optimistic tick stays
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
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const viewingToday = board.selected_date === board.today
  const selectedDateLabel = viewingToday ? 'امروز' : board.selected_jalali_date
  // The streak card's "today" line: this week's row for today when the
  // overview carries one, else today's own stats — never the stats of a day
  // being reviewed, which would claim today's streak on yesterday's work.
  const todayRow = week.find((row) => row.date === board.today)
  const todayDone = Boolean(todayRow && todayRow.score > 0)
    || (viewingToday && (stats.completed_items > 0 || focus.today_minutes > 0 || submitted))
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
        level={level}
        unread={unread}
        board={board}
        selectedDateLabel={selectedDateLabel}
        onNavigate={onNavigate}
        onOpenNotifications={onOpenNotifications}
        onDateChange={onDateChange}
      />

      <div className="home-grid">
        {/* 1 — the streak section comes FIRST (correction-plan step 1): the
            run as one dominant number plus this week's bars plus the compact
            year grid beside it — «هر دو باهم», never either/or — and ZENTRA
            PLACE surfacing the social layer the server already has. */}
        <div className="home-streak">
          <StreakCard
            streak={streak}
            best={profile.checkin_streak.best}
            week={week}
            today={board.today}
            todayDone={todayDone}
          />

          <YearHeatmap history={yearQuery.data} failed={yearQuery.isError} />

          <ZentraPlace onNavigate={onNavigate} onOpenNotifications={onOpenNotifications} />
        </div>

        {/* 2 — today's mission: the ring, the real counts, the ✓/○ list. */}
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

        {/* 3 — the decision (one CTA), the four doors and the day's note:
             everything that reports a number lives in the band above or the
             hero beside it. */}
        <div className="home-primary">
          <NextActionCard action={action} onRun={() => runAction(action)} busy={completing || reportBusy} />

          <QuickActions
            onNavigate={onNavigate}
            focusMinutes={focus.today_minutes}
            habits={{ done: stats.completed_habits, total: stats.total_habits }}
            checklist={{ done: stats.completed_checklist, total: stats.total_checklist }}
            caloriesActive={calories != null}
          />

          <DailyNoteCard key={board.selected_date} date={board.selected_date} initial={board.note} />
        </div>

        {/* 4 — the small chart and the last five events. */}
        <div className="home-rail">
          <WeeklyRhythm week={week} />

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
   1 — Personal header: the day first (that is what this screen is for), the
   person's name as the identity line. No welcome, no brand slogans, no level
   titles — the date, the name and the day selector only.
   ------------------------------------------------------------------------- */
function HomeHeader({
  profile, firstName, jalali, level, unread, board,
  selectedDateLabel, onNavigate, onOpenNotifications, onDateChange,
}: {
  profile: { display_name: string; photo_url?: string | null; avatar_icon?: string | null }
  firstName: string
  jalali: string
  level: LevelInfo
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
      {/* The masthead owns the mountain artwork (the one place it exists) and
          the date above it: content is lifted with z-index, the art is
          masked so it fades out before the cards below. */}
      <WelcomeArt />
      {/* Name comes from content (sr-only + the avatar), never an aria-label
          that can't contain the visible initials — keeps WCAG 2.5.3 intact. */}
      <button className="home-avatar-action" onClick={() => onNavigate('profile')}>
        <span className="sr-only">ویرایش پروفایل و عکس</span>
        <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={profile.display_name} size={56} ring />
      </button>
      <div className="home-id">
        {/* The identity line, not a greeting: the person is named without the
            welcome that used to push the real date down the hierarchy. */}
        {firstName && <span className="home-id-name">{firstName}</span>}
        <h1>
          {viewingToday ? 'امروز' : 'مرور'}{' '}
          {/* The date, never the progress: the hero ring already reports how
              far today has come, and two percentages on one screen disagree
              the moment either of them lags behind. */}
          {viewingToday
            ? (jalali && <span className="home-id-date">{jalali}</span>)
            : <span className="home-id-date">{selectedDateLabel}</span>}
        </h1>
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
   5 — Streak: the streak experience. The current run is the dominant number,
   beside the personal best; this week appears as seven real day-bars, today
   states whether it is logged, and the next milestone shows how far the run
   still has to go — one surface, not a row of dashboard digits.
   ------------------------------------------------------------------------- */

/** Milestone ladder: reachable early, then spaced so each new one is a real
 *  achievement rather than an increment. */
const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365]

function StreakCard({ streak, best, week, today, todayDone }: {
  streak: number
  best: number
  week: ActivityRow[]
  today: string
  todayDone: boolean
}) {
  useCountThrough(streak, '.momentum-count', (v) => toFaDigits(String(Math.round(v))))
  const hasWeekData = week.length > 0
  const rowByDay = new Map(week.map((row) => [parseDay(row.date).getDay(), row]))
  const next = MILESTONES.find((milestone) => milestone > streak) ?? null
  const reached = MILESTONES.includes(streak) ? streak : null
  const base = [...MILESTONES].reverse().find((milestone) => milestone <= streak) ?? 0
  const progress = next ? Math.round(((streak - base) / (next - base)) * 100) : 0
  return (
    <section className="home-momentum" aria-label="استمرار">
      <div className="momentum-head">
        <span className="home-label">استمرار</span>
        <Flame size={16} aria-hidden="true" />
      </div>

      <div className="momentum-hero">
        <b className="momentum-count">{toFaDigits(String(streak))}</b>
        <div className="momentum-hero-copy">
          <span>روز جاری</span>
          <small>{`بهترین رکورد ${toFaDigits(String(best))} روز`}</small>
        </div>
        {/* Reaching a milestone is reported exactly when the run sits on it —
            a claim the data itself makes, never a celebration for yesterday. */}
        {reached !== null && (
          <span className="momentum-badge">{`پل ${toFaDigits(String(reached))} ثبت شد`}</span>
        )}
      </div>

      {/* This week as seven real bars, شنبه → جمعه: the weekly indicator is
          the days you actually showed up, not an average of them. */}
      <div className="momentum-week">
        {WEEK_RHYTHM.map(({ day, label, name }) => {
          const row = rowByDay.get(day)
          const future = Boolean(row && row.date > today)
          const active = Boolean(row && row.score > 0)
          return (
            <span key={day}
              className={`momentum-day${active ? ' is-active' : ''}${future ? ' is-future' : ''}`}
              title={name}>
              <i aria-hidden="true" />
              {label}
            </span>
          )
        })}
      </div>

      <p className={`momentum-today${todayDone ? ' is-done' : ''}`}>
        {todayDone ? <Check size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
        {todayDone ? 'امروز ثبت شد' : 'امروز هنوز ثبت نشده'}
      </p>

      {next !== null && (
        <div className="momentum-next">
          <ProgressBar
            label={`${toFaDigits(String(next - streak))} روز تا پل ${toFaDigits(String(next))}`}
            value={progress}
            showValue
            size="sm"
          />
        </div>
      )}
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
   6a — Year graph: the last twelve months as one GitHub-style contribution
   grid. Every cell is a real day from /api/calendar/history — habit
   completion sets the intensity, focus minutes and checklist keep a day
   that had other work from reading as empty. Month labels appear only
   where they fit, and the hovered day is spelled out above the grid
   rather than living in a tooltip alone.
   ------------------------------------------------------------------------- */

const YEAR_MONTH = new Intl.DateTimeFormat(PERSIAN_LATN, { month: 'long' })
const YEAR_DAY = new Intl.DateTimeFormat(PERSIAN_LATN, { month: 'long', day: 'numeric' })
const YEAR_MONTH_KEY = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' })

type YearCell = { date: string; level: string; title: string | null }

function yearLevel(row: CalendarHistoryRow | undefined, future: boolean): string {
  if (future) return 'is-future'
  if (!row) return 'is-off'
  const pct = percentOf(row.completed, row.total_habits)
  const active = pct > 0 || (row.focus_minutes ?? 0) > 0 || (row.checklist?.done ?? 0) > 0
  if (!active) return 'is-off'
  if (row.total_habits > 0 && pct === 100) return 'is-perfect'
  if (pct >= 75) return 'is-high'
  if (pct >= 50) return 'is-mid'
  if (pct >= 25) return 'is-low'
  return 'is-trace'
}

/** One line of real detail for a day: habits first, then the other work that
 *  day — each combination is its own sentence so no branch invents a number. */
function yearDetail(row: CalendarHistoryRow | undefined, date: string): string {
  const day = YEAR_DAY.format(parseDay(date))
  if (!row) return `${day} · بدون فعالیت`
  const focus = row.focus_minutes ?? 0
  const listed = row.checklist?.done ?? 0
  const pct = percentOf(row.completed, row.total_habits)
  if (row.total_habits > 0 && pct > 0) {
    const habits = `${toFaDigits(row.completed)} / ${toFaDigits(row.total_habits)} عادت`
    return focus > 0
      ? `${day} · ${habits} · ${toFaDigits(focus)} دقیقه تمرکز`
      : `${day} · ${habits}`
  }
  if (focus > 0) return `${day} · ${toFaDigits(focus)} دقیقه تمرکز`
  if (listed > 0) return `${day} · ${toFaDigits(listed)} مورد چک‌لیست`
  return `${day} · بدون فعالیت`
}

/**53 whole weeks, Saturday → Friday, aligned to the Persian week. */
function buildYear(history: CalendarHistoryResponse | undefined) {
  if (!history) return null
  const byDate = new Map(history.days.map((row) => [row.date, row]))
  const end = parseDay(history.today)
  end.setDate(end.getDate() + ((5 - end.getDay() + 7) % 7))
  const start = parseDay(history.today)
  start.setDate(start.getDate() - 364)
  start.setDate(start.getDate() - ((start.getDay() + 1) % 7))
  const cells: YearCell[] = []
  const marks: { col: number; label: string }[] = []
  const cursor = new Date(start)
  let col = -1
  let lastMark = -99
  let monthKey = ''
  let activeDays = 0
  while (cursor <= end) {
    if (cursor.getDay() === 6) col += 1
    const date = isoDay(cursor)
    const row = byDate.get(date)
    const future = date > history.today
    const key = YEAR_MONTH_KEY.format(cursor)
    if (key !== monthKey) {
      monthKey = key
      // A Persian month name is wider than its ~4.3 columns, so a label only
      // lands when the previous one has room to clear — months alternate
      // instead of colliding, and future months are never labelled.
      if (!future && col - lastMark >= 6) {
        lastMark = col
        marks.push({ col, label: YEAR_MONTH.format(cursor) })
      }
    }
    const level = yearLevel(row, future)
    if (level !== 'is-off' && level !== 'is-future') activeDays += 1
    cells.push({ date, level, title: future ? null : yearDetail(row, date) })
    cursor.setDate(cursor.getDate() + 1)
  }
  return { cols: col + 1, cells, marks, activeDays }
}

function YearHeatmap({ history, failed }: { history?: CalendarHistoryResponse; failed?: boolean }) {
  const [hover, setHover] = useState<string | null>(null)
  const model = useMemo(() => buildYear(history), [history])
  const readout = hover ?? (model ? `${toFaDigits(model.activeDays)} روز فعال` : '')
  return (
    <section className="home-year" aria-label="نمودار فعالیت سال اخیر">
      <div className="year-head">
        <span className="home-label">سال اخیر</span>
        <span className="year-readout">{readout}</span>
      </div>

      {failed ? (
        /* status, not alert: the graph failing must be visible without
           hijacking the page's alert channel, which in-place form errors own. */
        <p className="year-fallback" role="status">نمودار سال بارگذاری نشد.</p>
      ) : !model ? (
        <Skeleton height="118px" />
      ) : (
        <>
          <div className="year-scroll">
            <div className="year-body">
              <div className="year-months" style={{ gridTemplateColumns: `repeat(${model.cols}, minmax(0, 1fr))` }}>
                {model.marks.map((mark) => (
                  <span key={mark.col} style={{ gridColumn: mark.col + 1 }}>{mark.label}</span>
                ))}
              </div>
              <div className="year-days" aria-hidden="true">
                {WEEK_RHYTHM.map(({ day, label }) => <span key={day}>{label}</span>)}
              </div>
              <div
                className="year-cells"
                style={{ gridTemplateColumns: `repeat(${model.cols}, minmax(0, 1fr))` }}
                role="img"
                aria-label="نمودار فعالیت سال اخیر"
              >
                {model.cells.map((cell) => (
                  <span
                    key={cell.date}
                    className={`year-cell ${cell.level}`}
                    title={cell.title ?? undefined}
                    onMouseEnter={cell.title ? () => setHover(cell.title) : undefined}
                    onMouseLeave={cell.title ? () => setHover(null) : undefined}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="year-legend" aria-hidden="true">
            <span>کم</span>
            <i className="is-trace" /><i className="is-low" /><i className="is-mid" />
            <i className="is-high" /><i className="is-perfect" />
            <span>زیاد</span>
          </div>
        </>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------
   6a-b — ZENTRA PLACE: the social layer surfaced on Home (correction-plan
   step 1, item 6). It reads only state the server already exposes — incoming
   friend requests, unread notifications, a group's running shared timer — so
   nothing here invents an event kind or a network. When none of that exists,
   the panel says so instead of drawing an empty box.
   ------------------------------------------------------------------------- */
function ZentraPlace({ onNavigate, onOpenNotifications }: {
  onNavigate: (view: View) => void
  onOpenNotifications?: () => void
}) {
  const friends = useApiQuery(qk.friends, getFriends)
  const notes = useApiQuery(qk.notifications, getNotifications)
  const groups = useApiQuery(qk.myGroups, getMyGroups)

  const pending = friends.isLoading || notes.isLoading || groups.isLoading

  const rows: { key: string; icon: ZentraName; text: string; meta?: string; go: () => void }[] = []
  // A person waiting on your answer outranks a running clock, which outranks
  // an informational notice — order is what the panel shows when all three
  // exist at once.
  for (const person of (friends.data?.incoming ?? []).slice(0, 2)) {
    rows.push({
      key: `req-${person.user_id}`,
      icon: 'friends',
      text: `${person.name} درخواست دوستی داد`,
      go: () => onNavigate('friends'),
    })
  }
  for (const group of (groups.data?.groups ?? []).filter((item) => item.minutes_left > 0).slice(0, 1)) {
    rows.push({
      key: `timer-${group.id}`,
      icon: 'focus',
      text: `تایمر مشترک «${group.title}»`,
      meta: `${toFaDigits(String(group.minutes_left))} دقیقه مانده`,
      go: () => onNavigate('groups'),
    })
  }
  for (const note of (notes.data?.notifications ?? []).filter((item) => !item.read).slice(0, 2)) {
    rows.push({
      key: `note-${note.id}`,
      icon: 'bell',
      text: note.title,
      // Same fallback as the header's notice chip: without a notification
      // centre to open, the click lands on Home rather than doing nothing.
      go: () => (onOpenNotifications ? onOpenNotifications() : onNavigate('dashboard')),
    })
  }
  const shown = rows.slice(0, 4)

  return (
    <section className="home-place" aria-label="بخش اجتماعی زنترا">
      <div className="place-head">
        <span className="home-label">ZENTRA PLACE</span>
        {shown.length > 0 && <small>{toFaDigits(String(shown.length))} تازه</small>}
      </div>

      {pending ? (
        <Skeleton height="74px" />
      ) : shown.length === 0 ? (
        <p className="place-empty">هنوز خبر تازه‌ای نیست</p>
      ) : (
        <ul className="place-list">
          {shown.map((row) => (
            <li key={row.key}>
              <button type="button" onClick={row.go}>
                <span className="place-mark" aria-hidden="true">
                  <ZentraIcon name={row.icon} size={14} />
                </span>
                <span className="place-text">{row.text}</span>
                {row.meta && <small>{row.meta}</small>}
              </button>
            </li>
          ))}
        </ul>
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

function SkeletonBlock({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`home-skel ${className}`.trim()}>{children}</section>
}

/** Mirrors the real layout: header · streak band · mission · decision · feed. */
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
        {/* The band: run + year + place, one framed row (see .home-streak). */}
        <div className="home-streak">
          <SkeletonBlock className="home-skel-streak">
            <Skeleton width="72px" height="12px" />
            <Skeleton width="130px" height="46px" />
            <Skeleton width="100%" height="34px" />
          </SkeletonBlock>
          <SkeletonBlock className="home-skel-year">
            <Skeleton width="72px" height="12px" />
            <Skeleton width="100%" height="104px" />
          </SkeletonBlock>
          <SkeletonBlock className="home-skel-place">
            <Skeleton width="104px" height="12px" />
            <Skeleton width="100%" height="74px" />
          </SkeletonBlock>
        </div>

        <SkeletonBlock className="home-skel-hero">
          <Skeleton width="132px" height="132px" radius="50%" />
          <div className="home-skel-copy">
            <Skeleton width="80px" height="12px" />
            <Skeleton width="min(240px, 80%)" height="16px" />
            <Skeleton width="100%" height="8px" radius="999px" />
            <Skeleton width="100%" height="56px" />
          </div>
        </SkeletonBlock>

        <div className="home-primary">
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
          <SkeletonBlock>
            <Skeleton width="72px" height="12px" />
            <Skeleton width="100%" height="78px" />
          </SkeletonBlock>
        </div>

        <div className="home-rail">
          <SkeletonBlock>
            <Skeleton width="72px" height="12px" />
            <Skeleton width="100%" height="140px" />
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
