import { useMemo, useState, type ComponentType, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Bell, Check, ChevronDown, CircleHelp, Flame, Palette, Plus, Sparkles, Target, X } from 'lucide-react'
import type { HabitSchedule } from '../../api'
import { ColorPicker, IconPicker } from '../IconColorPicker'
import { NumberStepper } from '../NumberStepper'
import { renderHabitIcon } from '../../lib/habitIcon'
import './HabitWizard.css'

export type HabitWizardCategory = {
  value: string
  label: string
  color: string
  icon: ComponentType<{ size?: number }>
  hint: string
}

export type HabitWizardValue = {
  name: string
  description: string
  icon: string
  color: string
  category: string
  customCategory: string
  schedule: HabitSchedule
  difficulty: 'easy' | 'medium' | 'hard'
  goal: string
  reminder: string
  advancedOpen: boolean
  streakProtection: boolean
  xpReward: number
  accountability: boolean
  privateHabit: boolean
}

type Props = {
  categories: HabitWizardCategory[]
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

const SCHEDULES: Array<{ value: HabitSchedule['type']; label: string; hint: string }> = [
  { value: 'daily', label: 'هر روز', hint: 'برای ساختن ریتم ثابت' },
  { value: 'weekdays', label: 'روزهای مشخص', hint: 'انتخاب روزهای هفته' },
  { value: 'times_per_week', label: 'چند بار در هفته', hint: 'مثلاً ۳ بار' },
  { value: 'interval', label: 'فاصله‌دار', hint: 'مثلاً هر ۲ روز' },
]

function scheduleFor(type: HabitSchedule['type']): HabitSchedule {
  if (type === 'weekdays') return { type, days_of_week: [] }
  if (type === 'times_per_week') return { type, target_count: 3 }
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
    difficulty: 'easy',
    goal: '',
    reminder: '',
    advancedOpen: false,
    streakProtection: true,
    xpReward: 10,
    accountability: false,
    privateHabit: false,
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
  return `هر ${schedule.interval_days ?? 2} روز`
}

export default function HabitWizard({ categories, initial, busy = false, error = '', onClose, onSubmit }: Props) {
  const [step, setStep] = useState(1)
  const [value, setValue] = useState(() => defaultValue(initial))
  const selectedDays = new Set(value.schedule.days_of_week ?? [])
  const selectedCategory = categories.find((category) => category.value === value.category)
  const nextWeekday = useMemo(() => {
    const today = new Date().getDay()
    const days = value.schedule.type === 'weekdays' ? value.schedule.days_of_week ?? [] : WEEKDAYS.map((day) => day.value)
    const next = WEEKDAYS.find((day) => days.includes(day.value) && day.value !== today)
    return next?.label ?? 'امروز'
  }, [value.schedule])

  function update(patch: Partial<HabitWizardValue>) { setValue((current) => ({ ...current, ...patch })) }
  function toggleDay(day: number) {
    const next = new Set(selectedDays)
    if (next.has(day)) next.delete(day); else next.add(day)
    update({ schedule: { ...value.schedule, days_of_week: WEEKDAYS.filter((item) => next.has(item.value)).map((item) => item.value) } })
  }
  function canContinue() {
    if (step === 1) return Boolean(value.name.trim())
    if (step === 2) return value.schedule.type !== 'weekdays' || Boolean(value.schedule.days_of_week?.length)
    return true
  }

  return (
    <div className="habit-wizard-backdrop" onClick={onClose}>
      <form className="habit-wizard" onSubmit={(event) => { event.preventDefault(); if (step === 4 && canContinue()) onSubmit(value) }} onClick={(event) => event.stopPropagation()} aria-label="ساخت عادت جدید">
        <header className="habit-wizard-header">
          <div className="habit-wizard-brand"><span><Sparkles size={15} /></span><div><b>ساخت عادت</b><small>یک قدم کوچک، یک سیستم ماندگار</small></div></div>
          <button type="button" className="habit-wizard-close" onClick={onClose} aria-label="بستن"><X size={18} /></button>
        </header>

        <div className="habit-wizard-body">
          <nav className="habit-wizard-rail" aria-label="مراحل ساخت عادت">
            {[['۰۱', 'هویت', 'اسم و ظاهر'], ['۰۲', 'برنامه', 'روزهای انجام'], ['۰۳', 'هدف', 'مقدار و یادآور'], ['۰۴', 'پیشرفته', 'اختیاری']].map(([number, title, hint], index) => (
              <button key={number} type="button" className={step === index + 1 ? 'active' : ''} onClick={() => setStep(index + 1)} aria-current={step === index + 1 ? 'step' : undefined}>
                <b>{number}</b><span><strong>{title}</strong><small>{hint}</small></span>
              </button>
            ))}
            <div className="habit-wizard-rail-tip"><CircleHelp size={14} /><span>بعداً هم می‌توانی همه‌چیز را ویرایش کنی.</span></div>
          </nav>

          <main className="habit-wizard-content">
            {step === 1 && <section className="wizard-step">
              <div className="wizard-step-heading"><span>۱</span><div><h2>این عادت را قابل دیدن کن</h2><p>اسم، توضیح و ظاهری انتخاب کن که هر بار به تو جهت بدهد.</p></div></div>
              <label className="wizard-field"><span>نام عادت <em>{value.name.length}/۸۰</em></span><input name="habit-name" autoFocus maxLength={80} value={value.name} onChange={(event) => update({ name: event.target.value })} placeholder="مثلاً ۲۰ دقیقه مطالعه…" /></label>
              <label className="wizard-field"><span>توضیح کوتاه <em>اختیاری</em></span><textarea name="habit-description" maxLength={120} value={value.description} onChange={(event) => update({ description: event.target.value })} placeholder="چرا این عادت برایت مهم است؟…" rows={3} /></label>
              <div className="wizard-panel"><div><b>آیکون و رنگ</b><small>از نشانه‌ای استفاده کن که در یک نگاه شناخته شود.</small></div><div className="wizard-visual-controls"><IconPicker value={value.icon} onPick={(icon) => update({ icon })} /><ColorPicker value={value.color} onPick={(color) => update({ color })} /></div></div>
              <div className="wizard-field"><span>دسته‌بندی</span><div className="wizard-category-grid" role="radiogroup" aria-label="دسته‌بندی عادت">{categories.map((category) => <button key={category.value} type="button" className={value.category === category.value ? 'active' : ''} onClick={() => update({ category: category.value })} style={{ '--wizard-category': category.color } as CSSProperties}><category.icon size={15} /><span>{category.label}</span></button>)}</div></div>
              {value.category === 'custom' && <label className="wizard-field compact"><span>نام دستهٔ شخصی</span><input name="custom-category" value={value.customCategory} onChange={(event) => update({ customCategory: event.target.value })} placeholder="مثلاً سلامت روان…" /></label>}
            </section>}

            {step === 2 && <section className="wizard-step">
              <div className="wizard-step-heading"><span>۲</span><div><h2>ریتمی برای زندگی واقعی</h2><p>روزهایی را انتخاب کن که احتمال انجامشان بیشتر است، نه فقط ایده‌آل‌ترین حالت.</p></div></div>
              <div className="wizard-schedule-grid" role="radiogroup" aria-label="نوع برنامه">{SCHEDULES.map((schedule) => <button type="button" key={schedule.value} className={value.schedule.type === schedule.value ? 'active' : ''} onClick={() => update({ schedule: scheduleFor(schedule.value) })}><strong>{schedule.label}</strong><small>{schedule.hint}</small></button>)}</div>
              {value.schedule.type === 'weekdays' && <div className="wizard-weekdays" role="group" aria-label="روزهای هفته">{WEEKDAYS.map((day) => <button type="button" key={day.value} className={selectedDays.has(day.value) ? 'selected' : ''} style={{ '--day-color': day.color } as CSSProperties} onClick={() => toggleDay(day.value)} aria-pressed={selectedDays.has(day.value)}><b>{day.short}</b><span>{day.label}</span></button>)}</div>}
              {value.schedule.type === 'times_per_week' && <label className="wizard-inline-number"><span>تعداد دفعات در هفته</span><NumberStepper value={value.schedule.target_count ?? 3} min={1} max={7} label="تعداد دفعات در هفته" onChange={(next) => update({ schedule: { ...value.schedule, target_count: typeof next === 'number' ? next : 1 } })} /></label>}
              {value.schedule.type === 'interval' && <label className="wizard-inline-number"><span>هر چند روز یک‌بار؟</span><NumberStepper value={value.schedule.interval_days ?? 2} min={2} max={30} label="فاصلهٔ عادت" onChange={(next) => update({ schedule: { ...value.schedule, interval_days: typeof next === 'number' ? next : 2 } })} /></label>}
              <div className="wizard-schedule-insights"><div><Check size={15} /><span>{value.schedule.type === 'weekdays' && selectedDays.size === 0 ? 'هنوز روزی انتخاب نشده' : 'این عادت برای امروز برنامه دارد'}</span></div><div><Target size={15} /><span>نوبت بعدی: {nextWeekday}</span></div><div><Flame size={15} /><span>{scheduleSummary(value.schedule)}</span></div></div>
            </section>}

            {step === 3 && <section className="wizard-step">
              <div className="wizard-step-heading"><span>۳</span><div><h2>هدف را کوچک و روشن نگه دار</h2><p>یک معیار مشخص، شروع عادت را آسان‌تر می‌کند.</p></div></div>
              <div className="wizard-choice-label">سطح سختی</div><div className="wizard-difficulty" role="radiogroup" aria-label="سطح سختی">{[['easy', 'آسان', 'برای شروع بدون فشار'], ['medium', 'متوسط', 'کمی چالش، کاملاً شدنی'], ['hard', 'سخت', 'برای روزهای جدی']].map(([key, label, hint]) => <button type="button" key={key} className={value.difficulty === key ? `active ${key}` : ''} onClick={() => update({ difficulty: key as HabitWizardValue['difficulty'] })}><strong>{label}</strong><small>{hint}</small></button>)}</div>
              <label className="wizard-field"><span>هدف قابل اندازه‌گیری <em>اختیاری</em></span><input name="habit-goal" maxLength={80} value={value.goal} onChange={(event) => update({ goal: event.target.value })} placeholder="مثلاً ۲۰ صفحه یا ۳۰ دقیقه…" /></label>
              <label className="wizard-field"><span><Bell size={14} /> یادآور</span><input name="habit-reminder" type="time" value={value.reminder} onChange={(event) => update({ reminder: event.target.value })} /></label>
            </section>}

            {step === 4 && <section className="wizard-step">
              <div className="wizard-step-heading"><span>۴</span><div><h2>تنظیمات پیشرفته</h2><p>این بخش اختیاری است؛ برای شروع لازم نیست چیزی تغییر بدهی.</p></div></div>
              <button type="button" className="wizard-advanced-toggle" onClick={() => update({ advancedOpen: !value.advancedOpen })}><span><Palette size={15} /> تنظیمات بیشتر</span><ChevronDown className={value.advancedOpen ? 'rotated' : ''} size={16} /></button>
              {value.advancedOpen && <div className="wizard-advanced-list"><label><span>محافظت از زنجیره</span><input type="checkbox" checked={value.streakProtection} onChange={(event) => update({ streakProtection: event.target.checked })} /></label><label><span>امتیاز رشد: {value.xpReward}</span><input type="range" min={0} max={50} value={value.xpReward} onChange={(event) => update({ xpReward: Number(event.target.value) })} /></label><label><span>گزارش خصوصی</span><input type="checkbox" checked={value.privateHabit} onChange={(event) => update({ privateHabit: event.target.checked })} /></label><label><span>همراه accountability</span><input type="checkbox" checked={value.accountability} onChange={(event) => update({ accountability: event.target.checked })} /></label></div>}
              <div className="wizard-final-note"><Check size={17} /><div><strong>همه‌چیز آماده است</strong><span>بعد از ساخت، این عادت در چک‌لیست امروز و تقویم تو دیده می‌شود.</span></div></div>
            </section>}
          </main>

          <aside className="habit-wizard-preview">
            <div className="preview-label">پیش‌نمایش زنده</div>
            <div className="preview-card" style={{ '--wizard-preview': value.color } as CSSProperties}><div className="preview-icon">{renderHabitIcon(value.icon, 24)}</div><div className="preview-card-copy"><strong>{value.name.trim() || 'نام عادت'}</strong><span>{value.description.trim() || 'توضیح کوتاه عادت'}</span></div><div className="preview-rule" /><div className="preview-detail"><span>برنامه</span><b>{scheduleSummary(value.schedule)}</b></div><div className="preview-detail"><span>دسته</span><b>{value.category === 'custom' && value.customCategory.trim() ? value.customCategory : selectedCategory?.label ?? 'سایر'}</b></div><div className="preview-check"><span className="preview-check-box"><Check size={13} /></span><span>برای امروز آماده است</span></div></div>
            <div className="preview-tip"><Sparkles size={14} /><span>عادت‌های کوچک، نتیجه‌های قابل دیدن.</span></div>
          </aside>
        </div>

        {error && <div className="habit-wizard-error" role="alert" aria-live="polite">{error}</div>}
        <footer className="habit-wizard-footer"><button type="button" className="wizard-secondary" onClick={() => step === 1 ? onClose() : setStep((current) => current - 1)}>{step === 1 ? 'انصراف' : <><ArrowRight size={15} /> قبلی</>}</button><span className="wizard-progress">{step} از ۴</span>{step < 4 ? <button type="button" className="wizard-primary" onClick={() => canContinue() && setStep((current) => current + 1)} disabled={!canContinue()}>بعدی <ArrowLeft size={15} /></button> : <button type="submit" className="wizard-primary" disabled={busy || !canContinue()}>{busy ? 'در حال ساخت…' : <><Plus size={15} /> ساخت عادت</>}</button>}</footer>
      </form>
    </div>
  )
}
