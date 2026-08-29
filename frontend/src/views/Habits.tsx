import { useEffect, useState } from 'react'
import { Archive, Check, Flame, Pencil, Plus, X } from 'lucide-react'
import {
  archiveHabit, createHabit, getDashboard, getHabits, toggleHabit, updateHabit,
  type DashboardResponse, type HabitSchedule, type HabitWithSchedule,
} from '../api'
import Illustration from '../components/Illustration'
import { ColorPicker, IconPicker, renderHabitIcon } from '../components/IconColorPicker'
import './Habits.css'

const WEEKDAY_LABELS = ['د', 'س', 'چ', 'پ', 'ج', 'ش', 'ی']
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

type ScheduleType = HabitSchedule['type']

const SCHEDULE_OPTIONS: { value: ScheduleType; label: string; hint: string }[] = [
  { value: 'daily', label: 'هر روز', hint: 'هر روزِ هفته' },
  { value: 'weekdays', label: 'روزهای مشخص', hint: 'مثلاً شنبه، دوشنبه، چهارشنبه' },
  { value: 'times_per_week', label: 'X بار در هفته', hint: 'مثلاً ۳ جلسه باشگاه در هفته' },
  { value: 'times_per_month', label: 'X بار در ماه', hint: 'مثلاً ۸ بار در ماه' },
  { value: 'interval', label: 'فاصلهٔ دلخواه', hint: 'مثلاً هر ۲ روز' },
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
            className={selectedDays.has(day) ? 'active' : ''}
            aria-pressed={selectedDays.has(day)}
            onClick={() => toggleDay(day)}>
            {WEEKDAY_LABELS[WEEKDAY_ORDER.indexOf(day)]}
          </button>
        ))}
      </div>
    )}

    {value.type === 'times_per_week' && (
      <label className="schedule-count">
        <input type="number" min={1} max={7} value={value.target_count ?? 3}
          onChange={(e) => onChange({ ...value, target_count: Math.max(1, Math.min(7, Number(e.target.value) || 1)) })} />
        بار در هفته
      </label>
    )}
    {value.type === 'times_per_month' && (
      <label className="schedule-count">
        <input type="number" min={1} max={31} value={value.target_count ?? 8}
          onChange={(e) => onChange({ ...value, target_count: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })} />
        بار در ماه
      </label>
    )}
    {value.type === 'interval' && (
      <label className="schedule-count">
        هر
        <input type="number" min={2} max={30} value={value.interval_days ?? 2}
          onChange={(e) => onChange({ ...value, interval_days: Math.max(2, Math.min(30, Number(e.target.value) || 2)) })} />
        روز یک‌بار
      </label>
    )}
  </div>
}

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
function toFa(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)] ?? d)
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
  const [name, setName] = useState('')
  const [schedule, setSchedule] = useState<HabitSchedule>({ type: 'daily' })
  const [icon, setIcon] = useState('')
  const [color, setColor] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editSchedule, setEditSchedule] = useState<HabitSchedule>({ type: 'daily' })
  const [editIcon, setEditIcon] = useState('')
  const [editColor, setEditColor] = useState('')
  const [toast, setToast] = useState('')

  function load() {
    getDashboard().then(setDashboard).catch(() => undefined)
    getHabits().then((r) => setHabits(r.habits)).catch(() => undefined)
  }
  useEffect(() => { load() }, [])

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
      const result = await toggleHabit(id, dashboard.today)
      if (result.completed) {
        const habit = dashboard.habits.find((h) => h.id === id)
        setToast(`«${habit?.name ?? 'عادت'}» انجام شد!`)
        spawnXpFloat()
        window.setTimeout(() => setToast(''), 2500)
      }
      void load()
    } catch {
      setDashboard(prevDashboard)
    } finally { setBusy(null) }
  }

  async function add() {
    if (!name.trim()) return
    await createHabit(name.trim(), schedule, icon || undefined, color || undefined)
    setName(''); setSchedule({ type: 'daily' }); setIcon(''); setColor(''); setAddOpen(false); load()
  }

  function startEdit(habit: HabitWithSchedule) {
    setEditingId(habit.id)
    setEditName(habit.name)
    setEditSchedule(habit.schedule)
    setEditIcon(habit.icon ?? '')
    setEditColor(habit.color ?? '')
  }

  async function saveEdit() {
    if (!editingId) return
    await updateHabit(editingId, {
      name: editName.trim(), schedule: editSchedule,
      icon: editIcon || undefined, color: editColor || undefined,
    })
    setEditingId(null)
    load()
  }

  async function toggleArchive(habit: HabitWithSchedule) {
    setBusy(`arch:${habit.id}`)
    try {
      await archiveHabit(habit.id, true)
      load()
    } finally { setBusy(null) }
  }

  const stats = dashboard?.stats
  const isToday = dashboard?.selected_date === dashboard?.today

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">DAILY COMMANDS</span><h1>عادت‌های <em>امروز</em></h1></div>
      <button className="btn primary" onClick={() => setAddOpen(true)}><Plus size={15} /> عادت جدید</button>
    </header>

    {stats && <div className="today-progress-line">
      <i style={{ width: `${stats.progress}%` }} />
      <span className="font-num">{toFa(stats.completed_habits)}/{toFa(stats.total_habits)}</span>
    </div>}

    {!dashboard && <div className="skeleton-view"><div className="skel skel-card" /><div className="skel skel-card" /></div>}
    {dashboard && habits.length === 0 && <div className="empty-state illustrated">
      <Illustration kind="growth" />
      <b>هنوز عادتی نساخته‌ای</b>
      <p>اولین عادتت را اضافه کن؛ می‌توانی «هر روز» یا مثلاً «۳ بار در هفته» تنظیمش کنی.</p>
    </div>}

    <div className="habit-cards stagger">
      {habits.map((habit, index) => {
        const dashHabit = dashboard?.habits.find((h) => h.id === habit.id)
        const completed = Boolean(dashHabit?.completed)
        const info = getScheduleInfo(habit.schedule)
        const streak = dashHabit?.streak
        const periodLabel = habit.period && habit.period.target > 1
          ? `${toFa(Math.min(habit.period.completed, habit.period.target))}/${toFa(habit.period.target)} این دوره`
          : null
        return editingId === habit.id ? (
          <div key={habit.id} className="habit-card card editing">
            <input value={editName} maxLength={80} onChange={(e) => setEditName(e.target.value)} autoFocus
              className="habit-edit-name" placeholder="نام عادت" />
            <ScheduleEditor value={editSchedule} onChange={setEditSchedule} />
            <div className="icon-color-row habit-icrow">
              <span>آیکون</span><IconPicker value={editIcon} onPick={setEditIcon} />
              <span>رنگ</span><ColorPicker value={editColor} onPick={setEditColor} />
            </div>
            <div className="habit-edit-actions">
              <button className="btn primary small" onClick={() => void saveEdit()}><Check size={14} /> ذخیره</button>
              <button className="btn small" onClick={() => setEditingId(null)}><X size={14} /> انصراف</button>
            </div>
          </div>
        ) : (
          <article
            key={habit.id}
            className={`habit-card card ${completed ? 'is-done' : ''} ${!isToday ? 'is-locked' : ''} hover-lift`}
            role="button"
            tabIndex={isToday && busy !== habit.id ? 0 : -1}
            aria-disabled={!isToday || busy === habit.id}
            aria-label={`${habit.name} — ${completed ? 'انجام‌شده' : 'در انتظار'}`}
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
                <span className="habit-index font-num">{toFa(index + 1)}</span>
              </div>
              <div className="habit-meta">
                <span className="habit-sched">{info.label}</span>
                {streak && streak.current > 0
                  ? <span className="habit-streak"><Flame size={13} /> {toFa(streak.current)} روز</span>
                  : <span className="habit-streak muted">بدون رشته</span>}
                {periodLabel && <span className="habit-period">{periodLabel}</span>}
              </div>
              {info.days && <WeekdayChips days={info.days} />}
            </div>

            <div className="habit-tools" onClick={(e) => e.stopPropagation()}>
              <button className="icon-ghost -edit" aria-label="ویرایش" title="ویرایش" onClick={() => startEdit(habit)}>
                <Pencil size={14} />
              </button>
              <button className="icon-ghost -archive" aria-label="آرشیو" title="آرشیو (توقف موقت)" onClick={() => void toggleArchive(habit)}
                disabled={busy === `arch:${habit.id}`}>
                <Archive size={14} />
              </button>
            </div>
          </article>
        )
      })}
    </div>

    {addOpen && <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <span className="section-label">NEW HABIT</span><h2>عادت جدید</h2>
        <input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void add() }} placeholder="مثلاً مطالعهٔ ۱۰ دقیقه‌ای" />
        <ScheduleEditor value={schedule} onChange={setSchedule} />
        <div className="icon-color-row">
          <span>آیکون</span><IconPicker value={icon} onPick={setIcon} />
          <span>رنگ</span><ColorPicker value={color} onPick={setColor} />
        </div>
        <button className="btn primary" onClick={() => void add()} disabled={!name.trim()}><Plus size={15} /> افزودن</button>
      </div>
    </div>}

    {toast && <div className="xp-toast">{toast}</div>}
  </div>
}

function RefreshSpinner() {
  return <span className="mini-spinner" aria-label="…" />
}

function spawnXpFloat() {
  if (document.documentElement.dataset.motion === 'reduced') return
  const float = document.createElement('span')
  float.className = 'xp-float'
  float.textContent = '+XP'
  float.style.left = `${window.innerWidth / 2 - 20}px`
  float.style.top = `${window.innerHeight - 180}px`
  document.body.appendChild(float)
  window.setTimeout(() => float.remove(), 1100)
}
