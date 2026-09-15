import { useEffect, useState, type CSSProperties } from 'react'
import { Archive, BookOpen, Check, ChevronRight, Dumbbell, Flame, Flower2, Heart, Pencil, Plus, Sparkles, Star, Trash2, X, Zap } from 'lucide-react'
import {
  archiveHabit, createHabit, deleteHabit, getDashboard, getHabits, toggleHabit, updateHabit,
  type DashboardResponse, type HabitSchedule, type HabitWithSchedule,
} from '../api'
import Illustration from '../components/Illustration'
import { ColorPicker, IconPicker, renderHabitIcon } from '../components/IconColorPicker'
import './Habits.css'

// The API uses Python's weekday numbering: Monday=0 ... Sunday=6.
// Present the same values in the Persian Saturday-first order.
const WEEKDAY_LABELS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
const WEEKDAY_ORDER = [5, 6, 0, 1, 2, 3, 4]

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

/* ============================================================
   HABIT CATEGORIES — client-persisted (the backend stores
   habits without a category field yet, so this lives on-device
   keyed by habit id and degrades gracefully).
   ============================================================ */

export const HABIT_CATEGORIES: {
  value: string; label: string; color: string; icon: typeof Star; hint: string
}[] = [
  { value: 'health', label: 'سلامتی', color: '#ef4444', icon: Heart, hint: 'خواب، تغذیه، آب' },
  { value: 'learning', label: 'یادگیری', color: '#4aa8ff', icon: BookOpen, hint: 'مطالعه، زبان، مهارت' },
  { value: 'fitness', label: 'تناسب اندام', color: '#34d399', icon: Dumbbell, hint: 'ورزش، پیاده‌روی' },
  { value: 'mindfulness', label: 'ذهن‌آگاهی', color: '#a78bfa', icon: Flower2, hint: 'مدیتیشن، تنفس' },
  { value: 'productivity', label: 'بهره‌وری', color: '#e6a23c', icon: Zap, hint: 'تمرکز، برنامه‌ریزی' },
  { value: 'custom', label: 'سایر', color: '#9a98a6', icon: Star, hint: 'هر عادت دیگری' },
]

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

function persistCategories(map: CategoryMap) {
  try { localStorage.setItem(CATEGORIES_KEY, JSON.stringify(map)) } catch { /* quota / private mode */ }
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

function scheduledToday(schedule: HabitSchedule): boolean {
  const day = new Date().getDay()
  if (schedule.type === 'daily') return true
  if (schedule.type === 'weekdays') return (schedule.days_of_week ?? []).includes(day)
  return true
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
  const [category, setCategory] = useState('custom')
  const [categories, setCategories] = useState<CategoryMap>(loadCategories)
  const [filter, setFilter] = useState('all')
  const [justDone, setJustDone] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editSchedule, setEditSchedule] = useState<HabitSchedule>({ type: 'daily' })
  const [editIcon, setEditIcon] = useState('')
  const [editColor, setEditColor] = useState('')
  const [editCategory, setEditCategory] = useState('custom')
  const [toast, setToast] = useState('')
  const [addError, setAddError] = useState('')
  const [addStep, setAddStep] = useState(1)
  const [customCategory, setCustomCategory] = useState('')

  function load() {
    getDashboard().then(setDashboard).catch(() => undefined)
    getHabits().then((r) => setHabits(r.habits)).catch(() => undefined)
    setCategories(loadCategories())
  }
  useEffect(() => { load() }, [])

  function openAddModal() {
    setName('')
    setSchedule({ type: 'daily' })
    setIcon('')
    setColor('')
    setCategory('custom')
    setCustomCategory('')
    setAddStep(1)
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
      const result = await toggleHabit(id, dashboard.today)
      if (result.completed) {
        const habit = dashboard.habits.find((h) => h.id === id)
        setToast(`«${habit?.name ?? 'عادت'}» انجام شد!`)
        setJustDone(id)
        window.setTimeout(() => setJustDone(null), 800)
        spawnGrowthFloat()
        window.setTimeout(() => setToast(''), 2500)
      }
      void load()
    } catch {
      setDashboard(prevDashboard)
    } finally { setBusy(null) }
  }

  async function add() {
    if (busy === 'add') return
    const trimmedName = name.trim()
    if (!trimmedName) {
      setAddError('برای ساخت عادت، یک نام کوتاه وارد کن.')
      return
    }
    if (schedule.type === 'weekdays' && !schedule.days_of_week?.length) {
      setAddError('حداقل یک روز هفته را انتخاب کن.')
      return
    }
    setBusy('add')
    setAddError('')
    try {
      const created = await createHabit(trimmedName, schedule, icon || undefined, color || undefined)
      if (created && created.id) {
        const nextCategories = { ...loadCategories(), [created.id]: category === 'custom' && customCategory.trim() ? `custom:${customCategory.trim()}` : category }
        persistCategories(nextCategories)
        setCategories(nextCategories)
      }
      setName(''); setSchedule({ type: 'daily' }); setIcon(''); setColor(''); setCategory('custom'); setAddOpen(false); load()
    } catch (error) {
      setAddError(error instanceof Error ? error.message.replace(/^API error \d+:\s*/, '') : 'ساخت عادت ناموفق بود.')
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
    setEditCategory(categories[habit.id] ?? 'custom')
  }

  async function saveEdit() {
    if (!editingId) return
    const trimmedName = editName.trim()
    if (!trimmedName) {
      setToast('نام عادت نمی‌تواند خالی باشد.')
      window.setTimeout(() => setToast(''), 3000)
      return
    }
    if (editSchedule.type === 'weekdays' && !editSchedule.days_of_week?.length) {
      setToast('حداقل یک روز هفته را انتخاب کن.')
      window.setTimeout(() => setToast(''), 3000)
      return
    }
    try {
      await updateHabit(editingId, {
        name: trimmedName, schedule: editSchedule,
        icon: editIcon || undefined, color: editColor || undefined,
      })
      const nextCategories = { ...categories, [editingId]: editCategory }
      persistCategories(nextCategories)
      setCategories(nextCategories)
      setEditingId(null)
      load()
    } catch (error) {
      setToast(error instanceof Error ? error.message.replace(/^API error \d+:\s*/, '') : 'ویرایش عادت ناموفق بود.')
      window.setTimeout(() => setToast(''), 3000)
    }
  }

  async function toggleArchive(habit: HabitWithSchedule) {
    setBusy(`arch:${habit.id}`)
    try {
      await archiveHabit(habit.id, true)
      load()
    } finally { setBusy(null) }
  }

  async function removeHabit(habit: HabitWithSchedule) {
    if (!window.confirm(`عادت «${habit.name}» حذف شود؟ سابقهٔ انجام آن حفظ می‌شود.`)) return
    setBusy(`delete:${habit.id}`)
    try {
      await deleteHabit(habit.id)
      const nextCategories = { ...categories }
      delete nextCategories[habit.id]
      persistCategories(nextCategories)
      setCategories(nextCategories)
      load()
    } catch (error) {
      setToast(error instanceof Error ? error.message.replace(/^API error \d+:\s*/, '') : 'حذف عادت انجام نشد.')
    } finally { setBusy(null) }
  }

  const stats = dashboard?.stats
  const isToday = dashboard?.selected_date === dashboard?.today

  const categoryOf = (id: string): typeof HABIT_CATEGORIES[number] | undefined => categoryInfo(categories[id])
  const categoryMatches = (id: string, selected: string) => {
    const value = categories[id] ?? 'custom'
    return selected === 'custom' ? value === 'custom' || value.startsWith('custom:') : value === selected
  }
  const visibleHabits = filter === 'all'
    ? habits
    : habits.filter((h) => categoryMatches(h.id, filter))

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">DAILY COMMANDS</span><h1>عادت‌های <em>امروز</em></h1></div>
      <button className="btn primary" onClick={openAddModal}><Plus size={15} /> عادت جدید</button>
    </header>

    {dashboard && habits.length > 0 && (
      <div className="habit-filters" role="group" aria-label="فیلتر دسته">
        <button className={`${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
          همه {toFa(habits.length)}
        </button>
        {HABIT_CATEGORIES.map((c) => {
          const count = habits.filter((h) => categoryMatches(h.id, c.value)).length
          if (count === 0) return null
          return (
            <button key={c.value}
              className={`${filter === c.value ? 'active' : ''}`}
              style={{ '--cat-color': c.color } as CSSProperties}
              onClick={() => setFilter(c.value)}>
              <c.icon size={13} /> {c.label} {toFa(count)}
            </button>
          )
        })}
      </div>
    )}

    {stats && <div className="today-progress-line">
      <i style={{ width: `${stats.progress}%` }} />
      <span className="font-num">{toFa(stats.completed_habits)}/{toFa(stats.total_habits)}</span>
    </div>}

    {!dashboard && <div className="skeleton-view"><div className="skel skel-card" /><div className="skel skel-card" /></div>}
    {dashboard && habits.length === 0 && <div className="empty-state illustrated">
      <Illustration kind="growth" />
      <b>هنوز عادتی نساخته‌ای</b>
      <p>اولین عادتت را بساز و به آن دسته‌بندی بده؛ می‌توانی «هر روز» یا مثلاً «۳ بار در هفته» تنظیمش کنی.</p>
      <button className="btn primary" onClick={openAddModal}><Plus size={15} /> ساخت اولین عادت</button>
    </div>}
    {dashboard && habits.length > 0 && visibleHabits.length === 0 && (
      <div className="empty-state inline calm">
        عادتی در این دسته نیست — با «عادت جدید» یکی بساز یا دسته را عوض کن.
      </div>
    )}

    <div className="habit-cards stagger">
      {visibleHabits.map((habit, index) => {
        const dashHabit = dashboard?.habits.find((h) => h.id === habit.id)
        const completed = Boolean(dashHabit?.completed)
        const info = getScheduleInfo(habit.schedule)
        const streak = dashHabit?.streak
        const cat = categoryOf(habit.id)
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
            <CategoryPicker value={editCategory} onChange={setEditCategory} />
            <div className="habit-edit-actions">
              <button className="btn primary small" onClick={() => void saveEdit()}><Check size={14} /> ذخیره</button>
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
                {cat && <span className="habit-cat" style={{ '--cat-color': cat.color } as CSSProperties}>
                  <cat.icon size={11} /> {cat.label}
                </span>}
                <span className="habit-sched">{info.label}</span>
                {streak && streak.current > 0
                  ? <span className="habit-streak"><Flame size={13} /> {toFa(streak.current)} روز</span>
                  : <span className="habit-streak muted">بدون رشته</span>}
                {periodLabel && <span className="habit-period">{periodLabel}</span>}
                {habit.period && <span className="habit-activity-mini" title="فعالیت این عادت در دوره">
                  فعالیت: {toFa(habit.period.completed)}/{toFa(habit.period.target)}
                </span>}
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
              <button className="icon-ghost -delete" aria-label="حذف عادت" title="حذف عادت" onClick={() => void removeHabit(habit)}
                disabled={busy === `delete:${habit.id}`}>
                <Trash2 size={14} />
              </button>
            </div>
          </article>
        )
      })}
    </div>

    {addOpen && <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
      <form className="modal wide habit-create-modal" onSubmit={(e) => { e.preventDefault(); void add() }} onClick={(e) => e.stopPropagation()} aria-label="ساخت عادت جدید">
        <div className="habit-create-head">
          <div className="habit-create-title">
            <div className="habit-create-kicker"><span className="habit-create-dot" /> ساخت عادت جدید <span>۳ مرحله</span></div>
            <h2>روتین بعدی‌ات را بساز</h2>
            <p>یک عادت کوچک و روشن انتخاب کن؛ بقیه‌اش را زنترا ساده می‌کند.</p>
          </div>
          <button className="icon-ghost" type="button" aria-label="بستن پنجره ساخت عادت" onClick={() => setAddOpen(false)}><X size={16} /></button>
        </div>
        <div className="habit-create-steps" aria-label="مرحله ساخت عادت">
          {[['۱', 'شروع', 'اسم و ظاهر'], ['۲', 'برنامه', 'روزهای انجام'], ['۳', 'تنظیمات', 'دسته‌بندی']].map(([number, label, hint], index) => (
            <button key={number} type="button" className={addStep === index + 1 ? 'active' : ''} aria-current={addStep === index + 1 ? 'step' : undefined} onClick={() => setAddStep(index + 1)}>
              <b>{number}</b><span><strong>{label}</strong><small>{hint}</small></span>
            </button>
          ))}
        </div>
        <div className="habit-create-layout">
          <div className="habit-create-form">
            {addStep === 1 && <>
              <div className="habit-form-intro"><span className="habit-form-index">۰۱</span><div><h3>عادتت درباره چیست؟</h3><p>نام را طوری بنویس که وقتی دیدی، دقیقاً بدانی چه کاری باید انجام دهی.</p></div></div>
              <label className="habit-name-field"><span>نام عادت <small>{toFa(name.length)}/۸۰</small></span><input autoFocus required maxLength={80} value={name} onChange={(e) => { setName(e.target.value); setAddError('') }}
                name="habit-name" autoComplete="off" placeholder="مثلاً ۱۰ دقیقه مطالعه…" /></label>
              <div className="habit-visual-card"><div><strong>ظاهر عادت</strong><small>یک آیکون و رنگ انتخاب کن تا سریع پیدایش کنی.</small></div><div className="icon-color-row"><IconPicker value={icon} onPick={setIcon} /><ColorPicker value={color} onPick={setColor} /></div></div>
            </>}
            {addStep === 2 && <><div className="habit-form-intro"><span className="habit-form-index">۰۲</span><div><h3>چه زمانی انجامش می‌دهی؟</h3><p>برنامه‌ای انتخاب کن که با زندگی واقعی‌ات جور باشد.</p></div></div><ScheduleEditor value={schedule} onChange={setSchedule} /></>}
            {addStep === 3 && <>
              <div className="habit-form-intro"><span className="habit-form-index">۰۳</span><div><h3>آخرین جزئیات</h3><p>این اطلاعات برای نظم‌دادن به عادت‌هایت استفاده می‌شود.</p></div></div>
              <CategoryPicker value={category} onChange={setCategory} />
              {category === 'custom' && <label className="custom-category-field"><span>نام دستهٔ دستی</span><input name="habit-category" autoComplete="off" value={customCategory} maxLength={30} onChange={(e) => setCustomCategory(e.target.value)} placeholder="مثلاً سلامت روان…" /></label>}
              <div className="habit-visual-card"><div><strong>رنگ عادت</strong><small>برای تشخیص سریع در تقویم و چک‌لیست.</small></div><ColorPicker value={color} onPick={setColor} /></div>
            </>}
          </div>
          <aside className="habit-create-preview" style={color ? { '--preview-color': color } as CSSProperties : undefined}>
            <span className="section-label">PREVIEW</span>
            <div className="preview-habit-icon">{icon ? renderHabitIcon(icon, 22) : <Sparkles size={21} />}</div>
            <strong>{name.trim() || 'عادت جدید'}</strong>
            <small>{getScheduleInfo(schedule).label}</small>
            <small className={scheduledToday(schedule) ? 'preview-today yes' : 'preview-today'}>{scheduledToday(schedule) ? 'این عادت برای امروز است' : 'امروز برنامه‌ریزی نشده'}</small>
            <span className="preview-category">{category === 'custom' && customCategory.trim() ? customCategory.trim() : categoryInfo(category)?.label ?? 'سایر'}</span>
          </aside>
        </div>
        {addError && <p className="habit-create-error" role="alert" aria-live="polite">{addError}</p>}
        <div className="habit-create-footer">
          <button className="btn" type="button" onClick={() => setAddStep((step) => Math.max(1, step - 1))} disabled={addStep === 1}>قبلی</button>
          {addStep < 3
            ? <button className="btn primary" type="button" onClick={() => {
              if (addStep === 1 && !name.trim()) { setAddError('اول نام عادت را وارد کن.'); return }
              if (addStep === 2 && schedule.type === 'weekdays' && !schedule.days_of_week?.length) { setAddError('حداقل یک روز هفته را انتخاب کن.'); return }
              setAddError(''); setAddStep((step) => step + 1)
            }}>بعدی <ChevronRight size={15} /></button>
            : <button className="btn primary habit-create-submit" type="submit" disabled={!name.trim() || busy === 'add'}>
              {busy === 'add' ? <RefreshSpinner /> : <Plus size={15} />} {busy === 'add' ? 'در حال ساخت…' : 'ذخیره و ساخت عادت'}
            </button>}
        </div>
      </form>
    </div>}

    {toast && <div className="xp-toast">{toast}</div>}
  </div>
}

function RefreshSpinner() {
  return <span className="mini-spinner" aria-label="…" />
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
            <c.icon size={13} /> {c.label}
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
