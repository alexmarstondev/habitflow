import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeftRight, Check, ExternalLink, Lock, Moon, Smartphone, Sun } from 'lucide-react'
import {
  apiErrorMessage,
  getAuthModes, getGoogleAuthUrl, getTelegramLoginStatus, guestLogin, loginEmail,
  registerEmail, requestPhoneCode, startTelegramLogin, verifyPhoneCode, verifyTwoFactorLogin,
  type ApiError, type TelegramLinkStart,
} from '../api'
import { qk, useApiQuery } from '../queries'
import { BrandMark } from '../components/Brand'
import { Input } from '../components/ui/Input'
import { toFaDigits } from '../lib/format'
import { applyTheme, getStoredAppearanceMode, getSystemTheme } from '../lib/theme'
import { startNativeGoogleSignIn } from '../lib/native'

type Mode = 'login' | 'register'
type LinkState = 'idle' | 'waiting' | 'linked' | 'expired' | 'conflict' | 'error'

/**
 * The OAuth callback redirects back with `?auth_error=…` — without this map
 * the round-trip failed in silence (the param was never read anywhere), which
 * is exactly what "Google login does nothing" looks like to a person.
 */
const OAUTH_ERRORS: Record<string, string> = {
  google: 'ورود با گوگل انجام نشد؛ دوباره تلاش کن.',
  google_state: 'نشست امن گوگل منقضی شده بود؛ دوباره وارد شو.',
  google_link_conflict: 'این حساب گوگل به حساب دیگری متصل است.',
}

function oauthErrorFromUrl(): string {
  const code = new URLSearchParams(window.location.search).get('auth_error')
  if (!code) return ''
  return OAUTH_ERRORS[code] ?? 'ورود انجام نشد؛ دوباره تلاش کن.'
}

export default function LoginView({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(oauthErrorFromUrl)
  const [loginTheme, setLoginTheme] = useState<'dark' | 'light'>(() => {
    const mode = getStoredAppearanceMode()
    if (mode === 'system') return getSystemTheme() === 'midnight' ? 'dark' : 'light'
    return mode
  })
  // Only the auth methods the backend reports as available are offered.
  // Unloaded resolves to `undefined`, which keeps google hidden exactly as the
  // old `{ google: false }` default did.
  const { data: authModes } = useApiQuery(qk.authModes, getAuthModes)

  // ---- phone / SMS one-time code ----
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [phoneStep, setPhoneStep] = useState<'number' | 'code'>('number')
  const [phoneBusy, setPhoneBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [debugCode, setDebugCode] = useState('')
  // Two-factor second step: the single-use challenge email-login handed back,
  // plus the TOTP (or backup code) the user types.
  const [challenge, setChallenge] = useState<string | null>(null)
  const [twoFactorCode, setTwoFactorCode] = useState('')

  useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setInterval(() => setCooldown((left) => Math.max(0, left - 1)), 1000)
    return () => window.clearInterval(id)
  }, [cooldown])

  // The callback's error flag is read into `error` during render; drop it from
  // the address bar afterwards so a refresh doesn't replay a stale failure.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('auth_error')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    }
  }, [])

  function toggleLoginTheme() {
    const next = loginTheme === 'dark' ? 'light' : 'dark'
    setLoginTheme(next)
    applyTheme(next === 'dark' ? 'midnight' : 'duolingo')
  }

  // ---- desktop Telegram linking (secure single-use code flow) ----
  const [link, setLink] = useState<TelegramLinkStart | null>(null)
  const [linkState, setLinkState] = useState<LinkState>('idle')
  const pollRef = useRef<number | null>(null)

  useEffect(() => () => { if (pollRef.current) window.clearInterval(pollRef.current) }, [])

  // The Android shell reports native sign-in failures back to this screen.
  useEffect(() => {
    window.__zentraNativeAuthError = (message: string) => {
      setError(message || 'ورود با گوگل انجام نشد.')
      setBusy(false)
    }
    return () => { delete window.__zentraNativeAuthError }
  }, [])

  async function beginTelegramConnect() {
    setError('')
    // Open synchronously from the click handler so browsers do not classify
    // the Telegram deep link as a blocked popup after the API request.
    const telegramWindow = window.open('', '_blank')
    try {
      const started = await startTelegramLogin()
      setLink(started)
      setLinkState('waiting')
      if (started.deep_link) {
        if (telegramWindow) {
          telegramWindow.location.href = started.deep_link
        } else {
          setError('مرورگر پنجرهٔ تلگرام را مسدود کرد؛ از دکمهٔ «باز کردن دوبارهٔ تلگرام» استفاده کن.')
        }
      } else {
        telegramWindow?.close()
      }
      if (pollRef.current) window.clearInterval(pollRef.current)
      pollRef.current = window.setInterval(async () => {
        try {
          const status = await getTelegramLoginStatus(started.request_id)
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
      telegramWindow?.close()
      setLinkState('error')
      setError(apiErrorMessage(e, 'شروع اتصال ناموفق بود.'))
    }
  }

  async function guestContinue() {
    setError('')
    setBusy(true)
    try {
      await guestLogin(name.trim())
      onDone()
    } catch (e) {
      const apiError = e as ApiError
      setError(apiErrorMessage(apiError, 'ورود مهمان ناموفق بود.'))
    } finally {
      setBusy(false)
    }
  }

  async function googleContinue() {
    setError('')
    // Inside the Android app Google refuses its OAuth page in a WebView, so the
    // app performs the sign-in natively and reloads us with a session cookie.
    if (startNativeGoogleSignIn()) {
      setBusy(true)
      return
    }
    try {
      const url = await getGoogleAuthUrl()
      if (!url) {
        setError('ورود با گوگل فعال نیست.')
        return
      }
      window.location.href = url
    } catch {
      setError('ورود با گوگل فعال نیست.')
    }
  }

  async function sendPhoneCode(event: FormEvent) {
    event.preventDefault()
    if (!phone.trim() || phoneBusy || cooldown > 0) return
    setPhoneBusy(true)
    setError('')
    try {
      const sent = await requestPhoneCode(phone.trim())
      setPhoneStep('code')
      setCode('')
      setCooldown(sent.cooldown)
      setDebugCode(sent.debug_code ?? '')
    } catch (e) {
      setError(apiErrorMessage(e, 'ارسال کد پیامکی ناموفق بود.'))
    } finally {
      setPhoneBusy(false)
    }
  }

  async function confirmPhoneCode(event: FormEvent) {
    event.preventDefault()
    if (!code.trim() || phoneBusy) return
    setPhoneBusy(true)
    setError('')
    try {
      await verifyPhoneCode({ phone: phone.trim(), code: code.trim(), display_name: name.trim() })
      onDone()
    } catch (e) {
      setError(apiErrorMessage(e, 'کد واردشده درست نیست یا منقضی شده است.'))
    } finally {
      setPhoneBusy(false)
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
        const result = await loginEmail({ email: email.trim(), password })
        if ('requires_2fa' in result && result.requires_2fa) {
          // Password accepted, session withheld: ask for the second factor.
          setChallenge(result.challenge)
          setTwoFactorCode('')
          return
        }
      }
      onDone()
    } catch (e) {
      const apiError = e as ApiError
      setError(apiErrorMessage(apiError, 'ورود ناموفق بود.'))
    } finally {
      setBusy(false)
    }
  }

  /** Second step: exchange the challenge + TOTP (or a backup code) for the session. */
  async function submitTwoFactor(event: FormEvent) {
    event.preventDefault()
    if (!challenge || !twoFactorCode.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await verifyTwoFactorLogin({ token: challenge, code: twoFactorCode.trim() })
      onDone()
    } catch (e) {
      setError(apiErrorMessage(e as ApiError, 'کد دو مرحله‌ای پذیرفته نشد.'))
    } finally {
      setBusy(false)
    }
  }

  return <main className="signin" dir="rtl">
    <header className="signin-top">
      <a className="signin-brand" href="#welcome" aria-label="زنترا ZENTRA">
        <BrandMark size={30} /><span>ZENTRA</span>
      </a>
      <button className="btn ghost signin-theme" type="button" onClick={toggleLoginTheme}>
        {loginTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        <span className="sr-only">{loginTheme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}</span>
      </button>
    </header>

    <section className="signin-shell" aria-labelledby="signin-title">
      {/* «چشم شکار» theme's watermark: an original bloodshot eye, decorative
          and CSS-gated to that theme (ui.css) so every other login is untouched. */}
      <div className="signin-eye" aria-hidden="true">
        <svg viewBox="0 0 240 140" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
          <path d="M14 70C56 20 184 20 226 70 184 120 56 120 14 70Z" />
          <path d="M28 52C72 22 168 22 212 52" strokeWidth="2" opacity=".55" />
          <circle cx="120" cy="70" r="34" />
          <circle cx="120" cy="70" r="14" fill="currentColor" stroke="none" />
          <g className="eye-veins" strokeWidth="2">
            <path d="M22 66C40 60 54 62 68 65" />
            <path d="M26 79C44 85 58 83 70 78" />
            <path d="M218 66C200 60 186 62 172 65" />
            <path d="M214 79C196 85 182 83 170 78" />
            <path d="M78 60C88 58 96 60 102 63" />
            <path d="M162 80C152 82 144 80 138 77" />
          </g>
        </svg>
      </div>
      <div className="signin-card">
        <span className="section-label">{mode === 'login' ? 'ورود به حساب' : 'ساخت حساب جدید'}</span>
        <h1 id="signin-title">{mode === 'login' ? 'خوش برگشتی.' : 'حساب بساز.'}</h1>
        <p className="signin-sub">{mode === 'login' ? 'مسیرت از همین‌جا ادامه دارد.' : 'یک دقیقه وقت، یک شروع تازه.'}</p>
          {!challenge && <>
          <button type="button" className="btn telegram-btn" onClick={() => void beginTelegramConnect()}
            disabled={linkState === 'waiting'}>
            ادامه با تلگرام <ExternalLink size={14} />
          </button>

          {/* Only auth methods the backend actually supports are listed (Section 9.15). */}
          {authModes?.google && <button type="button" className="btn google-btn" onClick={() => void googleContinue()}>
            <GoogleG /> ادامه با گوگل
          </button>}

          {linkState === 'waiting' && link && (
            <div className="tg-link-panel" role="status">
              <b>اتصال تلگرام در انتظار تأیید…</b>
              <ol>
                <li>تلگرام باز شد؟ روی <b>Start</b> بزن تا کد مصرف شود.</li>
                {!link.deep_link && <li>این کد را در ربات بفرست:</li>}
              </ol>
              {!link.deep_link && <code className="tg-code">{link.code}</code>}
              <a className="btn small" href={link.deep_link ?? '#'} target="_blank" rel="noreferrer">
                باز کردن دوبارهٔ تلگرام <ExternalLink size={14} />
              </a>
              <small>کد 10 دقیقه اعتبار دارد و فقط یک‌بار قابل استفاده است.</small>
            </div>
          )}
          {linkState === 'linked' && (
            <div className="tg-link-panel ok" role="status">
              <Check size={16} /> تلگرام با موفقیت وصل شد! در حال ورود…
            </div>
          )}
          {(linkState === 'expired' || linkState === 'conflict' || linkState === 'error') && (
            <div className="tg-link-panel err">
              {linkState === 'expired' && <>کد منقضی شد — دوباره تلاش کن.</>}
              {linkState === 'conflict' && <>این تلگرام به حساب دیگری متصل است.</>}
              {linkState === 'error' && <>اتصال برقرار نشد.</>}
              <button type="button" className="btn small" onClick={() => void beginTelegramConnect()}>
                تلاش دوباره
              </button>
            </div>
          )}

          {/* Phone + SMS: only when the deployment really has a provider (Section 9.15). */}
          {authModes?.phone && <>
            <div className="auth-divider"><span>یا با شماره تلفن</span></div>
            {phoneStep === 'number'
            ? <form className="auth-form" onSubmit={sendPhoneCode} aria-busy={phoneBusy}>
                <Input
                  label="شماره تلفن"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09123456789"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={20}
                  dir="ltr"
                />
                <button type="submit" className="btn primary auth-submit" disabled={phoneBusy || cooldown > 0}>
                  {cooldown > 0
                    ? `ارسال دوباره (${toFaDigits(cooldown)})`
                    : <>{phoneBusy ? '…' : 'ارسال کد پیامکی'} <Smartphone size={16} /></>}
                </button>
              </form>
            : <form className="auth-form" onSubmit={confirmPhoneCode} aria-busy={phoneBusy}>
                <p className="auth-footnote">کد پیامکی برای <b dir="ltr">{phone}</b> فرستاده شد.</p>
                <Input
                  label="کد پیامک"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="12345"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={5}
                  dir="ltr"
                  autoFocus
                />
                {mode === 'register' && (
                  <Input
                    label="نام نمایشی"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    placeholder="مثلاً آرشام"
                    autoComplete="off"
                  />
                )}
                {debugCode && <p className="auth-footnote">کد آزمایشی: <b dir="ltr">{debugCode}</b></p>}
                <button type="submit" className="btn primary auth-submit" disabled={phoneBusy}>
                  {phoneBusy ? '…' : 'تأیید و ورود'} <Check size={16} />
                </button>
                <button type="button" className="btn ghost auth-switch-btn"
                  onClick={() => { setPhoneStep('number'); setError('') }}>
                  ویرایش شماره
                </button>
              </form>
            }
          </>}

          <div className="auth-divider"><span>یا با ایمیل</span></div>
          </>}

          {error && <p className="auth-error" role="alert">{error}</p>}

          <form className="auth-form" onSubmit={challenge ? submitTwoFactor : submit} aria-busy={busy}>
            {challenge ? (
              <>
                <Input
                  label="کد دو مرحله‌ای"
                  required
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value)}
                  placeholder="123456"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={32}
                  dir="ltr"
                  autoFocus
                />
                <p className="auth-footnote">
                  رمز عبور درست بود؛ حالا کد برنامهٔ احرازگر را وارد کن — کدهای پشتیبان هم پذیرفته می‌شوند.
                </p>
                <button type="submit" className="btn primary auth-submit" disabled={busy}>
                  {busy ? '…' : 'تأیید و ورود'} <ArrowLeftRight size={16} />
                </button>
                <button type="button" className="btn ghost auth-switch-btn"
                  onClick={() => { setChallenge(null); setTwoFactorCode(''); setError('') }}>
                  بازگشت به ورود با رمز عبور
                </button>
              </>
            ) : (
              <>
            {mode === 'register' && (
              <Input
                label="نام نمایشی"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                placeholder="مثلاً آرشام"
                autoComplete="off"
                name="hf_display_off"
                autoFocus
              />
            )}
            <Input
              type="email"
              label="ایمیل"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={254}
              dir="ltr"
              autoFocus={mode === 'login'}
            />
            <Input
              type="password"
              label="رمز عبور"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'حداقل 8 کاراکتر' : '••••••••'}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              dir="ltr"
              minLength={mode === 'register' ? 8 : undefined}
            />

            <button type="submit" className="btn primary auth-submit" disabled={busy}>
              {busy ? '…' : mode === 'login' ? 'ورود' : 'ساخت حساب'} <ArrowLeftRight size={16} />
            </button>
              </>
            )}
          </form>

          {!challenge && <p className="auth-switch">
            {mode === 'login' ? 'حساب نداری؟' : 'قبلاً ثبت‌نام کرده‌ای؟'}
            <button type="button" className="btn ghost auth-switch-btn"
              onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
              {mode === 'login' ? 'ساخت حساب' : 'ورود'}
            </button>
          </p>}

          {!challenge && <button type="button" className="btn ghost guest-btn" onClick={() => void guestContinue()} disabled={busy}>
            ادامه بدون ورود (مهمان)
          </button>}

          {/* Reassurance footer (Clerk-style) — plain text, no fabricated links. */}
          <p className="auth-footnote">
            <Lock size={14} /> نشست امن؛ هر وقت خواستی از حساب خارج می‌شوی — با ایمیل، گوگل یا تلگرام.
          </p>

          {/* Bot reach + the announcement channel (real links only). */}
          {authModes?.telegram_bot && (
            <p className="auth-footnote">
              بخشی از امکانات زنترا از طریق ربات تلگرام هم در دسترس است.
            </p>
          )}
          <p className="auth-footnote">
            اطلاعیه‌ها و خبرها در{' '}
            <a href="https://t.me/zentra_project" target="_blank" rel="noreferrer">کانال تلگرام زنترا</a>
          </p>
      </div>
      <p className="signin-note">زنترا · دفتر روزانهٔ شخصی</p>
    </section>
  </main>
}

function GoogleG() {
  return <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.9 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.4 0 10.3-2.1 14-5.4l-6.5-5.5C29.6 34.6 26.9 36 24 36c-5.3 0-9.7-3.1-11.3-7.5l-6.5 5C9.6 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.6l6.5 5.5C41.9 35.6 44 30.3 44 24c0-1.3-.1-2.3-.4-3.5z" />
  </svg>
}