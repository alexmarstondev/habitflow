import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Archive, CalendarDays, Check, Flame, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  apiErrorMessage,
  archiveHabit, createHabit, deleteHabit, getDashboard, getHabits, getMonth, isQueuedOffline, toggleHabit, updateHabit,
  type DashboardResponse, type HabitSchedule, type HabitWithSchedule,
} from '../api'
import { QUEUE_SYNCED_EVENT } from '../lib/offlineQueue'
import Illustration from '../components/Illustration'
import { Button } from '../components/ui/Button'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import { useConfirm } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { ProgressRing } from '../components/ui/ProgressRing'
import { StatValue } from '../components/ui/StatValue'
import { ColorPicker, IconPicker } from '../components/IconColorPicker'
import { renderHabitIcon } from '../lib/habitIcon'
import { isoDay, parseDay, percentOf, toFaDigits as toFa } from '../lib/format'
import { animateNumber, animateSuccess, useCountThrough } from '../lib/motion/anime'
import { HABIT_CATEGORIES } from '../lib/habitCategories'
import HabitWizard, { type HabitWizardValue } from '../components/HabitWizard/HabitWizard'
import { NumberStepper } from '../components/ui/NumberStepper'
import './Habits.css'

// The API uses Python's weekday numbering: Monday=0 ... Sunday=6.
// Present the same values in the Persian Saturday-first order.
const WEEKDAY_LABELS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
const WEEKDAY_ORDER = [5, 6, 0, 1, 2, 3, 4]

type ScheduleType = HabitSchedule['type']

const SCHEDULE_OPTIONS: { value: ScheduleType; label: string; hint: string }[] = [
  { value: 'daily', label: 'هر روز', hint: 'هر روزِ هفته' },
  { value: 'weekdays', label: 'روزهای مشخص', hint: 'مثلاً شنبه، دوشنبه، چهارشنبه' },
  { value: 'times_per_week', label: 'X بار در هفته', hint: 'مثلاً 3 جلسه باشگاه در هفته' },
  { value: 'times_per_month', label: 'X بار در ماه', hint: 'مثلاً 8 بار در ماه' },
  { value: 'interval', label: 'فاصلهٔ دلخواه', hint: 'مثلاً هر 2 روز' },
]

function defaultSchedule(type: ScheduleType): HabitSchedule {
  switch (type) {
    case 'weekdays': return { type, days_of_week: [] }
    case 'times_per_week': return { type, target_count: 3 }
    case 'times_per_month': return { type, target_count: 8 }
    case 'interval': return { type, interval_days: 2 }
    default: return { type: 'daily' }
  }
}

/* ============================================================
   HABIT CATEGORIES — server-persisted (the backend stores a
   `category` field on each habit, so web and desktop share one
   categorisation instead of one browser's localStorage). The
   registry itself lives in src/lib/habitCategories.ts.
   ============================================================ */

const CATEGORIES_KEY = 'habitflow-habit-categories-v1'
type CategoryMap = Record<string, string>

function loadCategories(): CategoryMap {
  try {
    const raw = localStorage.getItem(CATEGORIES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as CategoryMap
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function categoryInfo(value: string | undefined | null): typeof HABIT_CATEGORIES[number] | undefined {
  if (value?.startsWith('custom:')) return { ...HABIT_CATEGORIES[5], label: value.slice(7) || 'سایر' }
  return HABIT_CATEGORIES.find((c) => c.value === value)
}

/** Compact dynamic schedule editor — only the relevant controls are revealed. */
export function ScheduleEditor({ value, onChange }: {
  value: HabitSchedule
  onChange: (next: HabitSchedule) => void
}) {
  const selectedDays = new Set(value.days_of_week ?? [])
  function toggleDay(day: number) {
    const next = new Set(selectedDays)
    if (next.has(day)) next.delete(day)
    else next.add(day)
    onChange({ ...value, days_of_week: WEEKDAY_ORDER.filter((d) => next.has(d)) })
  }
  return <div className="schedule-editor">
    <span className="section-label">چند وقت یک‌بار؟</span>
    <div className="schedule-options" role="radiogroup" aria-label="تناوب عادت">
      {SCHEDULE_OPTIONS.map((opt) => (
        <button key={opt.value} type="button" role="radio" aria-checked={value.type === opt.value}
          className={value.type === opt.value ? 'active' : ''}
          title={opt.hint}
          onClick={() => onChange(defaultSchedule(opt.value))}>
          {opt.label}
        </button>
      ))}
    </div>

    {value.type === 'weekdays' && (
      <div className="weekday-picker" role="group" aria-label="روزهای هفته">
        {WEEKDAY_ORDER.map((day) => (
          <button key={day} type="button"
            className={`${selectedDays.has(day) ? 'active' : ''} weekday-${day}`}
            aria-pressed={selectedDays.has(day)}
            onClick={() => toggleDay(day)}>
            {WEEKDAY_LABELS[WEEKDAY_ORDER.indexOf(day)]}
          </button>
        ))}
      </div>
    )}

    {value.type === 'times_per_week' && (
      <label className="schedule-count">
        <NumberStepper value={value.target_count ?? 3} min={1} max={7} label="تعداد دفعات در هفته"
          onChange={(next) => onChange({ ...value, target_count: typeof next === 'number' ? next : 1 })} />
        بار در هفته
      </label>
    )}
    {value.type === 'times_per_month' && (
      <label className="schedule-count">
        <NumberStepper value={value.target_count ?? 8} min={1} max={31} label="تعداد دفعات در ماه"
          onChange={(next) => onChange({ ...value, target_count: typeof next === 'number' ? next : 1 })} />
        بار در ماه
      </label>
    )}
    {value.type === 'interval' && (
      <label className="schedule-count">
        هر
        <NumberStepper value={value.interval_days ?? 2} min={2} max={30} label="فاصلهٔ عادت"
          onChange={(next) => onChange({ ...value, interval_days: typeof next === 'number' ? next : 2 })} />
        روز یک‌بار
      </label>
    )}
  </div>
}

type ScheduleInfo = { label: string; days?: number[] }

function getScheduleInfo(schedule: HabitSchedule): ScheduleInfo {
  switch (schedule.type) {
    case 'daily': return { label: 'هر روز' }
    case 'weekdays': return {
      label: 'روزهای کاری',
      days: schedule.days_of_week && schedule.days_of_week.length > 0 ? schedule.days_of_week : [6, 0, 1, 2, 3, 4],
    }
    case 'times_per_week': return {
      label: `${toFa(schedule.target_count ?? 3)} بار در هفته`,
      days: schedule.days_of_week && schedule.days_of_week.length > 0 ? schedule.days_of_week : undefined,
    }
    case 'times_per_month': return { label: schedule.target_count ? `${toFa(schedule.target_count)} بار در ماه` : 'ماهانه' }
    case 'interval': return { label: `هر ${toFa(schedule.interval_days ?? 2)} روز` }
    default: return { label: 'هر روز' }
  }
}

function WeekdayChips({ days }: { days: number[] }) {
  const active = new Set(days)
  return (
    <div className="weekday-chips" aria-hidden="true">
      {WEEKDAY_ORDER.map((day) => (
        <span key={day} className={active.has(day) ? 'chip on' : 'chip'}>
          {WEEKDAY_LABELS[WEEKDAY_ORDER.indexOf(day)]}
        </span>
      ))}
    </div>
  )
}

export default function HabitsToday() {
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [habits, setHabits] = useState<HabitWithSchedule[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const [justDone, setJustDone] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editSchedule, setEditSchedule] = useState<HabitSchedule>({ type: 'daily' })
  const [editIcon, setEditIcon] = useState('')
  const [editColor, setEditColor] = useState('')
  const [editCategory, setEditCategory] = useState('custom')
  const [editDescription, setEditDescription] = useState('')
  const [editGoal, setEditGoal] = useState('')
  const [editReminder, setEditReminder] = useState('')
  const { message: toast, showToast, dismiss } = useToast()
  const { confirm, dialog } = useConfirm()
  const [addError, setAddError] = useState('')

  function load() {
    getDashboard().then(setDashboard).catch(() => undefined)
    getHabits().then((r) => setHabits(r.habits)).catch(() => undefined)
  }
  useEffect(() => { load() }, [])

  // D1: the 30-day strip under each card reads ISO-keyed day maps, so it
  // fetches the one or two Jalali months its window actually spans — the
  // dashboard's month follows the selected date, not this window.
  const [stripDays, setStripDays] = useState<Record<string, Record<string, boolean>>>({})
  useEffect(() => {
    if (!dashboard?.today) return
    const end = parseDay(dashboard.today)
    const start = new Date(end)
    start.setDate(end.getDate() - 29)
    const jalaliOf = (date: Date) => {
      const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' }).formatToParts(date)
      return { year: Number(parts.find((part) => part.type === 'year')?.value), month: Number(parts.find((part) => part.type === 'month')?.value) }
    }
    const covered = new Map<string, { year: number; month: number }>()
    for (const date of [start, end]) {
      const jalali = jalaliOf(date)
      covered.set(`${jalali.year}-${jalali.month}`, jalali)
    }
    Promise.all([...covered.values()].map(({ year, month }) => getMonth(year, month)))
      .then((payloads) => {
        const merged: Record<string, Record<string, boolean>> = {}
        for (const payload of payloads) {
          for (const habit of payload.habits) {
            if (!merged[habit.id]) merged[habit.id] = {}
            for (const [iso, done] of Object.entries(habit.days ?? {})) merged[habit.id][iso] = Boolean(done)
          }
        }
        setStripDays(merged)
      })
      .catch(() => undefined) // offline or a failed month: the strip marks «بدون داده»
  }, [dashboard?.today])

  // One-time migration: categories used to live in this browser's localStorage,
  // which is why they vanished between web and desktop. Push any legacy map to
  // the server for habits that don't have a category yet, then drop the key so
  // the server is the only source of truth.
  useEffect(() => {
    if (!habits.length) return // wait for a real list; a failed fetch keeps the key
    const legacy = loadCategories()
    const entries = Object.entries(legacy).filter(([id, value]) =>
      typeof value === 'string' && value && habits.some((h) => h.id === id && !h.category))
    if (!entries.length) {
      if (Object.keys(legacy).length) localStorage.removeItem(CATEGORIES_KEY)
      return
    }
    void (async () => {
      let allOk = true
      for (const [id, category] of entries) {
        try { await updateHabit(id, { category }) } catch { allOk = false /* offline: keep the key and retry next session */ }
      }
      // Drop the key only when everything landed, so a failed push isn't
      // silently thrown away. Habits that already have a server category are
      // filtered out above, so a retry only repeats what still needs moving.
      if (allOk) {
        localStorage.removeItem(CATEGORIES_KEY)
        load()
      }
    })()
  }, [habits])

  // The undo shortcut (Ctrl/Cmd+Shift+Z in App) reversed a toggle
  // server-side — this view owns its own copy of the dashboard, so it must
  // re-read instead of showing the pre-undo state. The offline queue drains
  // the same way: it changes server state after the fact.
  useEffect(() => {
    const onUndone = () => load()
    window.addEventListener('zentra:undone', onUndone)
    window.addEventListener(QUEUE_SYNCED_EVENT, onUndone)
    return () => {
      window.removeEventListener('zentra:undone', onUndone)
      window.removeEventListener(QUEUE_SYNCED_EVENT, onUndone)
    }
  }, [])

  // Completion micro-feedback: the check glyph pops while the card flashes.
  // Targeted at the SVG — .habit-check itself carries a CSS transform
  // transition + hover scale, so animating it would fight both.
  useEffect(() => {
    if (justDone) animateSuccess('.habit-card.flash .habit-check svg')
  }, [justDone])

  // Today's count ticks through the mission line; the ring fill stays CSS-owned.
  const totalHabits = dashboard?.stats.total_habits ?? 0
  const doneHabits = dashboard ? dashboard.stats.completed_habits : null
  useCountThrough(totalHabits > 0 ? doneHabits : null, '.habit-command__copy p',
    (v) => `${toFa(Math.round(v))} از ${toFa(totalHabits)} عادت برای امروز انجام شده`)

  // The flashed habit's streak counts through when the post-toggle refetch
  // lands (the sync render captures the pre-toggle value first).
  const flashStreak = useRef<number | null>(null)
  useEffect(() => {
    if (!justDone) { flashStreak.current = null; return }
    const current = dashboard?.habits.find((h) => h.id === justDone)?.streak?.current
    if (current === undefined) return
    const previous = flashStreak.current
    flashStreak.current = current
    if (previous !== null && previous !== current) {
      animateNumber(previous, current,
        document.querySelector<HTMLElement>('.habit-card.flash .habit-streak .num'),
        { format: (v) => toFa(Math.round(v)) })
    }
  }, [justDone, dashboard])

  function openAddModal() {
    setAddError('')
    setAddOpen(true)
  }

  async function toggle(id: string) {
    if (!dashboard || busy || dashboard.selected_date !== dashboard.today) return
    setBusy(id)
    const prevDashboard = dashboard
    const wasCompleted = dashboard.habits.find((h) => h.id === id)?.completed
    setDashboard({
      ...dashboard,
      habits: dashboard.habits.map((h) => h.id === id ? { ...h, completed: !wasCompleted } : h),
      stats: {
        ...dashboard.stats,
        completed_habits: dashboard.stats.completed_habits + (wasCompleted ? -1 : 1),
        completed_items: dashboard.stats.completed_items + (wasCompleted ? -1 : 1),
        progress: dashboard.stats.total_items > 0
          ? Math.round(((dashboard.stats.completed_items + (wasCompleted ? -1 : 1)) / dashboard.stats.total_items) * 100)
          : dashboard.stats.progress,
      },
    })
    try {
      const result = await toggleHabit(id, dashboard.today, !wasCompleted)
      if (result.completed) {
        const habit = dashboard.habits.find((h) => h.id === id)
        showToast(`«${habit?.name ?? 'عادت'}» انجام شد!`, 2500)
        setJustDone(id)
        window.setTimeout(() => setJustDone(null), 800)
        spawnGrowthFloat()
      }
      void load()
    } catch (reason) {
      // Queued offline: the optimistic tick above is the truth the user will
      // see until the queue drains — reverting it would report a failure that
      // did not happen (the App-level toast already explained the wait).
      if (!isQueuedOffline(reason)) setDashboard(prevDashboard)
    } finally { setBusy(null) }
  }

  async function add(value: HabitWizardValue) {
    if (busy === 'add') return
    const trimmedName = value.name.trim()
    if (!trimmedName) {
      setAddError('برای ساخت عادت، یک نام کوتاه وارد کن.')
      return
    }
    if (value.schedule.type === 'weekdays' && !value.schedule.days_of_week?.length) {
      setAddError('حداقل یک روز هفته را انتخاب کن.')
      return
    }
    setBusy('add')
    setAddError('')
    try {
      const category = value.category === 'custom' && value.customCategory.trim()
        ? `custom:${value.customCategory.trim()}`
        : value.category
      await createHabit(trimmedName, value.schedule, value.icon || undefined, value.color || undefined, {
        ...(value.description ? { description: value.description } : {}),
        ...(value.goal ? { goal: value.goal } : {}),
        ...(value.reminder ? { reminder: value.reminder } : {}),
        ...(category ? { category } : {}),
      })
      setAddOpen(false)
      load()
    } catch (error) {
      setAddError(apiErrorMessage(error, 'ساخت عادت ناموفق بود.'))
    } finally {
      setBusy(null)
    }
  }

  function startEdit(habit: HabitWithSchedule) {
    setEditingId(habit.id)
    setEditName(habit.name)
    setEditSchedule(habit.schedule)
    setEditIcon(habit.icon ?? '')
    setEditColor(habit.color ?? '')
    // Legacy custom names (custom:<name>) collapse back onto the «سایر» chip:
    // the picker only offers the six registry values.
    const stored = habit.category || 'custom'
    setEditCategory(stored.startsWith('custom:') ? 'custom' : stored)
    setEditDescription(habit.description ?? '')
    setEditGoal(habit.goal ?? '')
    setEditReminder(habit.reminder ?? '')
  }

  async function saveEdit() {
    if (!editingId) return
    const trimmedName = editName.trim()
    if (!trimmedName) {
      showToast('نام عادت نمی‌تواند خالی باشد.', 3000)
      return
    }
    if (editSchedule.type === 'weekdays' && !editSchedule.days_of_week?.length) {
      showToast('حداقل یک روز هفته را انتخاب کن.', 3000)
      return
    }
    setBusy('edit')
    try {
      await updateHabit(editingId, {
        name: trimmedName, schedule: editSchedule,
        icon: editIcon || undefined, color: editColor || undefined,
        description: editDescription, goal: editGoal, reminder: editReminder,
        category: editCategory,
      })
      setEditingId(null)
      load()
    } catch (error) {
      showToast(apiErrorMessage(error, 'ویرایش عادت ناموفق بود.'), 3000)
    } finally { setBusy(null) }
  }

  async function toggleArchive(habit: HabitWithSchedule) {
    // Section 10: destructive/hidden-out actions always confirm first.
    const ok = await confirm({
      title: 'بایگانی عادت',
      message: `عادت «${habit.name}» بایگانی شود؟ از فهرست فعال حذف می‌شود ولی سابقه‌اش می‌ماند.`,
      tone: 'danger',
    })
    if (!ok) return
    setBusy(`arch:${habit.id}`)
    try {
      await archiveHabit(habit.id, true)
      load()
    } finally { setBusy(null) }
  }

  async function removeHabit(habit: HabitWithSchedule) {
    const ok = await confirm({
      title: 'حذف عادت',
      message: `عادت «${habit.name}» حذف شود؟ سابقهٔ انجام آن حفظ می‌شود.`,
      tone: 'danger',
    })
    if (!ok) return
    setBusy(`delete:${habit.id}`)
    try {
      await deleteHabit(habit.id)
      load()
    } catch (error) {
      showToast(apiErrorMessage(error, 'حذف عادت انجام نشد.'))
    } finally { setBusy(null) }
  }

  const stats = dashboard?.stats
  const isToday = dashboard?.selected_date === dashboard?.today

  /* Journey facts, all real server numbers. `bestStreak` is the longest run any
     habit currently holds — the one figure that answers "am I actually
     building something", which a list of tick boxes never does. */
  const habitStreaks = habits.map((h) => dashboard?.habits.find((d) => d.id === h.id)?.streak?.current ?? 0)
  const bestStreak = habitStreaks.length ? Math.max(...habitStreaks) : 0
  const bestStreakHabit = bestStreak > 0
    ? habits[habitStreaks.indexOf(bestStreak)]
    : undefined
  /* MonthResponse carries per-habit day maps, not precomputed totals, so the
     month's true figures are summed here — still entirely server data. */
  const monthDays = dashboard?.month.habits ?? []
  let monthCompleted = 0
  let monthTotal = 0
  for (const habit of monthDays) {
    for (const done of Object.values(habit.days ?? {})) {
      monthTotal += 1
      if (done) monthCompleted += 1
    }
  }
  const doneToday = stats?.completed_habits ?? 0
  const totalToday = stats?.total_habits ?? 0

  // Uncategorised habits behave as «سایر», matching the filter row.
  const categoryValue = (habit: HabitWithSchedule) => habit.category || 'custom'
  const categoryOf = (habit: HabitWithSchedule): typeof HABIT_CATEGORIES[number] | undefined => categoryInfo(categoryValue(habit))
  const categoryMatches = (habit: HabitWithSchedule, selected: string) => {
    const value = categoryValue(habit)
    return selected === 'custom' ? value === 'custom' || value.startsWith('custom:') : value === selected
  }
  const visibleHabits = filter === 'all'
    ? habits
    : habits.filter((h) => categoryMatches(h, filter))

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">DAILY COMMANDS</span><h1>عادت‌های <em>امروز</em></h1></div>
      {/* Mobile hides this: the persistent FAB is the add affordance there
          (≤900px), and the slab duplicated it plus the topbar +. Desktop keeps
          the compact header button — no FAB above the breakpoint. */}
      <button className="btn primary habits-add" onClick={openAddModal}><Plus size={16} /> عادت جدید</button>
    </header>

    {dashboard && habits.length > 0 && (
      <section className="habit-command" aria-label="وضعیت امروز">
        <div className="habit-command__ring">
          <ProgressRing value={percentOf(doneToday, totalToday)} size={148} label="امروز" />
          <div className="habit-command__copy">
            <span className="section-label">مأموریت امروز</span>
            <h2>
              {totalToday === 0
                ? 'امروز مأموریتی ثبت نشده'
                : doneToday === totalToday
                  ? 'همهٔ مأموریت‌ها تمام شد'
                  : `${toFa(totalToday - doneToday)} مأموریت باقی مانده`}
            </h2>
            <p>
              {totalToday === 0
                ? 'یک عادت بساز تا اینجا روزت را ببینی.'
                : `${toFa(doneToday)} از ${toFa(totalToday)} عادت برای امروز انجام شده`}
            </p>
            {/* The two proof figures live inside the mission copy: as a second
                column they were two near-empty boxes holding the slab open. */}
            <div className="habit-command__facts">
              <div className="habit-fact">
                <Flame size={16} />
                <b className="habit-fact__value"><StatValue value={bestStreak > 0 ? toFa(bestStreak) : null} empty="هنوز شروع نشده" /></b>
                <small>طولانی‌ترین رشتهٔ فعلی</small>
                <span>{bestStreakHabit ? bestStreakHabit.name : 'چند روز پیاپی بساز تا اینجا پر شود'}</span>
              </div>
              <div className="habit-fact">
                <CalendarDays size={16} />
                <b className="habit-fact__value"><StatValue value={monthCompleted > 0 ? toFa(monthCompleted) : null} empty="بدون ثبت" /></b>
                <small>انجام‌شده در این ماه</small>
                <span>{monthTotal > 0 ? `از ${toFa(monthTotal)} نوبت` : 'هنوز داده‌ای نیست'}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    )}

    {dashboard && habits.length > 0 && (
      <div className="habit-filters" role="group" aria-label="فیلتر دسته">
        <button className={`${filter === 'all' ? 'active' : ''}`} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          همه {toFa(habits.length)}
        </button>
        {HABIT_CATEGORIES.map((c) => {
          const count = habits.filter((h) => categoryMatches(h, c.value)).length
          if (count === 0) return null
          return (
            <button key={c.value}
              className={`${filter === c.value ? 'active' : ''}`}
              aria-pressed={filter === c.value}
              style={{ '--cat-color': c.color } as CSSProperties}
              onClick={() => setFilter(c.value)}>
              <c.icon size={14} /> {c.label} {toFa(count)}
            </button>
          )
        })}
      </div>
    )}

    {!dashboard && <PageSkeleton />}
    {dashboard && habits.length === 0 && <EmptyState
      variant="illustrated"
      icon={<Illustration kind="growth" />}
      title="هنوز عادتی نساخته‌ای"
      description="اولین عادتت را بساز و به آن دسته‌بندی بده؛ می‌توانی «هر روز» یا مثلاً «3 بار در هفته» تنظیمش کنی."
      action={<Button variant="primary" icon={<Plus size={16} />} onClick={openAddModal}>ساخت اولین عادت</Button>}
    />}
    {dashboard && habits.length > 0 && visibleHabits.length === 0 && (
      <EmptyState variant="inline" title="عادتی در این دسته نیست — با «عادت جدید» یکی بساز یا دسته را عوض کن." />
    )}

    <div className="habit-cards stagger">
      {visibleHabits.map((habit) => {
        const dashHabit = dashboard?.habits.find((h) => h.id === habit.id)
        const monthHabit = dashboard?.month.habits.find((h) => h.id === habit.id)
        const completed = Boolean(dashHabit?.completed)
        const info = getScheduleInfo(habit.schedule)
        const streak = dashHabit?.streak
        const cat = categoryOf(habit)
        const periodLabel = habit.period && habit.period.target > 1
          ? `${toFa(Math.min(habit.period.completed, habit.period.target))}/${toFa(habit.period.target)} این دوره`
          : null
        return editingId === habit.id ? (
          <div key={habit.id} className="habit-card card editing">
            <input value={editName} maxLength={80} onChange={(e) => setEditName(e.target.value)} autoFocus
              className="habit-edit-name" aria-label="نام عادت" placeholder="نام عادت" />
            <ScheduleEditor value={editSchedule} onChange={setEditSchedule} />
            <div className="icon-color-row habit-icrow">
              <span>آیکون</span><IconPicker value={editIcon} onPick={setEditIcon} />
              <span>رنگ</span><ColorPicker value={editColor} onPick={setEditColor} />
            </div>
            <CategoryPicker value={editCategory} onChange={setEditCategory} />
            <div className="habit-edit-fields">
              <label className="habit-edit-field"><span>توضیح</span><input value={editDescription} maxLength={120} onChange={(e) => setEditDescription(e.target.value)} aria-label="توضیح عادت" placeholder="اختیاری" /></label>
              <label className="habit-edit-field"><span>هدف</span><input value={editGoal} maxLength={80} onChange={(e) => setEditGoal(e.target.value)} aria-label="هدف عادت" placeholder="اختیاری" /></label>
              <label className="habit-edit-field"><span>یادآور</span><input type="time" value={editReminder} onChange={(e) => setEditReminder(e.target.value)} aria-label="یادآور عادت" /></label>
            </div>
            <div className="habit-edit-actions">
              <Button variant="primary" className="small" loading={busy === 'edit'} onClick={() => void saveEdit()} icon={<Check size={14} />}>ذخیره</Button>
              <button className="btn small" onClick={() => setEditingId(null)}><X size={14} /> انصراف</button>
            </div>
          </div>
        ) : (
          <article
            key={habit.id}
            className={`habit-card card ${completed ? 'is-done' : ''} ${!isToday ? 'is-locked' : ''} ${justDone === habit.id ? 'flash' : ''} hover-lift`}
            role="button"
            tabIndex={isToday && busy !== habit.id ? 0 : -1}
            aria-disabled={!isToday || busy === habit.id}
            // No aria-label: the card's own visible text (name, schedule, counts)
            // IS the accessible name — a label overrode it and left visible words
            // outside the name (Lighthouse label-content-name-mismatch).
            onClick={() => void toggle(habit.id)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && isToday && busy !== habit.id) {
                e.preventDefault(); void toggle(habit.id)
              }
            }}
          >
            <span className={`habit-check ${completed ? 'done' : ''}`} aria-hidden="true">
              {busy === habit.id ? <RefreshSpinner /> : completed && <Check size={18} strokeWidth={3} />}
            </span>

            <div className="habit-main">
              <div className="habit-top">
                {habit.icon && <span className="habit-glyph" style={habit.color ? { color: habit.color } : undefined}>
                  {renderHabitIcon(habit.icon, 15)}
                </span>}
                <h3 className="habit-name">{habit.name}</h3>
              </div>
              <div className="habit-meta">
                {cat && <span className="habit-cat" style={{ '--cat-color': cat.color } as CSSProperties}>
                  <cat.icon size={14} /> {cat.label}
                </span>}
                <span className="habit-sched">{info.label}</span>
                {streak && streak.current > 0
                  ? <span className="habit-streak"><Flame size={14} /> <span className="num">{toFa(streak.current)}</span> روز</span>
                  : <span className="habit-streak muted">بدون رشته</span>}
                {periodLabel && <span className="habit-period">{periodLabel}</span>}
              </div>
              {info.days && <WeekdayChips days={info.days} />}
              {monthHabit && dashboard?.today && <HabitHeatmap habit={monthHabit} today={dashboard.today} days={stripDays[monthHabit.id]} />}
            </div>

            <div className="habit-tools" onClick={(e) => e.stopPropagation()}>
              <button className="icon-ghost -edit" aria-label="ویرایش" title="ویرایش" onClick={() => startEdit(habit)}>
                <Pencil size={14} />
              </button>
              <button className="icon-ghost -archive" aria-label="آرشیو" title="آرشیو (توقف موقت)" onClick={() => void toggleArchive(habit)}
                disabled={busy === `arch:${habit.id}`}>
                <Archive size={14} />
              </button>
              <button className="icon-ghost -delete" aria-label="حذف عادت" title="حذف عادت" onClick={() => void removeHabit(habit)}
                disabled={busy === `delete:${habit.id}`}>
                <Trash2 size={14} />
              </button>
            </div>
          </article>
        )
      })}
    </div>

    {addOpen && <HabitWizard
      busy={busy === 'add'}
      error={addError}
      onClose={() => setAddOpen(false)}
      onSubmit={(value) => { void add(value) }}
    />}

    {toast && <Toast message={toast} onDismiss={dismiss} />}
    {dialog}
  </div>
}

function RefreshSpinner() {
  return <span className="mini-spinner" aria-label="…" />
}

function HabitHeatmap({ habit, today, days }: { habit: NonNullable<DashboardResponse['month']>['habits'][number]; today: string; days?: Record<string, boolean> }) {
  const end = parseDay(today)
  const cells = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(end)
    date.setDate(end.getDate() - (29 - index))
    const key = isoDay(date)
    const completed = days?.[key]
    const isFuture = key > today
    return { key, completed, isFuture }
  })
  const completedCount = cells.filter((cell) => cell.completed).length

  // No per-card head or legend: repeated on every card they were two rows of
  // chrome above a 15x2 strip — the cells plus their accessible label carry it.
  // A day the fetched months do not cover reads «بدون داده», never a fake
  // "not done": the strip must not claim non-completion for data it never saw.
  return <div className="habit-insights" aria-label={`فعالیت 30 روز اخیر ${habit.name}`}>
    <div className="habit-heatmap" role="img" aria-label={`${toFa(completedCount)} روز از 30 روز اخیر انجام شده`}>
      {cells.map((cell) => (
        <span
          key={cell.key}
          className={`habit-heatmap-cell ${cell.completed ? 'is-complete' : ''} ${cell.completed === undefined && !cell.isFuture ? 'is-unknown' : ''} ${cell.isFuture ? 'is-future' : ''}`}
          title={`${cell.key}: ${cell.isFuture ? 'آینده' : cell.completed === undefined ? 'بدون داده' : cell.completed ? 'انجام‌شده' : 'انجام‌نشده'}`}
        />
      ))}
    </div>
  </div>
}

function categoryStyle(color: string): CSSProperties {
  return { '--cat-color': color } as CSSProperties
}

export function CategoryPicker({ value, onChange }: {
  value: string
  onChange: (next: string) => void
}) {
  return (
    <div className="category-field">
      <span className="section-label">دسته‌بندی</span>
      <div className="category-chips" role="radiogroup" aria-label="دسته‌بندی عادت">
        {HABIT_CATEGORIES.map((c) => (
          <button key={c.value} type="button" role="radio" aria-checked={value === c.value}
            title={c.hint}
            className={`category-chip ${value === c.value ? 'active' : ''}`}
            style={categoryStyle(c.color)}
            onClick={() => onChange(c.value)}>
            <c.icon size={14} /> {c.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function spawnGrowthFloat() {
  if (document.documentElement.dataset.motion === 'reduced') return
  const float = document.createElement('span')
  float.className = 'xp-float'
  float.textContent = '+امتیاز رشد'
  float.style.left = `${window.innerWidth / 2 - 20}px`
  float.style.top = `${window.innerHeight - 180}px`
  document.body.appendChild(float)
  window.setTimeout(() => float.remove(), 1100)
}
