import { useEffect, useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Flame, Play, Sparkles } from 'lucide-react'
import {
  getActivity, getDashboard, getDailyReport, getNutritionDay, getOverview, toggleHabit,
  type ActivityEvent, type DailyReportResponse,
  type DashboardResponse, type LevelInfo,
} from '../api'
import { qk, useApiQuery, useRefresh } from '../queries'
import type { View } from '../lib/nav'
import { Avatar } from '../components/ui/Avatar'
import { ProgressRing } from '../components/ui/ProgressRing'
import { DailyReportDialog } from '../components/DailyReportDialog'
import { SectionHeader } from '../components/ui/SectionHeader'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { ZentraIcon, type ZentraName } from '../components/ui/ZentraIcon'
import { LineChart } from '../components/ui/charts/line-chart'
import { Line } from '../components/ui/charts/line'
import { XAxis } from '../components/ui/charts/x-axis'
import { animatePageEnter } from '../lib/motion/anime'
import { isoDay, parseDay, percentOf } from '../lib/format'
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
    return { key: 'today', message: 'روز دیگری را مرور می‌کنی؛ برای ادامه مسیر به امروز برگرد.', cta: 'بازگشت به امروز' }
  }
  if (input.submitted) {
    return { key: 'report', message: 'گزارش امروزت آماده است.', cta: 'دیدن گزارش روز' }
  }
  if (input.focusMinutes === 0) {
    return { key: 'focus', message: 'قبل از هر چیز، یک جلسه تمرکز شروع کن.', cta: 'شروع تمرکز', view: 'focus' }
  }
  if (input.pendingHabits > 0) {
    return { key: 'habits', message: input.pendingHabits + ' عادت برای تکمیل باقی مانده.', cta: 'تکمیل عادت‌ها', view: 'habits' }
  }
  if (input.pendingChecklist > 0) {
    return { key: 'checklist', message: 'چک‌لیست امروز هنوز کامل نشده.', cta: 'ادامه چک‌لیست', view: 'checklist' }
  }
  return { key: 'report', message: 'امروزت کامل و ثبت‌شده است.', cta: 'دیدن گزارش روز' }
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
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)

  const { data: overview, isError: overviewFailed } = useApiQuery(qk.overview, getOverview)
  const { data: activity } = useApiQuery(qk.activity(30), () => getActivity(30))
  const { data: nutrition } = useApiQuery(qk.nutritionDay, getNutritionDay)
  const refreshOverview = useRefresh(qk.overview)
  const error = overviewFailed && !overview ? 'بارگذاری داشبورد ناموفق بود.' : ''

  const recent = (activity?.events ?? []).slice(0, 6)

  const nextHabit = board?.habits.find((h) => !h.completed) ?? null

  if (error) return <ErrorState message={error} />
  if (loading || !overview || !board) return <HomeSkeleton />

  const { profile, week_activity: week, focus } = overview
  const level: LevelInfo = profile.level
  const stats = board.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || ''
  const weeklyAverage = week.length ? Math.round(week.reduce((sum, row) => sum + row.score, 0) / week.length) : 0
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current
  const viewingToday = board.selected_date === board.today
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
  const selectedIsToday = viewingToday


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
}  return (
    <main className="home-view">
      {actionError && <p className="dash-inline-error" role="alert">{actionError}</p>}

      <section className="home-topbar">
        <button className="home-profile" type="button" onClick={() => onNavigate('profile')} aria-label="پروفایل">
          <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={profile.display_name} size={58} ring />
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
              <button type="button" onClick={() => onDateChange(shiftDate(board.selected_date, -1))} aria-label="روز قبل">
                <ChevronRight size={17} />
              </button>
              <div>
                <span>{selectedIsToday ? 'امروز' : 'روز انتخاب‌شده'}</span>
                <b>{board.selected_jalali_date}</b>
              </div>
              <button type="button" disabled={selectedIsToday} onClick={() => onDateChange(shiftDate(board.selected_date, 1))} aria-label="روز بعد">
                <ChevronLeft size={17} />
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="home-command">
        <div className="home-command-copy">
          <span className="home-kicker">امروز</span>
          <h1>{profile.display_name ? 'خوش آمدی، ' + profile.display_name.split(/\s+/)[0] : 'خوش آمدی'}</h1>
          <p>{selectedIsToday ? 'یک قدم مهم بردار؛ ZENTRA مسیر امروزت را یکجا نگه می‌دارد.' : 'در حال مرور سابقه و فعالیت‌های ثبت‌شده هستی.'}</p>
        </div>

        <div className="home-command-stats">
          <div><span>پیشرفت</span><b className="num">{todayPercent}%</b></div>
          <div><span>تمرکز</span><b className="num">{focus.today_minutes}m</b></div>
          <div><span>سطح</span><b className="num">{level.level}</b></div>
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
              <Button variant="primary" onClick={() => runNextAction(action)} disabled={completing || reportBusy}>
                <span className="home-button-icon"><Play size={15} fill="currentColor" /></span>
                {action.cta}
              </Button>

              <button type="button" className="home-secondary-action" onClick={() => onNavigate('focus')}>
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
            <div><span>استمرار فعلی</span><strong className="num">{streak}</strong></div>
            <small>روز</small>
          </div>

          <div className="home-mini-stat">
            <span className="home-stat-icon"><Check size={17} /></span>
            <div><span>عادت‌ها</span><strong className="num">{stats.completed_habits}/{stats.total_habits}</strong></div>
            <small>امروز</small>
          </div>

          <div className="home-mini-stat">
            <span className="home-stat-icon"><CalendarDays size={17} /></span>
            <div><span>چک‌لیست</span><strong className="num">{stats.completed_checklist}/{stats.total_checklist}</strong></div>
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
            action={<button className="dash-link" type="button" onClick={() => onNavigate('progress')}>مشاهده پیشرفت</button>}
          />
          {week.length > 0 ? (
            <div className="home-week-chart">
              <LineChart
                data={[...week].sort((a, b) => a.date.localeCompare(b.date)).map((row) => ({ date: row.date, value: row.score }))}
                xDataKey="date"
                dateLabels={[...week].sort((a, b) => a.date.localeCompare(b.date)).map((row) => row.date.slice(-2))}
                aspectRatio="2.65 / 1"
                animationDuration={720}
                margin={{ top: 12, right: 8, bottom: 22, left: 8 }}
              >
                <Line dataKey="value" strokeWidth={2.5} />
                <XAxis />
              </LineChart>
            </div>
          ) : (
            <EmptyState title="هنوز داده‌ای برای این هفته نیست" description="با اولین فعالیت، مسیرت روی این نمودار شکل می‌گیرد." />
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
            <div><span>عادت‌ها</span><ProgressBar label="عادت‌ها" value={stats.total_habits ? (stats.completed_habits / stats.total_habits) * 100 : 0} showValue={false} size="sm" /></div>
            <div><span>تمرکز</span><ProgressBar label="تمرکز" value={Math.min(100, focus.today_minutes)} showValue={false} size="sm" /></div>
            <div><span>چک‌لیست</span><ProgressBar label="چک‌لیست" value={stats.total_checklist ? (stats.completed_checklist / stats.total_checklist) * 100 : 0} showValue={false} size="sm" /></div>
          </div>
        </article>
      </section>

      {calories !== null && (
        <section className="home-surface home-calorie-strip">
          <div><span className="home-kicker">NUTRITION</span><strong>{calories} / {calorieTarget || '—'} kcal</strong></div>
          <button type="button" onClick={() => onNavigate('calories')}>ثبت وعده <span aria-hidden="true">←</span></button>
        </section>
      )}

      <section className="home-surface home-activity">
        <SectionHeader
          title="فعالیت‌های اخیر"
          action={<button className="dash-link" type="button" onClick={() => onNavigate('activity')}>همه فعالیت‌ها</button>}
        />
        {recent.length === 0 ? (
          <EmptyState title="هنوز فعالیتی ثبت نشده" description="اولین قدم امروزت را بردار." />
        ) : (
          <ol className="activity-timeline">
            {recent.map((event) => (
              <li className="activity-event" key={event.id}>
                <span className="ae-time">{eventTime(event.occurredAt)}</span>
                <span className="ae-mark" aria-hidden="true">
                  <ZentraIcon name={EVENT_ICON[event.type] ?? 'activity'} size={14} />
                </span>
                <button type="button" className="ae-body" onClick={() => onNavigate('activity')}>
                  <strong>{event.title}</strong>
                  <small>
                    {EVENT_LABELS[event.type]}
                    {event.subtitle ? ' · ' + event.subtitle : ''}
                  </small>
                </button>
                <span className="ae-meta">
                  {event.durationMinutes
                    ? event.durationMinutes + 'm'
                    : (event.status ? EVENT_STATUS[event.status] : '')}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="home-footer-note">تقدیم به M 💜</p>

      {reportOpen && report && <DailyReportDialog report={report} onClose={() => setReportOpen(false)} />}
    </main>
  )
}


function HomeSkeleton() {
  return (
    <div className="home-view home-skeleton" role="status" aria-busy="true" aria-label="در حال بارگذاری خانه">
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
