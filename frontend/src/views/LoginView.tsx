import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeftRight, Check, ExternalLink, Lock, Mail, ShieldCheck, Zap } from 'lucide-react'
import {
  getTelegramLinkStatus, loginEmail, registerEmail, startTelegramLink,
  type ApiError, type TelegramLinkStart,
} from '../api'
import { THEMES } from '../lib/theme'
import { BrandMark } from '../components/Brand'

const BOT_URL = 'https://t.me/Streak_counteralbot'

type Mode = 'login' | 'register'
type LinkState = 'idle' | 'waiting' | 'linked' | 'expired' | 'conflict' | 'error'

export default function LoginView({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // ---- desktop Telegram linking (secure single-use code flow) ----
  const [link, setLink] = useState<TelegramLinkStart | null>(null)
  const [linkState, setLinkState] = useState<LinkState>('idle')
  const pollRef = useRef<number | null>(null)

  useEffect(() => () => { if (pollRef.current) window.clearInterval(pollRef.current) }, [])

  async function beginTelegramConnect() {
    setError('')
    try {
      const started = await startTelegramLink()
      setLink(started)
      setLinkState('waiting')
      if (started.deep_link) window.open(started.deep_link, '_blank', 'noopener')
      if (pollRef.current) window.clearInterval(pollRef.current)
      pollRef.current = window.setInterval(async () => {
        try {
          const status = await getTelegramLinkStatus(started.request_id)
          if (status.status === 'linked') {
            setLinkState('linked')
            if (pollRef.current) window.clearInterval(pollRef.current)
            window.setTimeout(onDone, 900)
          } else if (status.status === 'expired') {
            setLinkState('expired')
            if (pollRef.current) window.clearInterval(pollRef.current)
          } else if (status.status === 'conflict') {
            setLinkState('conflict')
            if (pollRef.current) window.clearInterval(pollRef.current)
          }
        } catch { /* transient poll errors are non-fatal */ }
      }, 2500)
    } catch (e) {
      setLinkState('error')
      setError(e instanceof Error ? e.message.replace(/^API error \d+:\s*/, '') : 'شروع اتصال ناموفق بود.')
    }
  }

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
        <BrandMark size={44} />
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

      <button type="button" className="btn telegram-btn" onClick={() => void beginTelegramConnect()}
        disabled={linkState === 'waiting'}>
        🟦 ادامه با تلگرام <ExternalLink size={14} />
      </button>

      {linkState === 'waiting' && link && (
        <div className="tg-link-panel" role="status">
          <b>اتصال تلگرام در انتظار تأیید…</b>
          <ol>
            <li>تلگرام باز شد؟ روی <b>Start</b> بزن تا کد مصرف شود.</li>
            {!link.deep_link && <li>این کد را در ربات بفرست:</li>}
          </ol>
          {!link.deep_link && <code className="tg-code">{link.code}</code>}
          <a className="btn small" href={link.deep_link ?? BOT_URL} target="_blank" rel="noreferrer">
            باز کردن دوبارهٔ تلگرام <ExternalLink size={13} />
          </a>
          <small>کد ۱۰ دقیقه اعتبار دارد و فقط یک‌بار قابل استفاده است.</small>
        </div>
      )}
      {linkState === 'linked' && (
        <div className="tg-link-panel ok" role="status">
          <Check size={16} /> تلگرام با موفقیت وصل شد! در حال ورود…
        </div>
      )}
      {(linkState === 'expired' || linkState === 'conflict' || linkState === 'error') && (
        <div className="tg-link-panel err">
          {linkState === 'expired' && <>⏳ کد منقضی شد — دوباره تلاش کن.</>}
          {linkState === 'conflict' && <>⚠️ این تلگرام به حساب دیگری متصل است.</>}
          {linkState === 'error' && <>❌ اتصال برقرار نشد.</>}
          <button type="button" className="btn small" onClick={() => void beginTelegramConnect()}>
            تلاش دوباره
          </button>
        </div>
      )}

      <div className="auth-divider"><span>یا با ایمیل</span></div>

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

      <p className="auth-switch">
        {mode === 'login' ? 'حساب نداری؟' : 'قبلاً ثبت‌نام کرده‌ای؟'}
        <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
          {mode === 'login' ? 'ساخت حساب' : 'ورود'}
        </button>
      </p>

      <small className="auth-footnote">
        <ShieldCheck size={12} /> رمزها با PBKDF2 هش می‌شوند · تلگرام با HMAC رسمی تأیید می‌شود
      </small>
      <small className="auth-footnote muted-row"><Zap size={11} /> داخل Mini App تلگرام هم بدون فرم وارد می‌شوی</small>
    </div>
  </main>
}