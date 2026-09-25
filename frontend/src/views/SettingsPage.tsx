import { useEffect, useState } from 'react'
import { Check, Info, Link2, Mail, Monitor, Moon, Sun, User } from 'lucide-react'
import {
  attachEmail, getLinkStatus,
  type LinkStatus,
} from '../api'
import { THEMES, applyReduceMotion, getReduceMotion, type AppearanceMode, type ThemeId } from '../lib/theme'
import { isUiSoundEnabled, playUiSoundPreview, setUiSoundEnabled } from '../lib/uiSound'
import './Profile.css'

type SettingsPageProps = {
  collapsed: boolean
  onCollapseChange: (value: boolean) => void
  section?: 'appearance' | 'security' | 'preferences'
  theme?: ThemeId
  appearanceMode?: AppearanceMode
  onThemeChange?: (id: ThemeId) => void
  onAppearanceModeChange?: (mode: AppearanceMode) => void
}

export default function SettingsPage({ collapsed, onCollapseChange, section, theme = 'midnight', appearanceMode = 'dark', onThemeChange = () => undefined, onAppearanceModeChange = () => undefined }: SettingsPageProps) {
  const [me, setMe] = useState<{ display_name: string; username?: string; user_id: string } | null>(null)
  const [reducedMotion, setReducedMotion] = useState(() => getReduceMotion())
  const [uiSound, setUiSound] = useState(() => isUiSoundEnabled())
  const [linkStatus, setLinkStatus] = useState<LinkStatus | null>(null)
  const [emailInput, setEmailInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [linkToast, setLinkToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    import('../api').then(({ getMe }) => getMe().then(setMe).catch(() => undefined))
    getLinkStatus().then(setLinkStatus).catch(() => setLinkStatus(null))
  }, [])

  function toggleMotion(checked: boolean) {
    applyReduceMotion(checked)
    setReducedMotion(checked)
  }

  function toggleSound(checked: boolean) {
    setUiSoundEnabled(checked)
    setUiSound(checked)
  }

  function flash(kind: 'ok' | 'err', text: string) {
    setLinkToast({ kind, text })
    window.setTimeout(() => setLinkToast(null), 4000)
  }

  async function addEmail() {
    if (!emailInput.trim() || passwordInput.length < 8) {
      flash('err', 'ایمیل و رمز عبور (حداقل ۸ کاراکتر) لازم است.')
      return
    }
    try {
      await attachEmail({ email: emailInput.trim(), password: passwordInput })
      flash('ok', 'ایمیل به حسابت وصل شد. از این به بعد با ایمیل هم می‌تونی وارد شی.')
      setEmailInput(''); setPasswordInput('')
      getLinkStatus().then(setLinkStatus).catch(() => undefined)
    } catch (e) {
      flash('err', e instanceof Error ? e.message.replace(/^API error \d+:\s*/, '') : 'اتصال ناموفق بود.')
    }
  }

  const show = (s: 'appearance' | 'security' | 'preferences') => !section || section === s

  return <div className="page-view">
    {!section && <header className="page-header">
      <div><span className="section-label">SYSTEM</span><h1>تنظیمات</h1></div>
    </header>}

    {/* ---------- Appearance / Theme Gallery ---------- */}
    {show('appearance') && <section className="settings-card wide">
       <b>تم و ظاهر</b>
       <p className="settings-p">حالت روشن، تاریک یا هماهنگ با دستگاه را انتخاب کن؛ انتخاب تو ذخیره می‌شود.</p>
       <div className="appearance-mode" role="radiogroup" aria-label="حالت ظاهر">
         <button type="button" role="radio" aria-checked={appearanceMode === 'light'} className={appearanceMode === 'light' ? 'active' : ''} onClick={() => onAppearanceModeChange('light')}><Sun size={15} /> روشن</button>
         <button type="button" role="radio" aria-checked={appearanceMode === 'dark'} className={appearanceMode === 'dark' ? 'active' : ''} onClick={() => onAppearanceModeChange('dark')}><Moon size={15} /> تاریک</button>
         <button type="button" role="radio" aria-checked={appearanceMode === 'system'} className={appearanceMode === 'system' ? 'active' : ''} onClick={() => onAppearanceModeChange('system')}><Monitor size={15} /> سیستم</button>
       </div>
       <div className="theme-gallery" role="radiogroup" aria-label="انتخاب تم">
        {THEMES.map((meta) => (
          <button key={meta.id} role="radio" aria-checked={theme === meta.id} data-theme-preview={meta.id}
             className={`theme-card ${theme === meta.id ? 'active' : ''}`}
             onClick={() => onThemeChange(meta.id)}>
            <span className="theme-preview" style={{ background: meta.swatch.bg }}>
            <span className="theme-preview-top">
              <span className="theme-preview-dot" style={{ background: meta.swatch.accent }} />
              <span className="theme-preview-lines">
                <i style={{ background: meta.swatch.ink }} />
                <i style={{ background: meta.swatch.ink }} />
              </span>
            </span>
            <i className="tp-sidebar" style={{ background: meta.swatch.surface }} />
            <i className="tp-chart">
                {[0.35, 0.6, 0.85, 0.5].map((alpha, index) => (
                  <em key={index} style={{
                    background: meta.swatch.accent,
                    opacity: alpha,
                    height: `${30 + index * 18}%`,
                  }} />
                ))}
              </i>
              <i className="tp-btn" style={{ background: meta.swatch.accent }} />
              <i className="tp-card" style={{ background: meta.swatch.surface }} />
            </span>
            <div className="theme-card-info">
              <div className="theme-card-title">
                <b>{meta.label}</b>
                <small>{meta.kind === 'dark' ? 'DARK' : 'LIGHT'}</small>
              </div>
              <span className="theme-card-hint">{meta.hint}</span>
              <small className="theme-card-concept">{meta.category === 'premium' ? `PREMIUM · ${meta.concept}` : meta.concept}</small>
              <div className="theme-swatches">
                <span style={{ background: meta.swatch.bg }} title="Background" />
                <span style={{ background: meta.swatch.surface }} title="Surface" />
                <span style={{ background: meta.swatch.accent }} title="Accent" />
                <span style={{ background: meta.swatch.ink }} title="Text" />
              </div>
            </div>
            {theme === meta.id && <Check size={14} className="theme-check" />}
          </button>
        ))}
      </div>
      <label className="toggle-row motion-row">
        <span>کاهش انیمیشن‌ها (Reduce Motion)</span>
        <input type="checkbox" checked={reducedMotion}
          onChange={(e) => toggleMotion(e.target.checked)} />
      </label>
      <label className="toggle-row motion-row">
        <span>صدای رابط کاربری</span>
        <input type="checkbox" checked={uiSound}
          onChange={(e) => toggleSound(e.target.checked)} />
      </label>
      <div className="sound-control-row">
        <p className="settings-p">هر تم یک هویت صوتی کوتاه دارد؛ با تغییر تم، صدا هم عوض می‌شود.</p>
        <button className="btn ghost" type="button" data-no-sound onClick={playUiSoundPreview}>تست صدا</button>
      </div>
    </section>}

    {/* ---------- Account ---------- */}
    {!section && <section className="settings-card">
      <b><User size={14} /> حساب</b>
      {me ? (
        <ul className="settings-list">
          <li><span>نام نمایشی</span><b>{me.display_name || '—'}</b></li>
          <li><span>نام کاربری تلگرام</span><b dir="ltr">{me.username ? `@${me.username}` : '—'}</b></li>
          <li><span>شناسه داخلی</span><b dir="ltr">{me.user_id}</b></li>
        </ul>
      ) : <small>در حال بارگذاری…</small>}
    </section>}

    {/* ---------- Connections: Telegram link / email ---------- */}
    {show('security') && <section className="settings-card wide">
      <b><Link2 size={14} /> اتصال حساب‌ها</b>
      {linkStatus && <>
        <div className={`link-account-row ${linkStatus.telegram.connected ? 'connected' : ''}`}>
          <span>Telegram</span>
          {linkStatus.telegram.connected
            ? <b>{linkStatus.telegram.username ? `@${linkStatus.telegram.username}` : 'متصل'}</b>
            : <small>از داخل Mini App تلگرام وارد شو تا متصل شود</small>}
        </div>
        <div className={`link-account-row ${linkStatus.email.connected ? 'connected' : ''}`}>
          <span><Mail size={14} /> Email</span>
          {linkStatus.email.connected
            ? <b dir="ltr">{linkStatus.email.email}</b>
            : <small>وصل نیست — با فرم زیر اضافه کن</small>}
        </div>
      </>}

      {!linkStatus?.email.connected && <>
        <div className="conn-form link-email-form">
          <input type="email" placeholder="you@example.com" value={emailInput} dir="ltr"
            onChange={(e) => setEmailInput(e.target.value)} maxLength={254} />
          <input type="password" placeholder="رمز عبور (۸+)" value={passwordInput} dir="ltr"
            onChange={(e) => setPasswordInput(e.target.value)} maxLength={128} />
          <button className="btn secondary" onClick={() => void addEmail()}>
            <Link2 size={13} /> اتصال ایمیل
          </button>
        </div>
        <small className="settings-hint">با این کار می‌توانی بدون تلگرام، با ایمیل وارد زنترا شوی؛ داده‌ها همان حساب می‌مانند.</small>
      </>}

      {linkToast && <div className={`inline-toast ${linkToast.kind}`}>{linkToast.text}</div>}
    </section>}

    {show('preferences') && <section className="settings-card">
      <b><Monitor size={14} /> رابط کاربری</b>
      <label className="toggle-row">
        <span>Sidebar جمع‌شده (دسکتاپ)</span>
        <input type="checkbox" checked={collapsed} onChange={(e) => onCollapseChange(e.target.checked)} />
      </label>
      <small className="settings-hint">Ctrl+K برای Command Center · Ctrl+B برای Sidebar</small>
    </section>}

    {show('security') && <section className="settings-card">
      <b>امنیت و اتصال‌ها</b>
      <p className="settings-p">
        احراز هویت تلگرام با امضای HMAC انجام می‌شود؛ رمزها با PBKDF2-SHA256 هش می‌شوند.
        سرویس‌های خارجی (GitHub و…) از صفحه Connections با API رسمی متصل می‌شوند.
      </p>
    </section>}

    {!section && <section className="settings-card">
      <b><Info size={14} /> درباره</b>
      <p className="settings-p">Zentra — Personal Growth OS<br />عادت‌ها، فوکوس، اهداف و رقابت در یک سیستم.</p>
    </section>}
  </div>
}
