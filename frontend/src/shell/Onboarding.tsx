import { useEffect, useRef, useState } from 'react'
import { BookOpen, Check, ChevronLeft, Code2, Dumbbell, ExternalLink, Flame, Github, Hand, Link, MessageSquare, Repeat, Sparkles, Target, X, Zap } from 'lucide-react'
import { createHabit, getMe } from '../api'
import { useFocusTrap } from '../lib/useFocusTrap'

type Step = 0 | 1 | 2 | 3 | 4

const GOALS = [
  { key: 'habit', label: 'ساخت عادت', icon: Repeat },
  { key: 'study', label: 'درس خواندن', icon: BookOpen },
  { key: 'code', label: 'برنامه‌نویسی', icon: Code2 },
  { key: 'fitness', label: 'ورزش', icon: Dumbbell },
  { key: 'language', label: 'یادگیری زبان', icon: MessageSquare },
  { key: 'productivity', label: 'بهره‌وری', icon: Zap },
  { key: 'other', label: 'سایر', icon: Sparkles },
]

const HABIT_SUGGESTIONS = ['مطالعه 15 دقیقه', 'ورزش روزانه', 'تمرین کدنویسی', 'مرور لغات زبان', 'نوشتن ژورنال']

export default function Onboarding({ onDone }: {
  name?: string
  onDone: (goalKey: string | null) => void
}) {
  const [step, setStep] = useState<Step>(0)
  const [goal, setGoal] = useState<string | null>(null)
  const [habitName, setHabitName] = useState('')
  const [busy, setBusy] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)
  useFocusTrap(panelRef, true, skip)

  useEffect(() => {
    getMe().then((me) => setDisplayName((me.display_name || '').split(' ')[0])).catch(() => undefined)
  }, [])
  const name = displayName || ''

  function skip() { onDone(goal) }

  async function finish() {
    if (habitName.trim()) {
      setBusy(true)
      try { await createHabit(habitName.trim()) } catch { /* non-fatal */ } finally { setBusy(false) }
    }
    onDone(goal)
  }

  return <div className="onboard-backdrop" ref={panelRef} role="dialog" aria-modal="true" tabIndex={-1} onClick={(e) => { if (e.target === e.currentTarget) skip(); }}>
    <div className="onboard-card" onClick={(e) => e.stopPropagation()}>
      <button className="onboard-skip" onClick={skip} aria-label="رد کردن"><X size={16} /></button>

      <div className="onboard-progress" aria-hidden="true">
        {[0, 1, 2, 3].map((dot) => (
          <i key={dot} className={step >= dot + 1 ? 'done' : step === dot ? 'active' : ''} />
        ))}
      </div>

      {step === 0 && <>
        <div className="onboard-emoji badge-unlock"><Hand size={24} /></div>
        <h2>خوش اومدی{name ? `، ${name.split(' ')[0]}` : ''}!</h2>
        <p className="onboard-p">
          زنترا جاییه برای ساخت عادت، دنبال کردن پیشرفت و تبدیل رشد روزانه به یک مسیر قابل مشاهده. <Flame size={16} className="inline-icon" />
        </p>
        <button className="btn primary onboard-next" onClick={() => setStep(1)}>
          بزن بریم <ChevronLeft size={16} />
        </button>
      </>}

      {step === 1 && <>
        <span className="section-label">STEP 1</span>
        <h2><Target size={20} className="inline-icon" /> هدفت چیه؟</h2>
        <div className="onboard-goals">
          {GOALS.map((option) => (
            <button key={option.key}
              className={`onboard-goal ${goal === option.key ? 'selected' : ''}`}
              onClick={() => setGoal(option.key)}>
              <span><option.icon size={16} /></span>{option.label}
            </button>
          ))}
        </div>
        <button className="btn primary onboard-next" disabled={!goal} onClick={() => setStep(2)}>
          ادامه <ChevronLeft size={16} />
        </button>
      </>}

      {step === 2 && <>
        <span className="section-label">STEP 2</span>
        <h2><Flame size={20} className="inline-icon" /> اولین عادتت رو بساز</h2>
        <input className="onboard-input" value={habitName} maxLength={80}
          onChange={(e) => setHabitName(e.target.value)}
          aria-label="نام اولین عادت" placeholder="مثلاً مطالعهٔ 10 دقیقه‌ای" autoFocus />
        <div className="onboard-chips">
          {HABIT_SUGGESTIONS.map((suggestion) => (
            <button key={suggestion} type="button"
              onClick={() => setHabitName(suggestion)}>{suggestion}</button>
          ))}
        </div>
        <div className="onboard-row">
          <button className="btn ghost" onClick={() => setStep(3)}>بدون عادت ادامه بده</button>
          <button className="btn primary" disabled={!habitName.trim()} onClick={() => void finish()}>
            <Check size={16} /> ساخت و ادامه
          </button>
        </div>
      </>}

      {step === 3 && <>
        <span className="section-label">STEP 3</span>
        <h2><Link size={20} className="inline-icon" /> حسابت رو وصل کن</h2>
        <p className="onboard-p">
          می‌تونی تلگرام رو از داخل تنظیمات ← اتصال‌ها به همین حساب وصل کنی تا امتیاز رشد، استریک و داده ربات
          همه یکجا بشن.
        </p>
        <div className="onboard-links">
          <div className="onboard-link-row"><span><ExternalLink size={14} className="inline-icon" /> تلگرام</span><small>از داخل ربات یا صفحهٔ اتصال‌ها</small></div>
          <div className="onboard-link-row soon"><span><Github size={14} className="inline-icon" /> GitHub</span><small>همین حالا در اتصال‌ها</small></div>
        </div>
        <button className="btn primary onboard-next" onClick={() => void finish()}>
          <Sparkles size={16} /> تمام
        </button>
      </>}

      {step !== 2 && (
        <button className="link-btn onboard-later" onClick={skip}>فعلاً نه، رد کن</button>
      )}
      {_busyGuard(busy)}
    </div>
  </div>
}

function _busyGuard(busy: boolean) {
  return busy ? <small className="onboard-busy">در حال ساخت…</small> : null
}
