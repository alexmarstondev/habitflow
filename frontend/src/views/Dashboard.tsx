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
import { isoDay, parseDay, percentOf, toFaDigits } from '../lib/format'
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
    <main className="home-view">
      {actionError && <p className="dash-inline-error" role="alert">{actionError}</p>}

      <section className="home-topbar">
        <button className="home-profile" type="button" onClick={() => onNavigate('profile')} aria-label="پروفایل">
          <Avatar
            photoUrl={profile.photo_url}
            icon={profile.avatar_icon}
            name={profile.display_name}
            size={58}
            ring
          />
          <span className="home-profile-copy">
            <span className="home-kicker">ZENTRA · TODAY</span>
            <strong>{profile.display_name || 'کاربر'}</strong>
            <span>سطح {level.level} · {streak} روز استمرار</span>
          </span>
        </button>

        <div className="home-top-actions">
          <button className="home-icon-button" type="button" onClick={onOpenNotifications} aria-label="اعلان‌ها">
            <Sparkles size={18} />
            {unread > 0 && <span className="home-notification-dot">{unread}</span>}
          </button>

          {onDateChange && (
            <div className="home-date-nav" aria-label="انتخاب روز">
              <button
                type="button"
                onClick={() => onDateChange(shiftDate(board.selected_date, -1))}
                aria-label="روز قبل"
              >
                <ChevronRight size={17} />
              </button>
              <div>
                <span>{selectedIsToday ? 'امروز' : 'روز انتخاب‌شده'}</span>
                <b>{board.selected_jalali_date}</b>
              </div>
              <button
                type="button"
                disabled={selectedIsToday}
                onClick={() => onDateChange(shiftDate(board.selected_date, 1))}
                aria-label="روز بعد"
              >
                <ChevronLeft size={17} />
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="home-command">
        <div className="home-command-copy">
          <span className="home-kicker">امروز</span>
          <h1>
            {profile.display_name
              ? 'خوش آمدی، ' + profile.display_name.split(/\s+/)[0]
              : 'خوش آمدی'}
          </h1>
          <p>
            {selectedIsToday
              ? 'یک قدم مهم بردار؛ ZENTRA مسیر امروزت را یکجا نگه می‌دارد.'
              : 'در حال مرور سابقه و فعالیت‌های ثبت‌شده هستی.'}
          </p>
        </div>

        <div className="home-command-stats">
          <div>
            <span>پیشرفت</span>
            <b className="num">{todayPercent}%</b>
          </div>
          <div>
            <span>تمرکز</span>
            <b className="num">{focus.today_minutes}m</b>
          </div>
          <div>
            <span>سطح</span>
            <b className="num">{level.level}</b>
          </div>
        </div>
      </section>

      <section className="home-now-grid">
        <article className="home-now">
          <div className="home-now-main">
            <div className="home-now-heading">
              <span className="home-kicker">NOW</span>
              <span className="home-now-status">
                <span className="home-live-dot" />
                {submitted ? 'روز ثبت شده' : 'در جریان'}
              </span>
            </div>

            <h2>{action.message}</h2>

            <p className="home-now-detail">
              {focus.today_minutes > 0
                ? focus.today_minutes + ' دقیقه تمرکز امروز ثبت شده.'
                : 'هنوز جلسه تمرکزی برای امروز ثبت نشده.'}
            </p>

            <div className="home-now-actions">
              <Button
                variant="primary"
                onClick={runNextAction}
                disabled={completing || reportBusy}
              >
                <span className="home-button-icon">
                  <Play size={15} fill="currentColor" />
                </span>
                {action.cta}
              </Button>

              <button
                type="button"
                className="home-secondary-action"
                onClick={() => onNavigate('focus')}
              >
                <Clock3 size={16} />
                <span>تمرکز</span>
              </button>
            </div>
          </div>

          <div className="home-now-ring">
            <ProgressRing value={todayPercent} size={154} label={todayPercent + '%'} />
          </div>
        </article>

        <aside className="home-stats-stack">
          <div className="home-mini-stat">
            <span className="home-stat-icon"><Flame size={17} /></span>
            <div>
              <span>استمرار فعلی</span>
              <strong className="num">{streak}</strong>
            </div>
            <small>روز</small>
          </div>

          <div className="home-mini-stat">
            <span className="home-stat-icon"><Check size={17} /></span>
            <div>
              <span>عادت‌ها</span>
              <strong className="num">{stats.completed_habits}/{stats.total_habits}</strong>
            </div>
            <small>امروز</small>
          </div>

          <div className="home-mini-stat">
            <span className="home-stat-icon"><CalendarDays size={17} /></span>
            <div>
              <span>چک‌لیست</span>
              <strong className="num">{stats.completed_checklist}/{stats.total_checklist}</strong>
            </div>
            <small>امروز</small>
          </div>
        </aside>
      </section>

      <section className="home-progress-row">
        <div className="home-progress-copy">
          <div>
            <span className="home-kicker">TODAY PROGRESS</span>
            <strong>{stats.completed_items} / {stats.total_items} فعالیت کامل شده</strong>
          </div>
          <span className="num">{todayPercent}%</span>
        </div>
        <ProgressBar label="پیشرفت امروز" value={todayPercent} showValue={false} />
      </section>

      <section className="home-insights-grid">
        <article className="home-surface home-week-panel">
          <SectionHeader
            title="ریتم این هفته"
            action={
              <button className="dash-link" type="button" onClick={() => onNavigate('progress')}>
                مشاهده پیشرفت
              </button>
            }
          />

          {week.length > 0 ? (
            <div className="home-week-chart">
              <LineChart
                data={[...week]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((row) => ({ date: row.date, value: row.score }))}
                xDataKey="date"
                dateLabels={[...week]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((row) => row.date.slice(-2))}
                aspectRatio="2.65 / 1"
                animationDuration={720}
                margin={{ top: 12, right: 8, bottom: 22, left: 8 }}
              >
                <Line dataKey="value" strokeWidth={2.5} />
                <XAxis />
              </LineChart>
            </div>
          ) : (
            <EmptyState
              title="هنوز داده‌ای برای این هفته نیست"
              description="با اولین فعالیت، مسیرت روی این نمودار شکل می‌گیرد."
            />
          )}

          <div className="home-week-footer">
            <span>میانگین هفته</span>
            <strong className="num">{weeklyAverage}%</strong>
          </div>
        </article>

        <article className="home-surface home-momentum-panel">
          <SectionHeader title="Momentum" />

          <div className="momentum-score">
            <strong className="num">{weeklyAverage}</strong>
            <span>نظم این هفته</span>
          </div>

          <div className="momentum-breakdown">
            <div>
              <span>عادت‌ها</span>
              <ProgressBar
                label="عادت‌ها"
                value={stats.total_habits ? (stats.completed_habits / stats.total_habits) * 100 : 0}
                showValue={false}
                size="sm"
              />
            </div>

            <div>
              <span>تمرکز</span>
              <ProgressBar
                label="تمرکز"
                value={Math.min(100, focus.today_minutes)}
                showValue={false}
                size="sm"
              />
            </div>

            <div>
              <span>چک‌لیست</span>
              <ProgressBar
                label="چک‌لیست"
                value={stats.total_checklist ? (stats.completed_checklist / stats.total_checklist) * 100 : 0}
                showValue={false}
                size="sm"
              />
            </div>
          </div>
        </article>
      </section>

      {calories !== null && (
        <section className="home-surface home-calorie-strip">
          <div>
            <span className="home-kicker">NUTRITION</span>
            <strong>{calories} / {calorieTarget || '—'} kcal</strong>
          </div>
          <button type="button" onClick={() => onNavigate('calories')}>
            ثبت وعده <span aria-hidden="true">←</span>
          </button>
        </section>
      )}

      <section className="home-surface home-activity">
        <SectionHeader
          title="فعالیت‌های اخیر"
          action={
            <button className="dash-link" type="button" onClick={() => onNavigate('activity')}>
              همه فعالیت‌ها
            </button>
          }
        />

        {(activity?.events ?? []).length === 0 ? (
          <EmptyState
            title="هنوز فعالیتی ثبت نشده"
            description="اولین قدم امروزت را بردار."
          />
        ) : (
          <ol className="activity-timeline">
            {(activity?.events ?? []).slice(0, 6).map((event) => (
              <li className="activity-event" key={event.id}>
                <span className="ae-time">{eventTime(event.occurredAt)}</span>
                <span className="ae-mark" aria-hidden="true">
                  <ZentraIcon name={EVENT_ICON[event.type] ?? 'activity'} size={14} />
                </span>
                <button
                  type="button"
                  className="ae-body"
                  onClick={() => onNavigate('activity')}
                >
                  <strong>{event.title}</strong>
                  <small>
                    {EVENT_LABELS[event.type]}
                    {event.subtitle ? ' · ' + event.subtitle : ''}
                  </small>
                </button>
                <span className="ae-meta">
                  {event.durationMinutes
                    ? event.durationMinutes + 'm'
                    : (EVENT_STATUS[event.status] ?? '')}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="home-footer-note">تقدیم به M 💜</p>

      {reportOpen && report && (
        <DailyReportDialog report={report} onClose={() => setReportOpen(false)} />
      )}
    </main>
  )
}


function HomeSkeleton() {
  return (
    <div
      className="home-view home-skeleton"
      role="status"
      aria-busy="true"
      aria-label="در حال بارگذاری خانه"
    >
      <header className="home-topbar">
        <div className="home-skeleton-profile">
          <Skeleton width="58px" height="58px" radius="50%" />
          <div>
            <Skeleton width="110px" height="10px" />
            <Skeleton width="190px" height="22px" />
            <Skeleton width="130px" height="11px" />
          </div>
        </div>
        <Skeleton width="220px" height="44px" radius="999px" />
      </header>

      <section className="home-skeleton-command">
        <Skeleton width="90px" height="11px" />
        <Skeleton width="290px" height="32px" />
        <Skeleton width="360px" height="14px" />
      </section>

      <section className="home-skeleton-now">
        <div>
          <Skeleton width="90px" height="11px" />
          <Skeleton width="340px" height="26px" />
          <Skeleton width="280px" height="14px" />
          <Skeleton width="150px" height="44px" radius="12px" />
        </div>
        <Skeleton width="154px" height="154px" radius="50%" />
      </section>

      <div className="home-skeleton-row">
        <Skeleton height="128px" />
        <Skeleton height="128px" />
        <Skeleton height="128px" />
      </div>

      <Skeleton height="12px" radius="999px" />

      <div className="home-skeleton-row home-skeleton-row-wide">
        <Skeleton height="260px" />
        <Skeleton height="260px" />
      </div>
    </div>
  )
}
