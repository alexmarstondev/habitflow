import { useState, type FormEvent } from 'react'
import { ArrowLeftRight, Lock, Mail, ShieldCheck, Zap } from 'lucide-react'
import { loginEmail, registerEmail, type ApiError } from '../api'
import { THEMES } from '../lib/theme'

const BOT_URL = 'https://t.me/Streak_counteralbot'

type Mode = 'login' | 'register'

export default function LoginView({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!email.trim() || !password || busy) return
    setBusy(true)
    setError('')
    try {
      if (mode === 'register') {
        await registerEmail({ email: email.trim(), password, display_name: name.trim() })
      } else {
        await loginEmail({ email: email.trim(), password })
      }
      onDone()
    } catch (e) {
      const apiError = e as ApiError
      setError(apiError.message.replace(/^API error \d+:\s*/, '') || 'ورود ناموفق بود.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-page" dir="rtl">
    <div className="auth-visual" aria-hidden="true">
      <div className="auth-glow" />
      <div className="auth-brand">
        <div className="brand-mark">HF</div>
        <b>HABIT<b className="accent">FLOW</b></b>
      </div>
      <p className="auth-tagline">عادت بساز. پیشرفت کن.<br />رشدت رو ببین.</p>
      <ul className="auth-points">
        <li>🔥 استریک روزانه و انگیزه پایدار</li>
        <li>⚡ XP، سطح و دستاوردها</li>
        <li>👥 رقابت گروهی accountability</li>
        <li>📊 Contribution Graph و تحلیل پیشرفت</li>
      </ul>
      <div className="auth-theme-strip">
        {THEMES.slice(0, 8).map((theme) => (
          <span key={theme.id} style={{
            background: `linear-gradient(135deg, ${theme.swatch.accent}, ${theme.swatch.surface})`,
          }} />
        ))}
      </div>
    </div>

    <div className="auth-panel">
      <span className="section-label">{mode === 'login' ? 'WELCOME BACK' : 'CREATE ACCOUNT'}</span>
      <h1>{mode === 'login' ? 'ورود به HabitFlow' : 'ساخت حساب جدید'}</h1>

      <form className="auth-form" onSubmit={submit}>
        {mode === 'register' && (
          <label className="field">
            <span>نام نمایشی</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80}
              placeholder="مثلاً آرشام" autoComplete="nickname" />
          </label>
        )}
        <label className="field">
          <span><Mail size={13} /> ایمیل</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com" autoComplete="email" maxLength={254} dir="ltr" />
        </label>
        <label className="field">
          <span><Lock size={13} /> رمز عبور</span>
          <input type="password" required value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'register' ? 'حداقل ۸ کاراکتر' : '••••••••'}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'} dir="ltr"
            minLength={mode === 'register' ? 8 : undefined} />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button type="submit" className="btn primary auth-submit" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'ورود' : 'ساخت حساب'} <ArrowLeftRight size={15} />
        </button>
      </form>

      <div className="auth-divider"><span>یا</span></div>

      <a href={`${BOT_URL}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', display: 'block' }}>
        <button type="button" className="btn telegram-btn">
          🟦 ادامه با تلگرام
        </button>
      </a>

      <p className="auth-switch">
        {mode === 'login' ? 'حساب نداری؟' : 'قبلاً ثبت‌نام کرده‌ای؟'}
        <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
          {mode === 'login' ? 'ساخت حساب' : 'ورود'}
        </button>
      </p>

      <small className="auth-footnote">
        <ShieldCheck size={12} /> رمزها با PBKDF2 هش می‌شوند · تلگرام با HMAC رسمی تأیید می‌شود
      </small>
      <small className="auth-footnote muted-row"><Zap size={11} /> با ورود از داخل Mini App تلگرام هم می‌توانی اکانت ایمیل بسازی</small>
    </div>
  </main>
}
