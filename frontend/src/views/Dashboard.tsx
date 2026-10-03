import { useState } from 'react'
import {
  Bell, CheckCircle2, CircleDot, Flame, Focus, ListChecks,
  Target, Trophy, Users, Utensils,
} from 'lucide-react'
import {
  getActivity, getDashboard, getDailyReport, getGoals, getNutritionDay, getOverview, toggleHabit,
  type ActivityEvent, type ActivityRow, type ActivitySummary, type DailyReportResponse,
  type DashboardResponse, type LevelInfo,
} from '../api'
import { qk, useApiQuery, useRefresh } from '../queries'
import type { View } from '../lib/nav'
import { Avatar } from '../components/ui/Avatar'
import { ProgressRing } from '../components/ui/ProgressRing'
import { Modal } from '../components/ui/Modal'
import { SectionHeader } from '../components/ui/SectionHeader'
import { StatBlock } from '../components/ui/StatBlock'
import { StreakStrip } from '../components/ui/StreakStrip'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { ChartLine } from '../components/ui/ChartLine'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { percentOf, toFaDigits } from '../lib/format'
import { goalCategoryLabel } from '../lib/goalCategories'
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
/** `best_weekday` comes from Python's `weekday()` — 0=Monday … 6=Sunday. */
const WEEKDAY_NAMES = ['دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه', 'یکشنبه']

const EVENT_ICONS: Record<ActivityEvent['type'], typeof Focus> = {
  focus: Focus, habit: CheckCircle2, checklist: ListChecks,
  calorie: Utensils, achievement: Trophy, challenge: Target, group: Users,
}

const EVENT_LABELS: Record<ActivityEvent['type'], string> = {
  focus: 'تمرکز', habit: 'عادت', checklist: 'چک‌لیست',
  calorie: 'تغذیه', achievement: 'دستاورد', challenge: 'چالش', group: 'گروه',
}

/** Statuses the feed actually emits, rendered in Persian (Section 2/8). */
const EVENT_STATUS: Record<string, string> = {
  completed: 'تکمیل شد', submitted: 'ثبت شد', abandoned: 'رها شد',
}

type MetricKey = 'focus' | 'habits' | 'consistency' | 'checklist'

const METRICS: { key: MetricKey; label: string; unit: string; value: (row: ActivityRow) => number }[] = [
  { key: 'focus', label: 'تمرکز', unit: '′', value: (row) => row.focus_minutes },
  { key: 'habits', label: 'عادت‌ها', unit: '٪', value: (row) => percentOf(row.completed, row.total_habits) },
  { key: 'consistency', label: 'استمرار', unit: '٪', value: (row) => row.score },
  { key: 'checklist', label: 'چک‌لیست', unit: '٪', value: (row) => percentOf(row.checklist_done, row.checklist_total) },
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
    return { key: 'focus', message: 'جلسه تمرکز امروز را شروع کن', cta: 'شروع تمرکز', view: 'focus' }
  }
  if (input.pendingHabits > 0) {
    return {
      key: 'habits',
      message: `${toFaDigits(String(input.pendingHabits))} عادت برای تکمیل باقی مانده`,
      cta: 'ادامه امروز',
      view: 'habits',
    }
  }
  if (input.pendingChecklist > 0) {
    return { key: 'checklist', message: 'چک‌لیست امروز ناقص است', cta: 'ادامه امروز', view: 'checklist' }
  }
  if (input.caloriesShort) {
    return { key: 'calories', message: 'هدف کالری امروز هنوز کامل نشده', cta: 'ادامه امروز', view: 'calories' }
  }
  return { key: 'report', message: 'همه‌چیز امروز ثبت شد.', cta: 'گزارش روز' }
}

/**
 * One insight, real data only (Section 9). Prefers the week-over-week focus
 * delta; falls back to the most active weekday once there are enough active
 * days to support it. Returns null rather than inventing anything.
 */
function insightFor(twoWeeks: ActivityRow[], summary: ActivitySummary | null): string | null {
  if (twoWeeks.length >= 14) {
    const previous = twoWeeks.slice(-14, -7)
    const current = twoWeeks.slice(-7)
    const total = (rows: ActivityRow[]) => rows.reduce((sum, row) => sum + row.focus_minutes, 0)
    const before = total(previous)
    if (before > 0) {
      const delta = Math.round(((total(current) - before) / before) * 100)
      if (Math.abs(delta) >= 3) {
        const amount = toFaDigits(String(Math.abs(delta)))
        return delta > 0
          ? `این هفته ${amount}٪ بیشتر از هفته قبل تمرکز داشتی.`
          : `این هفته ${amount}٪ کمتر از هفته قبل تمرکز داشتی.`
      }
    }
  }
  if (summary && summary.active_days >= 3 && summary.best_weekday != null) {
    return `${WEEKDAY_NAMES[summary.best_weekday] ?? 'روز فعال'} فعال‌ترین روزت بود.`
  }
  return null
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
  const [metric, setMetric] = useState<MetricKey>('consistency')

  // Section 5.5 — the four reads are queries now. Only `overview` failing takes
  // the page down, and only while it has no data, which is what the old
  // mount-only `.catch(() => setError(...))` did.
  const { data: overview, isError: overviewFailed } = useApiQuery(qk.overview, getOverview)
  const { data: goalsPayload } = useApiQuery(qk.goals, getGoals)
  const { data: activity } = useApiQuery(qk.activity(30), () => getActivity(30))
  const { data: nutrition } = useApiQuery(qk.nutritionDay, getNutritionDay)
  const refreshOverview = useRefresh(qk.overview)
  const error = overviewFailed && !overview ? 'بارگذاری داشبورد ناموفق بود.' : ''

  const goals = (goalsPayload?.goals ?? []).filter((goal) => !goal.done).slice(0, 3)
  // Section 9.1 item 7 — the last 3–5, not a second full Activity page.
  const recent = (activity?.events ?? []).slice(0, 5)
  const twoWeeks = (activity?.days ?? []).slice(-14)
  const summary: ActivitySummary | null = activity?.summary ?? null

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
  if (loading || !overview || !board) return <DashSkeleton />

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

  const insight = insightFor(twoWeeks, summary)
  const hasWeekData = week.some((row) => row.score > 0 || row.focus_minutes > 0)
  const metricDef = METRICS.find((item) => item.key === metric) ?? METRICS[2]
  const chartPoints = week.map((row) => ({
    label: WEEK_DAYS[WEEK_DAY_BY_INDEX[new Date(`${row.date}T00:00:00`).getDay()]],
    value: Math.max(0, metricDef.value(row)),
  }))

  const streakDays = (twoWeeks.length ? twoWeeks : week).map((row) => ({ date: row.date, active: row.score > 0 }))

  const groups: { date: string; events: ActivityEvent[] }[] = []
  for (const event of recent) {
    const date = event.occurredAt.slice(0, 10)
    const last = groups[groups.length - 1]
    if (last && last.date === date) last.events.push(event)
    else groups.push({ date, events: [event] })
  }

  // Section 17: `overview` always starts null, so this node can only mount after
  // a skeleton stood in for it — the settle runs on the skeleton→content swap,
  // by which point the shell's view transition has already captured the
  // skeleton and released, so the two never overlap.
  return (
    <div className="dash-view zentra-enter">
      {actionError && <p className="dash-inline-error" role="alert">{actionError}</p>}

      {/* Section 9.1 — primary column: 1 greeting · 2 trend · 3 today status ·
          4 next action · 5 quick actions. */}
      <div className="dash-main">
        <header className="dash-header">
          <button className="dash-avatar-action" onClick={() => onNavigate('profile')} aria-label="ویرایش پروفایل و عکس">
            <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={profile.display_name} size={56} ring />
            <span aria-hidden="true">ویرایش</span>
          </button>
          <div className="dash-head-copy">
            <h1>{firstName ? `${timeGreeting(hour)} ${firstName}` : 'خوش آمدی'}</h1>
            {jalali && <p>امروز {jalali}</p>}
          </div>
          <div className="dash-head-chips">
            <span className="dash-chip">سطح {toFaDigits(String(level.level))}</span>
            <span className="dash-chip is-streak"><Flame size={13} aria-hidden="true" />{toFaDigits(String(streak))} روز استمرار</span>
            {unread > 0 && (
              <button className="dash-notice" onClick={onOpenNotifications ?? (() => onNavigate('dashboard'))}>
                <Bell size={13} aria-hidden="true" />
                {toFaDigits(String(unread))} پیام جدید داری
              </button>
            )}
          </div>
          <div className="dash-date-nav" aria-label="انتخاب روز">
            <button aria-label="روز بعد" disabled={board.selected_date >= board.today} onClick={() => onDateChange?.(shiftDate(board.selected_date, 1))}>›</button>
            <b>{selectedDateLabel}</b>
            <button aria-label="روز قبل" onClick={() => onDateChange?.(shiftDate(board.selected_date, -1))}>‹</button>
          </div>
        </header>

        <section className="dash-week" aria-label="پیشرفت این هفته">
          <SectionHeader
            title="پیشرفت این هفته"
            action={
              <SegmentedControl<MetricKey>
                label="معیار نمودار"
                value={metric}
                onChange={setMetric}
                options={METRICS.map((item) => ({ value: item.key, label: item.label }))}
                className="dash-metric-switch"
              />
            }
          />
          {hasWeekData
            ? <ChartLine
                data={chartPoints}
                height={190}
                unit={metricDef.unit}
                className="dash-week-chart"
              />
            : <EmptyState
                title="هنوز داده‌ای برای این هفته ثبت نشده"
                description="اولین روز فعالیتت را ثبت کن تا نمودار هفته شکل بگیرد."
                action={<Button variant="primary" onClick={() => onNavigate('habits')}>ثبت اولین فعالیت</Button>}
              />}
        </section>

        <section className="dash-today" aria-label="امروز">
          <div className="dash-today-main">
            <div className="dt-ring">
              {/* Derived from the same snapshot as the "3 / 5" line below — a
                  separately-served `stats.progress` went stale and the ring
                  rendered 0٪ while the count above it was already nonzero. */}
              <ProgressRing
                value={percentOf(stats.completed_items, stats.total_items)}
                size={140}
                label={submitted ? 'تحویل شد ✓' : 'در جریان'}
              />
            </div>
            <div className="dt-copy">
              <h2>پیشرفت امروز</h2>
              <p className="dt-completion">
                <b>{toFaDigits(String(stats.completed_items))} / {toFaDigits(String(stats.total_items))}</b> فعالیت کامل شده
              </p>
              <div className="dt-metrics">
                <StatBlock label="تمرکز" value={<>{toFaDigits(String(focus.today_minutes))} دقیقه</>} />
                <StatBlock label="عادت‌ها" value={<>{toFaDigits(String(stats.completed_habits))} / {toFaDigits(String(stats.total_habits))}</>} />
                <StatBlock label="چک‌لیست" value={<>{toFaDigits(String(stats.completed_checklist))} / {toFaDigits(String(stats.total_checklist))}</>} />
                {calories !== null && (
                  <StatBlock label="کالری" value={<>{toFaDigits(String(calories))} / {toFaDigits(String(calorieTarget))}</>} />
                )}
              </div>
            </div>
          </div>

          <div className="dash-today-next">
            <span className="dt-next-label">قدم بعدی</span>
            <p className="dt-next-message">{action.message}</p>
            <Button
              variant="primary"
              className={`dt-cta${celebrate ? ' celebrate' : ''}`}
              onClick={() => runAction(action)}
              disabled={completing || reportBusy}
            >
              {reportBusy ? 'در حال بارگذاری…' : action.cta}
            </Button>
          </div>
        </section>

        {/* Section 9.1 item 5 — icon plus label, four at most, never icon-only. */}
        <nav className="dash-quick" aria-label="دسترسی سریع">
          <button type="button" onClick={() => onNavigate('focus')}>
            <Focus size={16} aria-hidden="true" /><span>شروع تمرکز</span>
          </button>
          <button type="button" onClick={() => onNavigate('habits')}>
            <CheckCircle2 size={16} aria-hidden="true" /><span>ثبت عادت</span>
          </button>
          <button type="button" onClick={() => onNavigate('calories')}>
            <Utensils size={16} aria-hidden="true" /><span>ثبت وعده</span>
          </button>
          <button type="button" onClick={() => onNavigate('checklist')}>
            <ListChecks size={16} aria-hidden="true" /><span>چک‌لیست</span>
          </button>
        </nav>
      </div>

      {/* Section 9.1 — rail: 6 momentum · 7 recent activity · 8 insight · 9 goals. */}
      <div className="dash-rail">
        <section className="dash-momentum" aria-label="استمرار">
          <span className="dash-side-label">استمرار</span>
          <StreakStrip days={streakDays} />
          <div className="dt-momentum-figures">
            <div><b>{toFaDigits(String(profile.checkin_streak.best))}</b><span>بهترین رکورد</span></div>
            <div><b>{toFaDigits(String(weeklyAverage))}٪</b><span>این هفته</span></div>
          </div>
        </section>

        <section className="dash-activity" aria-label="فعالیت‌های اخیر">
          <SectionHeader
            title="فعالیت‌های اخیر"
            action={<button className="dash-link" onClick={() => onNavigate('activity')}>همه</button>}
          />
          {recent.length === 0
            ? <EmptyState
                title="هنوز فعالیتی ثبت نشده"
                description="با شروع یک جلسه تمرکز یا انجام یک عادت، اینجا پر می‌شود."
              />
            : groups.map((group) => (
              <div className="dash-day" key={group.date}>
                <h3>{dayLabel(group.date, board.today)}</h3>
                <ol className="dash-timeline">
                  {group.events.map((event) => {
                    const Icon = EVENT_ICONS[event.type] ?? CircleDot
                    const status = event.status ? EVENT_STATUS[event.status] : undefined
                    return (
                      <li className="dash-event" key={event.id}>
                        <span className="de-time">{eventTime(event.occurredAt)}</span>
                        <span className="de-mark" aria-hidden="true"><Icon size={13} /></span>
                        <button type="button" className="de-body" onClick={() => onNavigate('activity')}>
                          <b>{event.title}</b>
                          <small>
                            {EVENT_LABELS[event.type]}
                            {event.subtitle ? ` · ${event.subtitle}` : ''}
                          </small>
                        </button>
                        <span className="de-meta">
                          {event.durationMinutes ? `${toFaDigits(String(event.durationMinutes))} دقیقه` : status}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </div>
            ))}
        </section>

        {/* Section 9.1 item 8 — optional and computed, so when there is no real
            insight the section is absent instead of carrying a placeholder. */}
        {(insight || goals.length > 0) && (
          <div className="dash-side">
            {insight && (
              <section className="dash-insight" aria-label="جمع‌بندی">
                <span className="dash-side-label">جمع‌بندی</span>
                <p className="dash-insight-text">{insight}</p>
              </section>
            )}

            {goals.length > 0 && (
              <section className="dash-goals" aria-label="هدف‌های فعال">
                <div className="dw-head">
                  <span className="dash-side-label">هدف‌های فعال</span>
                  <button className="dash-link" onClick={() => onNavigate('progress')}>جزئیات</button>
                </div>
                <ul className="dash-goals-list">
                  {goals.map((goal) => (
                    <li key={goal.id}>
                      <button className="dash-goal" onClick={() => onNavigate('progress')}>
                        <span className="dg-copy">
                          <small>{goalCategoryLabel(goal.category)}</small>
                          <b>{goal.title}</b>
                        </span>
                        <span className="dg-pct">{toFaDigits(String(Math.round(goal.progress_pct)))}٪</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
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
  return <Modal open onClose={onClose} title="گزارش روز" className="wide report-modal">
    <pre className="daily-report-preview">{report.text}</pre>
    <div className="report-actions">
      <Button variant="primary" onClick={() => void copy()}>{copied ? 'کپی شد ✓' : 'کپی در کلیپ‌بورد'}</Button>
      <Button variant="ghost" onClick={download}>دانلود فایل txt</Button>
    </div>
  </Modal>
}

function DashSkeleton() {
  return (
    <div className="dash-view dash-skeleton-view" role="status" aria-busy="true" aria-label="در حال بارگذاری داشبورد">
      <div className="dash-main dash-skeleton-main">
        <header className="dash-header dash-skeleton-header">
          <Skeleton width="56px" height="56px" radius="50%" />
          <div className="dash-skeleton-copy">
            <Skeleton width="min(240px, 60%)" height="24px" />
            <Skeleton width="140px" height="12px" />
          </div>
          <Skeleton width="96px" height="30px" radius="999px" />
          <Skeleton width="120px" height="34px" radius="var(--radius-md)" />
        </header>

        <section className="dash-week dash-skeleton-week">
          <Skeleton width="160px" height="22px" />
          <Skeleton height="190px" />
        </section>

        <section className="dash-today dash-skeleton-today">
          <div className="dash-today-main">
            <Skeleton width="140px" height="140px" radius="50%" />
            <div className="dt-copy dash-skeleton-copy">
              <Skeleton width="160px" height="22px" />
              <Skeleton width="min(300px, 80%)" height="14px" />
              <div className="dash-skeleton-metrics">
                <Skeleton height="56px" />
                <Skeleton height="56px" />
                <Skeleton height="56px" />
                <Skeleton height="56px" />
              </div>
            </div>
          </div>
          <div className="dash-today-next dash-skeleton-copy">
            <Skeleton width="72px" height="12px" />
            <Skeleton width="min(260px, 90%)" height="16px" />
            <Skeleton width="140px" height="42px" radius="var(--radius-md)" />
          </div>
        </section>

        <div className="dash-skeleton-quick">
          <Skeleton height="44px" />
          <Skeleton height="44px" />
          <Skeleton height="44px" />
          <Skeleton height="44px" />
        </div>
      </div>

      <div className="dash-rail dash-skeleton-rail">
        <section className="dash-skeleton-copy">
          <Skeleton width="90px" height="12px" />
          <Skeleton height="64px" />
        </section>
        <section className="dash-skeleton-copy">
          <Skeleton width="140px" height="22px" />
          <Skeleton height="54px" />
          <Skeleton height="54px" />
          <Skeleton height="54px" />
        </section>
        <section className="dash-skeleton-copy">
          <Skeleton width="90px" height="12px" />
          <Skeleton width="min(280px, 92%)" height="18px" />
        </section>
      </div>
    </div>
  )
}
