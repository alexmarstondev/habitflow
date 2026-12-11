import { lazy, Suspense, useMemo, useState } from 'react'
import {
  getDashboard, getDailyReport, getOverview, saveNote, toggleHabit,
  type DailyReportResponse, type DashboardResponse, type LevelInfo,
} from '../api'
import { qk, useApiQuery, useRefresh } from '../queries'
import type { View } from '../lib/nav'
import { Avatar } from '../components/ui/Avatar'
import { WelcomeArt } from '../components/Hero/WelcomeArt'
import { DailyReportDialog } from '../components/DailyReportDialog'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { ErrorState } from '../components/ui/ErrorState'
import { buildEvolutionState, readHabitCategories } from '../components/Evolution/evolution.progress'
import { isoDay, parseDay, toFaDigits } from '../lib/format'
import { notifyNative } from '../lib/native'
import './Dashboard.css'

// Home's focal point ships as its own chunk. Its module holds only the WebGL
// probe and the DOM overlay — three.js is a further lazy import inside it, so
// unrelated pages (and machines without WebGL) never download the 3D engine.
const EvolutionStage = lazy(() => import('../components/Evolution/EvolutionStage'))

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

export default function Dashboard({ onNavigate, data, loading, unread, onDateChange, onOpenNotifications, onDashboardChanged }: Props) {
  const [board, setBoard] = useState<DashboardResponse | null>(data)
  const [actionError, setActionError] = useState('')
  const [completing, setCompleting] = useState(false)
  const [report, setReport] = useState<DailyReportResponse | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)

  const { data: overview, isError: overviewFailed } = useApiQuery(qk.overview, getOverview)
  const refreshOverview = useRefresh(qk.overview)
  const error = overviewFailed && !overview ? 'بارگذاری داشبورد ناموفق بود.' : ''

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
      if (nowDone) notifyNative('habits', 'عادت ثبت شد', target.name)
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

  // The evolving world, derived from real progress only: body zones come from
  // the browser-side category store the wizard writes, the stage band from the
  // server's level curve, consistency from the real check-in streak. Rebuilt
  // whenever the board or overview changes; a corrupt category store degrades
  // to "uncategorised" instead of ever taking Home down. Nothing here invents
  // a percentage — zones expose counts, the stage exposes a level.
  const evolution = useMemo(() => buildEvolutionState({
    habits: board?.habits ?? [],
    level: overview?.profile.level.level,
    streak: overview?.profile.checkin_streak ?? { current: 0, best: 0 },
    categories: readHabitCategories(),
  }), [board, overview])

  if (error) return <ErrorState message={error} />
  if (loading || !overview || !board) return <HomeSkeleton />

  const { profile, focus } = overview
  const level: LevelInfo = profile.level
  const stats = board.stats
  const firstName = profile.display_name.trim().split(/\s+/)[0] || ''
  const submitted = profile.today.submitted
  const streak = profile.checkin_streak.current
  const jalali = board.jalali_today?.replaceAll('-', ' / ') ?? ''
  const viewingToday = board.selected_date === board.today
  const selectedDateLabel = viewingToday ? 'امروز' : board.selected_jalali_date
  const pendingChecklist = board.checklist.filter((item) => !item.done).length
  const pendingHabits = stats.total_habits - stats.completed_habits

  const action = nextActionFor({
    viewingToday,
    submitted,
    focusMinutes: focus.today_minutes,
    pendingHabits,
    pendingChecklist,
  })

  return (
    <div className="home-view">
      {actionError && <p className="dash-inline-error" role="alert">{actionError}</p>}

      <HomeHeader
        profile={profile}
        firstName={firstName}
        jalali={jalali}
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
        {/* The one focal point: the evolving character + world, one contextual
            action, region markers that reveal real category progress. The old
            card wall (hero, next-action, quick doors, momentum, rhythm,
            activity feed) is gone — its content lives on the Habits,
            Activity and Progress pages, not as competing surfaces here. */}
        <Suspense fallback={<StageSkeleton />}>
          <EvolutionStage
            state={evolution}
            action={{ message: action.message, cta: action.cta }}
            onRun={() => runAction(action)}
            busy={completing || reportBusy}
            onToggleHabit={(id) => void toggleOneHabit(id)}
          />
        </Suspense>

        <DailyNoteCard key={board.selected_date} date={board.selected_date} initial={board.note} />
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
  profile, firstName, jalali, level, unread, board,
  selectedDateLabel, onNavigate, onOpenNotifications, onDateChange,
}: {
  profile: { display_name: string; photo_url?: string | null; avatar_icon?: string | null }
  firstName: string
  jalali: string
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
      {/* The masthead owns the mountain artwork (the one place it exists) and
          the greeting above it: content is lifted with z-index, the art is
          masked so it fades out before the cards below. */}
      <WelcomeArt />
      {/* Name comes from content (sr-only + the avatar), never an aria-label
          that can't contain the visible initials — keeps WCAG 2.5.3 intact. */}
      <button className="home-avatar-action" onClick={() => onNavigate('profile')}>
        <span className="sr-only">ویرایش پروفایل و عکس</span>
        <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={profile.display_name} size={56} ring />
      </button>
      <div className="home-id">
        <h1>{firstName ? `خوش آمدی، ${firstName}` : 'خوش آمدی'}</h1>
        <p>
          {/* The date, never the progress: the hero ring already reports how
              far today has come, and two percentages on one screen disagree
              the moment either of them lags behind. */}
          {viewingToday
            ? (jalali && <span className="home-id-date">امروز {jalali}</span>)
            : <span className="home-id-date">مرور {selectedDateLabel}</span>}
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
   Suspense fallback for the lazy evolution chunk — the stage's own shape,
   so the swap to the real world is a fill, not a layout jump.
   ------------------------------------------------------------------------- */
function StageSkeleton() {
  return (
    <div className="home-skel home-skel-stage" role="status" aria-label="در حال بارگذاری صحنه">
      <Skeleton width="100%" height="clamp(320px, 50vh, 480px)" radius="var(--radius-lg)" />
    </div>
  )
}

/** Mirrors the real layout: header · evolution stage · note. */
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
        <div className="home-skel home-skel-stage">
          <Skeleton width="100%" height="clamp(320px, 50vh, 480px)" radius="var(--radius-lg)" />
        </div>
        <section className="home-skel">
          <Skeleton width="72px" height="12px" />
          <Skeleton width="100%" height="78px" />
          <Skeleton width="140px" height="36px" radius="var(--radius-md)" />
        </section>
      </div>
    </div>
  )
}
