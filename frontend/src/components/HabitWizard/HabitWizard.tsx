import { useState, type CSSProperties, type FormEvent } from 'react'
import { ChevronDown, Flame, Plus, Sparkles, X } from 'lucide-react'
import type { HabitSchedule } from '../../api'
import { ColorPicker, IconPicker } from '../IconColorPicker'
import { NumberStepper } from '../ui/NumberStepper'
import { renderHabitIcon } from '../../lib/habitIcon'
import './HabitWizard.css'

/** Every field here maps 1:1 onto the server's habit model — nothing is
    collected that the API cannot store. Difficulty/XP/streak-protection were
    removed in Stage 2: they looked like settings but were silently discarded
    on submit. Categories are deliberately NOT collected here either: they are
    client-side only and editable from the habit's edit card, so the quick add
    stays a quick add. */
export type HabitWizardValue = {
  name: string
  description: string
  icon: string
  color: string
  category: string
  customCategory: string
  schedule: HabitSchedule
  goal: string
  reminder: string
}

type Props = {
  initial?: Partial<HabitWizardValue>
  busy?: boolean
  error?: string
  onClose: () => void
  onSubmit: (value: HabitWizardValue) => void
}

const WEEKDAYS = [
  { value: 5, short: 'ش', label: 'شنبه', color: '#22c55e' },
  { value: 6, short: 'ی', label: 'یکشنبه', color: '#eab308' },
  { value: 0, short: 'د', label: 'دوشنبه', color: '#38bdf8' },
  { value: 1, short: 'س', label: 'سه‌شنبه', color: '#a78bfa' },
  { value: 2, short: 'چ', label: 'چهارشنبه', color: '#f97316' },
  { value: 3, short: 'پ', label: 'پنجشنبه', color: '#ef4444' },
  { value: 4, short: 'ج', label: 'جمعه', color: '#ec4899' },
]

/** Names only — a quick add offers decisions, not a spec sheet of hints. */
const SCHEDULES: Array<{ value: HabitSchedule['type']; label: string }> = [
  { value: 'daily', label: 'هر روز' },
  { value: 'weekdays', label: 'روزهای مشخص' },
  { value: 'times_per_week', label: 'چند بار در هفته' },
  { value: 'times_per_month', label: 'چند بار در ماه' },
  { value: 'interval', label: 'فاصله‌دار' },
]

function scheduleFor(type: HabitSchedule['type']): HabitSchedule {
  if (type === 'weekdays') return { type, days_of_week: [] }
  if (type === 'times_per_week') return { type, target_count: 3 }
  if (type === 'times_per_month') return { type, target_count: 8 }
  if (type === 'interval') return { type, interval_days: 2 }
  return { type }
}

function defaultValue(initial?: Partial<HabitWizardValue>): HabitWizardValue {
  return {
    name: '',
    description: '',
    icon: 'sparkle',
    color: '#38bdf8',
    category: 'custom',
    customCategory: '',
    schedule: { type: 'daily' },
    goal: '',
    reminder: '',
    ...initial,
  }
}

function scheduleSummary(schedule: HabitSchedule): string {
  if (schedule.type === 'daily') return 'هر روز'
  if (schedule.type === 'weekdays') {
    const count = schedule.days_of_week?.length ?? 0
    return count ? `${count} روز در هفته` : 'روزهای انتخابی'
  }
  if (schedule.type === 'times_per_week') return `${schedule.target_count ?? 3} بار در هفته`
  if (schedule.type === 'times_per_month') return `${schedule.target_count ?? 8} بار در ماه`
  return `هر ${schedule.interval_days ?? 2} روز`
}

/**
 * One screen, no tour, no spec sheet: what to call it, how often, how it
 * looks, and the optional target — description and reminder sit behind
 * «جزئیات بیشتر» so the default view is four decisions and a button. The
 * submit button is the validity check (a weekday rhythm needs a day), so
 * there is no "next" to strand half a habit.
 */
export default function HabitWizard({ initial, busy = false, error = '', onClose, onSubmit }: Props) {
  const [value, setValue] = useState(() => defaultValue(initial))
  const [showDetails, setShowDetails] = useState(false)
  const selectedDays = new Set(value.schedule.days_of_week ?? [])

  function update(patch: Partial<HabitWizardValue>) { setValue((current) => ({ ...current, ...patch })) }
  function toggleDay(day: number) {
    const next = new Set(selectedDays)
    if (next.has(day)) next.delete(day); else next.add(day)
    update({ schedule: { ...value.schedule, days_of_week: WEEKDAYS.filter((item) => next.has(item.value)).map((item) => item.value) } })
  }
  function canSubmit() {
    if (!value.name.trim()) return false
    if (value.schedule.type === 'weekdays' && !value.schedule.days_of_week?.length) return false
    return true
  }
  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (canSubmit() && !busy) onSubmit(value)
  }

  const needsDay = value.schedule.type === 'weekdays' && selectedDays.size === 0

  return (
    <div className="habit-wizard-backdrop" onClick={onClose} onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
      <form className="habit-wizard" onSubmit={submit} onClick={(event) => event.stopPropagation()} aria-label="ساخت عادت جدید">
        <header className="habit-wizard-header">
          <div className="habit-wizard-brand"><span><Sparkles size={16} /></span><div><b>ساخت عادت</b><small>یک قدم کوچک، یک سیستم ماندگار</small></div></div>
          <button type="button" className="habit-wizard-close" onClick={onClose} aria-label="بستن"><X size={18} /></button>
        </header>

        <div className="habit-wizard-body">
          <main className="habit-wizard-content">
            <label className="wizard-field wizard-name">
              <span>نام عادت <em>{value.name.length}/80</em></span>
              <input name="habit-name" autoFocus maxLength={80} value={value.name} onChange={(event) => update({ name: event.target.value })} placeholder="مثلاً 20 دقیقه مطالعه…" />
            </label>

            <section className="wizard-group">
              <div className="wizard-group-head"><b>چند وقت یک‌بار؟</b></div>
              <div className="wizard-schedule-chips" role="radiogroup" aria-label="نوع برنامه">
                {SCHEDULES.map((schedule) => (
                  <button
                    type="button"
                    key={schedule.value}
                    className={value.schedule.type === schedule.value ? 'active' : ''}
                    aria-checked={value.schedule.type === schedule.value}
                    onClick={() => update({ schedule: scheduleFor(schedule.value) })}
                  >
                    {schedule.label}
                  </button>
                ))}
              </div>
              {value.schedule.type === 'weekdays' && <div className="wizard-weekdays" role="group" aria-label="روزهای هفته">{WEEKDAYS.map((day) => <button type="button" key={day.value} className={selectedDays.has(day.value) ? 'selected' : ''} style={{ '--day-color': day.color } as CSSProperties} onClick={() => toggleDay(day.value)} aria-pressed={selectedDays.has(day.value)}><b>{day.short}</b><span>{day.label}</span></button>)}</div>}
              {value.schedule.type === 'times_per_week' && <label className="wizard-inline-number"><span>تعداد دفعات در هفته</span><NumberStepper value={value.schedule.target_count ?? 3} min={1} max={7} label="تعداد دفعات در هفته" onChange={(next) => update({ schedule: { ...value.schedule, target_count: typeof next === 'number' ? next : 1 } })} /></label>}
              {value.schedule.type === 'times_per_month' && <label className="wizard-inline-number"><span>تعداد دفعات در ماه</span><NumberStepper value={value.schedule.target_count ?? 8} min={1} max={31} label="تعداد دفعات در ماه" onChange={(next) => update({ schedule: { ...value.schedule, target_count: typeof next === 'number' ? next : 8 } })} /></label>}
              {value.schedule.type === 'interval' && <label className="wizard-inline-number"><span>هر چند روز یک‌بار؟</span><NumberStepper value={value.schedule.interval_days ?? 2} min={2} max={30} label="فاصلهٔ عادت" onChange={(next) => update({ schedule: { ...value.schedule, interval_days: typeof next === 'number' ? next : 2 } })} /></label>}
              <p className="wizard-schedule-summary">
                <Flame size={14} />
                {needsDay ? 'حداقل یک روز انتخاب کن تا برنامه ذخیره شود' : scheduleSummary(value.schedule)}
              </p>
            </section>

            <section className="wizard-group">
              <div className="wizard-group-head"><b>ظاهر</b></div>
              <div className="wizard-visual-controls">
                <IconPicker value={value.icon} onPick={(icon) => update({ icon })} />
                <ColorPicker value={value.color} onPick={(color) => update({ color })} />
              </div>
            </section>

            <label className="wizard-field">
              <span>هدف <em>اختیاری</em></span>
              <input name="habit-goal" maxLength={80} value={value.goal} onChange={(event) => update({ goal: event.target.value })} placeholder="مثلاً 20 صفحه یا 30 دقیقه…" />
            </label>

            <button type="button" className="wizard-more" aria-expanded={showDetails} onClick={() => setShowDetails((open) => !open)}>
              <ChevronDown size={15} /> {showDetails ? 'جزئیات کمتر' : 'جزئیات بیشتر'}
            </button>
            {showDetails && (
              <div className="wizard-more-fields">
                <label className="wizard-field"><span>توضیح <em>اختیاری</em></span><textarea name="habit-description" maxLength={120} value={value.description} onChange={(event) => update({ description: event.target.value })} placeholder="چرا این عادت برایت مهم است؟…" rows={2} /></label>
                <label className="wizard-field"><span>یادآور <em>اختیاری</em></span><input name="habit-reminder" type="time" value={value.reminder} onChange={(event) => update({ reminder: event.target.value })} /></label>
              </div>
            )}

            {/* Live strip: the habit as it will appear, one row — the second
                surface (with the schedule summary above) that shows the rhythm. */}
            <div className="wizard-strip" style={{ '--wizard-preview': value.color } as CSSProperties}>
              <span className="wizard-strip-icon">{renderHabitIcon(value.icon, 18)}</span>
              <b>{value.name.trim() || 'نام عادت'}</b>
              <span className="wizard-strip-sched">{scheduleSummary(value.schedule)}</span>
            </div>
          </main>
        </div>

        {error && <div className="habit-wizard-error" role="alert" aria-live="polite">{error}</div>}
        <footer className="habit-wizard-footer">
          <button type="button" className="wizard-secondary" onClick={onClose}>انصراف</button>
          <span className="wizard-progress">بعداً هم می‌توانی همه‌چیز را ویرایش کنی.</span>
          <button type="submit" className="wizard-primary" disabled={busy || !canSubmit()}>
            {busy ? 'در حال ساخت…' : <><Plus size={16} /> ساخت عادت</>}
          </button>
        </footer>
      </form>
    </div>
  )
}
