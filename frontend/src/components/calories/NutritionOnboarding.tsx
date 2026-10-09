import { useState } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { SegmentedControl } from '../ui/SegmentedControl'
import { ProgressBar } from '../ui/ProgressBar'
import type { NutritionProfile } from '../../api'
import { formatNumber, parseFaDigits, toFaDigits } from '../../lib/format'

const STEPS = ['وزن و هدف', 'جنسیت و قد', 'فعالیت و هدف', 'خلاصه'] as const

const ACTIVITY_OPTIONS: { value: NutritionProfile['activityLevel']; label: string }[] = [
  { value: 'sedentary', label: 'کم‌تحرک' },
  { value: 'light', label: 'سبک (1–3 روز)' },
  { value: 'moderate', label: 'متوسط (3–5 روز)' },
  { value: 'active', label: 'فعال (6–7 روز)' },
  { value: 'very_active', label: 'خیلی فعال' },
]

type Props = {
  onSave: (profile: Omit<NutritionProfile, 'userId' | 'targetCalories'>) => Promise<void>
  busy?: boolean
}

/**
 * Nutrition onboarding (Section 9.7.2). It replaces the calorie screen entirely
 * until a profile exists — this is the feature's empty state, not a banner.
 */
export function NutritionOnboarding({ onSave, busy = false }: Props) {
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({
    currentWeightKg: 70,
    targetWeightKg: 65,
    heightCm: 175,
    age: 28,
    sex: 'male' as 'male' | 'female',
    activityLevel: 'moderate' as NutritionProfile['activityLevel'],
    goal: 'maintain' as NutritionProfile['goal'],
  })
  const [error, setError] = useState('')

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }))

  async function finish() {
    setError('')
    try {
      await onSave({
        currentWeightKg: form.currentWeightKg,
        targetWeightKg: form.targetWeightKg,
        heightCm: form.heightCm,
        age: form.age,
        sex: form.sex,
        activityLevel: form.activityLevel,
        goal: form.goal,
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ذخیره پروفایل انجام نشد.')
    }
  }

  return <div className="nutrition-onboarding" dir="rtl">
    <div className="nutrition-onboarding-steps" aria-hidden="true">
      {STEPS.map((label, index) => <span key={label} className={index <= step ? 'is-active' : ''} style={{ flex: index <= step ? 2 : 1 }} />)}
    </div>
    <span className="section-label">NUTRITION SETUP · {toFa(step + 1)} از {toFa(STEPS.length)}</span>
    <h1>{STEPS[step]}</h1>

    {step === 0 && <div className="nutrition-onboarding-fields">
      <Input label="وزن فعلی (کیلوگرم)" inputMode="decimal" value={toFaDigits(form.currentWeightKg)}
        onChange={(event) => set('currentWeightKg', Number(parseFaDigits(event.target.value)) || 0)} />
      <Input label="وزن هدف (کیلوگرم)" inputMode="decimal" value={toFaDigits(form.targetWeightKg)}
        onChange={(event) => set('targetWeightKg', Number(parseFaDigits(event.target.value)) || 0)} />
    </div>}

    {step === 1 && <div className="nutrition-onboarding-fields">
      <SegmentedControl<'male' | 'female'> label="جنسیت" value={form.sex} onChange={(sex) => set('sex', sex)}
        options={[{ value: 'male', label: 'مرد' }, { value: 'female', label: 'زن' }]} />
      <Input label="قد (سانتی‌متر)" inputMode="numeric" value={toFaDigits(form.heightCm)}
        onChange={(event) => set('heightCm', Number(parseFaDigits(event.target.value)) || 0)} />
      <Input label="سن" inputMode="numeric" value={toFaDigits(form.age)}
        onChange={(event) => set('age', Number(parseFaDigits(event.target.value)) || 0)} />
    </div>}

    {step === 2 && <div className="nutrition-onboarding-fields">
      <SegmentedControl<NutritionProfile['activityLevel']> label="سطح فعالیت" value={form.activityLevel} onChange={(activityLevel) => set('activityLevel', activityLevel)}
        options={ACTIVITY_OPTIONS} />
      <SegmentedControl<NutritionProfile['goal']> label="هدف" value={form.goal} onChange={(goal) => set('goal', goal)}
        options={[{ value: 'lose', label: 'کاهش وزن' }, { value: 'maintain', label: 'ثبات' }, { value: 'gain', label: 'افزایش' }]} />
    </div>}

    {step === 3 && <div className="nutrition-onboarding-summary">
      <p>هدف کالری روزانه با فرمول Mifflin-St Jeor و ضریب فعالیت محاسبه می‌شود و همیشه قابل تغییر دستی است.</p>
      <ProgressBar label={`فاصله تا هدف: ${toFa(Math.abs(form.currentWeightKg - form.targetWeightKg))} کیلوگرم`}
        value={Math.min(100, Math.abs(form.currentWeightKg - form.targetWeightKg) / Math.max(1, form.currentWeightKg) * 300)} showValue />
      <small>این یک تخمین اولیه است؛ بعداً می‌توانی هدف کالری را دستی تغییر بدهی.</small>
    </div>}

    {error && <p className="dash-inline-error" role="alert">{error}</p>}

    <div className="nutrition-onboarding-actions">
      <Button variant="ghost" onClick={() => setStep((value) => Math.max(0, value - 1))} disabled={step === 0 || busy}>بازگشت</Button>
      {step < STEPS.length - 1
        ? <Button variant="primary" onClick={() => setStep((value) => Math.min(STEPS.length - 1, value + 1))}>ادامه</Button>
        : <Button variant="primary" loading={busy} onClick={() => void finish()}>شروع ثبت غذا</Button>}
    </div>
  </div>
}

function toFa(value: number): string {
  return formatNumber(value)
}
