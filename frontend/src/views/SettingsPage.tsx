import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Bell, Check, Copy, Download, Eye, Footprints, Info, Link2, Mail, Monitor, Moon, RefreshCw, ShieldCheck, Sparkles, Sun, Trash2, Upload, User } from 'lucide-react'
import {
  apiErrorMessage,
  attachEmail, deleteAccount, disableTwoFactor, enableTwoFactor, exportAccountData,
  getGoogleHealthStatus, getLinkStatus, getTwoFactorStatus,
  disconnectGoogleHealth,
  importAccountData,
  importHabitCsv,
  setupTwoFactor,
  startGoogleHealthConnect, syncGoogleHealth,
  updateMe,
  type GoogleHealthStatus, type LinkStatus, type TwoFactorStatus,
} from '../api'
import { THEMES, applyReduceMotion, getReduceMotion, type AppearanceMode, type ThemeId } from '../lib/theme'
import { getLang, switchLang } from '../i18n/runtime'
import { promptInstall, subscribeInstallPrompt } from '../lib/pwa'
import { PERSIAN_LATN } from '../lib/format'
import { browserNotificationPermission, requestBrowserNotificationPermission, type BrowserPermission } from '../lib/notify'
import { isUiSoundEnabled, playUiSoundPreview, setUiSoundEnabled } from '../lib/uiSound'
import type { View } from '../lib/nav'
import { Switch } from '../components/ui/Switch'
import { StatValue } from '../components/ui/StatValue'
import { Skeleton } from '../components/ui/Skeleton'
import { Button } from '../components/ui/Button'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import { ThemeArtwork } from '../components/ThemeArtwork'
import './Profile.css'

type SettingsSection = 'account' | 'security' | 'notifications' | 'data' | 'appearance'

// Dates inside the Google Health summary — Persian calendar, Latin digits,
// the format.ts rule for every Intl call in the app.
const healthDateFmt = new Intl.DateTimeFormat(PERSIAN_LATN, { year: 'numeric', month: 'long', day: 'numeric' })
const healthStampFmt = new Intl.DateTimeFormat(PERSIAN_LATN, { dateStyle: 'medium', timeStyle: 'short' })
const healthDay = (iso: string) => healthDateFmt.format(new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso))

/**
 * Real states of the browser permission, and copy that never promises more than
 * the app can do: reminders are raised only while a Zentra tab is open — there
 * is no push service behind this, and a denied prompt cannot be re-asked from
 * script (the browser owns that decision).
 */
const permissionLabel: Record<BrowserPermission, string> = {
  unsupported: 'پشتیبانی نمی‌شود',
  default: 'در انتظار مجوز',
  granted: 'فعال',
  denied: 'رد شده',
}

const permissionHint: Record<BrowserPermission, string> = {
  unsupported:
    'این مرورگر اعلان سیستمی ندارد؛ فقط اعلان‌های درون‌برنامه‌ای نمایش داده می‌شود.',
  default:
    'با فعال‌سازی، یادآور عادت‌ها به شکل اعلان سیستمی بالای صفحه نشان داده می‌شود — فقط تا وقتی زنترا در این دستگاه باز است. اعلان در پس‌زمینه یا وقتی برنامه بسته است نداریم.',
  granted:
    'یادآور عادت‌ها به شکل اعلان سیستمی نمایش داده می‌شود تا وقتی زنترا باز است؛ ارسال در پس‌زمینه نداریم. اعلان‌های درون‌برنامه‌ای همیشه فعال‌اند.',
  denied:
    'مرورگر مجوز را رد کرده و دیگر از این سایت درخواستی نمی‌پذیرد. برای فعال‌سازی، مجوز اعلان این سایت را از تنظیم اعلان‌های مرورگرت روشن کن؛ اعلان‌های درون‌برنامه‌ای همچنان کار می‌کنند.',
}

/**
 * In-page jump targets for the combined Settings page. Buttons, not anchors:
 * the shell keeps its own routing state in location.hash (#login/#overlay),
 * so this nav must never write to the address bar.
 */
const SETTINGS_JUMP = [
  { id: 'settings-account', label: 'حساب' },
  { id: 'settings-appearance', label: 'ظاهر' },
  { id: 'settings-notifications', label: 'اعلان‌ها' },
  { id: 'settings-data', label: 'داده‌ها' },
  { id: 'settings-connections', label: 'اتصال‌ها' },
  { id: 'settings-2fa', label: 'ورود دو مرحله‌ای' },
  { id: 'settings-about', label: 'درباره' },
] as const

type SettingsPageProps = {
  collapsed: boolean
  onCollapseChange: (value: boolean) => void
  section?: SettingsSection
  theme?: ThemeId
  /** Theme currently tried on (painted live, not saved) — preview-before-apply. */
  previewThemeId?: ThemeId | null
  onThemePreview?: (id: ThemeId) => void
  onThemePreviewApply?: () => void
  onThemePreviewCancel?: () => void
  appearanceMode?: AppearanceMode
  onThemeChange?: (id: ThemeId) => void
  onAppearanceModeChange?: (mode: AppearanceMode) => void
  onNavigate?: (view: View) => void
}

export default function SettingsPage({ collapsed, onCollapseChange, section, theme = 'midnight', previewThemeId = null, onThemePreview, onThemePreviewApply = () => undefined, onThemePreviewCancel = () => undefined, appearanceMode = 'dark', onThemeChange = () => undefined, onAppearanceModeChange = () => undefined, onNavigate }: SettingsPageProps) {
  const [me, setMe] = useState<{ display_name: string; username?: string; user_id: string; photo_url?: string | null; avatar_icon?: string | null } | null>(null)
  const [nameEditing, setNameEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() => getReduceMotion())
  const [uiSound, setUiSound] = useState(() => isUiSoundEnabled())
  // Desktop shell only: start-with-Windows (Electron login item). Stays null
  // until the bridge answers — and never renders outside the app.
  const [autostart, setAutostart] = useState<boolean | null>(null)
  const [linkStatus, setLinkStatus] = useState<LinkStatus | null>(null)
  // Google Health (steps + weight): null until /api/google-health/status
  // answers — the row renders only when the deployment has it configured.
  const [health, setHealth] = useState<GoogleHealthStatus | null>(null)
  const [healthBusy, setHealthBusy] = useState(false)
  // Disconnect forgets tokens *and* the synced window, so it gets the same
  // two-step confirmation as the other destructive actions on this page.
  const [healthDisconnecting, setHealthDisconnecting] = useState(false)
  // Two-factor: null until /api/auth/2fa answers (never renders for guests).
  const [twoFactor, setTwoFactor] = useState<TwoFactorStatus | null>(null)
  const [tfSecret, setTfSecret] = useState('')
  const [tfCode, setTfCode] = useState('')
  const [tfBackupCodes, setTfBackupCodes] = useState<string[] | null>(null)
  const [tfBusy, setTfBusy] = useState(false)
  const [emailInput, setEmailInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  // The parsed export file waiting behind the confirm step — restore replaces
  // current habits/history, so it gets the same explicit confirmation as delete.
  const [importPending, setImportPending] = useState<Record<string, unknown> | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)
  // The staged CSV behind its own confirm step: import only appends completions,
  // but it still writes history, so it gets the same two-step flow as restore.
  const [csvPending, setCsvPending] = useState<string | null>(null)
  const csvInputRef = useRef<HTMLInputElement>(null)
  const [permission, setPermission] = useState<BrowserPermission>(() => browserNotificationPermission())
  // Language choice — persisted by i18n/runtime; switching reloads, so a fresh
  // read is enough (no state to keep in sync).
  const lang = getLang()
  // Install offer (D9): true only while Chromium holds a deferred prompt —
  // iOS Safari never fires one, so it gets the apple-* meta tags instead of
  // a button that could never work.
  const [canInstall, setCanInstall] = useState(false)
  useEffect(() => subscribeInstallPrompt(setCanInstall), [])
  const { message: linkToast, tone: linkToastTone, showToast, dismiss: dismissLinkToast } = useToast()

  useEffect(() => {
    import('../api').then(({ getMe }) => getMe().then(setMe).catch(() => undefined))
    getLinkStatus().then(setLinkStatus).catch(() => setLinkStatus(null))
    getTwoFactorStatus().then(setTwoFactor).catch(() => setTwoFactor(null))
    // Unconfigured deployments answer configured:false — the row then never
    // renders, exactly like the login screen's mode-gated buttons.
    getGoogleHealthStatus().then(setHealth).catch(() => setHealth(null))
  }, [])

  // The OAuth callback lands on /settings?health=ok|denied|failed; each value
  // becomes one honest toast and the flag is scrubbed from the address bar so
  // a reload never replays it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const flag = params.get('health')
    if (!flag) return
    params.delete('health')
    const query = params.toString()
    window.history.replaceState(
      null, '',
      window.location.pathname + (query ? `?${query}` : '') + window.location.hash,
    )
    if (flag === 'ok') showToast('Google Health متصل شد.', 4000, 'ok')
    else if (flag === 'denied') showToast('اتصال Google Health لغو شد.', 4000, 'info')
    else showToast('اتصال Google Health انجام نشد.', 4000, 'error')
  }, [showToast])

  // Real OAuth hop: the backend answers with Google's consent URL and the
  // browser leaves for it — nothing here can fake a connection.
  async function connectHealth() {
    try {
      const { url } = await startGoogleHealthConnect()
      window.location.href = url
    } catch (error) {
      showToast(apiErrorMessage(error, 'اتصال Google Health انجام نشد.'), 4000, 'error')
    }
  }

  async function syncHealth() {
    setHealthBusy(true)
    try {
      const next = await syncGoogleHealth()
      setHealth(next)
      showToast('همگام‌سازی انجام شد.', 4000, 'ok')
    } catch (error) {
      // The server's honest message (unreachable / expired / not connected);
      // the previous window stays on screen — no zeros standing in for a failure.
      showToast(apiErrorMessage(error, 'همگام‌سازی انجام نشد.'), 5000, 'error')
    } finally {
      setHealthBusy(false)
    }
  }

  async function removeHealth() {
    setHealthBusy(true)
    try {
      await disconnectGoogleHealth()
      setHealth((prev) => (prev ? { ...prev, connected: false, synced_at: null, steps: [], weight: [] } : prev))
      setHealthDisconnecting(false)
      showToast('اتصال Google Health قطع شد.', 4000, 'ok')
    } catch (error) {
      showToast(apiErrorMessage(error, 'اتصال Google Health قطع نشد.'), 4000, 'error')
    } finally {
      setHealthBusy(false)
    }
  }

  useEffect(() => {
    const bridge = window.zentraDesktop
    if (!bridge?.getAutostart) return
    let alive = true
    void bridge.getAutostart()
      .then((enabled) => { if (alive) setAutostart(enabled) })
      .catch(() => undefined)
    return () => { alive = false }
  }, [])

  function toggleMotion(checked: boolean) {
    applyReduceMotion(checked)
    setReducedMotion(checked)
  }

  function toggleSound(checked: boolean) {
    setUiSoundEnabled(checked)
    setUiSound(checked)
  }

  function toggleAutostart(checked: boolean) {
    setAutostart(checked)
    window.zentraDesktop?.setAutostart?.(checked)
  }

  /**
   * Request the browser permission for system notifications. The returned state
   * is the truth (a browser may resolve without prompting), and the reminder
   * scheduler is told to re-check immediately so the feature the user just
   * enabled works without waiting for the next poll.
   */
  async function askPermission() {
    const next = await requestBrowserNotificationPermission()
    setPermission(next)
    window.dispatchEvent(new Event('zentra:permission'))
    if (next === 'granted') flash('ok', 'اعلان سیستمی فعال شد؛ یادآورها همین‌جا نمایش داده می‌شوند.')
    else if (next === 'denied') flash('err', 'مرورگر مجوز را رد کرد. مسیر فعال‌سازی در تنظیمات خود مرورگر است.')
    else if (next === 'unsupported') flash('err', 'این مرورگر اعلان سیستمی ندارد.')
    // 'default' means the browser stayed silent: no toast, no claim either way.
  }

  function flash(kind: 'ok' | 'err', text: string) {
    showToast(text, 4000, kind === 'err' ? 'error' : 'ok')
  }

  async function addEmail() {
    if (!emailInput.trim() || passwordInput.length < 8) {
      flash('err', 'ایمیل و رمز عبور (حداقل 8 کاراکتر) لازم است.')
      return
    }
    try {
      await attachEmail({ email: emailInput.trim(), password: passwordInput })
      flash('ok', 'ایمیل به حسابت وصل شد. از این به بعد با ایمیل هم می‌تونی وارد شی.')
      setEmailInput(''); setPasswordInput('')
      getLinkStatus().then(setLinkStatus).catch(() => undefined)
    } catch (e) {
      flash('err', apiErrorMessage(e, 'اتصال ناموفق بود.'))
    }
  }

  /** Kick off setup: the server mints a fresh secret and we show it for scanning. */
  async function startTwoFactor() {
    if (tfBusy) return
    setTfBusy(true)
    try {
      const setup = await setupTwoFactor()
      setTfSecret(setup.secret)
      setTfCode('')
      setTfBackupCodes(null)
    } catch (e) {
      flash('err', apiErrorMessage(e, 'راه‌اندازی دو مرحله‌ای انجام نشد.'))
    } finally {
      setTfBusy(false)
    }
  }

  /** Confirm the pending secret with a real code; the response holds the backup codes. */
  async function confirmTwoFactor() {
    if (!tfSecret || !tfCode.trim() || tfBusy) return
    setTfBusy(true)
    try {
      const result = await enableTwoFactor(tfCode.trim())
      setTwoFactor({ enabled: true, pending: false, email_ready: true })
      setTfSecret('')
      setTfCode('')
      setTfBackupCodes(result.backup_codes)
      flash('ok', 'دو مرحله‌ای فعال شد؛ کدهای پشتیبان را نگه دار.')
    } catch (e) {
      flash('err', apiErrorMessage(e, 'کد پذیرفته نشد؛ کد تازه را از برنامهٔ احرازگر بخوان.'))
    } finally {
      setTfBusy(false)
    }
  }

  async function stopTwoFactor() {
    if (!tfCode.trim() || tfBusy) return
    setTfBusy(true)
    try {
      await disableTwoFactor(tfCode.trim())
      setTwoFactor({ enabled: false, pending: false, email_ready: true })
      setTfCode('')
      setTfBackupCodes(null)
      flash('ok', 'دو مرحله‌ای غیرفعال شد.')
    } catch (e) {
      flash('err', apiErrorMessage(e, 'کد پذیرفته نشد.'))
    } finally {
      setTfBusy(false)
    }
  }

  async function copyTotpSecret() {
    try {
      await navigator.clipboard.writeText(tfSecret)
      flash('ok', 'کلید کپی شد؛ در برنامهٔ احرازگر واردش کن.')
    } catch {
      flash('err', 'کپی انجام نشد؛ خودت کلید را وارد کن.')
    }
  }

  async function downloadData() {
    try {
      const data = await exportAccountData()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `zentra-data-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      flash('ok', 'خروجی داده‌های تو دانلود شد.')
    } catch (error) {
      flash('err', apiErrorMessage(error, 'خروجی داده‌ها ناموفق بود.'))
    }
  }

  /** Read the chosen file and stage it behind the confirm step. */
  async function pickImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // re-picking the same file must fire change again
    if (!file) return
    setCsvPending(null) // only one confirm block at a time
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('shape')
      setImportPending(parsed as Record<string, unknown>)
    } catch {
      flash('err', 'این فایل JSON معتبر نیست.')
    }
  }

  async function restoreData() {
    if (!importPending) return
    try {
      const result = await importAccountData(importPending)
      setImportPending(null)
      flash('ok', `بازیابی انجام شد: ${result.habits} عادت و ${result.days} روز تاریخچه.`)
      // App re-reads everything on this event; views refetch when remounted.
      window.dispatchEvent(new Event('zentra:restored'))
    } catch (error) {
      flash('err', apiErrorMessage(error, 'بازیابی از فایل ناموفق بود.'))
      setImportPending(null)
    }
  }

  /** Read the chosen CSV and stage its raw text behind the confirm step. */
  async function pickCsvFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // re-picking the same file must fire change again
    if (!file) return
    setImportPending(null) // only one confirm block at a time
    try {
      setCsvPending(await file.text())
    } catch {
      flash('err', 'خواندن فایل CSV ممکن نشد.')
    }
  }

  /** Send the staged CSV; the server merges add-only and answers with counts. */
  async function importCsvData() {
    if (!csvPending) return
    try {
      const result = await importHabitCsv(csvPending)
      setCsvPending(null)
      const ignored = result.skipped ? `؛ ${result.skipped} سطر نادیده گرفته شد` : ''
      flash('ok', `درون‌ریزی انجام شد: ${result.completed} تیک و ${result.habits} عادت جدید${ignored}.`)
      // App re-reads everything on this event; views refetch when remounted.
      window.dispatchEvent(new Event('zentra:restored'))
    } catch (error) {
      flash('err', apiErrorMessage(error, 'درون‌ریزی CSV ناموفق بود.'))
      setCsvPending(null)
    }
  }

  async function removeAccount() {
    try {
      await deleteAccount(deletePassword)
      window.location.assign('/#login')
    } catch (error) {
      flash('err', apiErrorMessage(error, 'حذف حساب ناموفق بود.'))
    }
  }

  async function saveName() {
    const draft = nameDraft.trim()
    if (!me) return
    if (!draft) {
      flash('err', 'نام نمایشی نمی‌تواند خالی باشد.')
      return
    }
    setSavingName(true)
    try {
      // Echo every identity field GET /api/me served: update_me is not a
      // partial update — an omitted photo_url/avatar_icon pops the stored
      // avatar (backend clears the field when the value arrives empty).
      await updateMe({ display_name: draft, photo_url: me.photo_url ?? '', avatar_icon: me.avatar_icon ?? '' })
      setMe({ ...me, display_name: draft })
      setNameEditing(false)
      flash('ok', 'نام نمایشی ذخیره شد.')
    } catch (error) {
      flash('err', apiErrorMessage(error, 'ذخیره نام ناموفق بود.'))
    } finally {
      setSavingName(false)
    }
  }

  const show = (s: 'account' | 'security' | 'notifications' | 'data' | 'appearance') => !section || section === s

  // Section 9.19, revised twice. First by user ask («کنترل واقعی در تنظیمات
  // نیست»): real controls had to exist in Settings. Then by user ask
  // («تنظیمات قسمت ظاهرش کامل همش تکراریه»): rendering the SAME card on both
  // routes duplicated the gallery and the toggles across pages. The split:
  // /appearance owns the picker (mode + gallery), Settings owns a read-only
  // status row plus the behaviour controls — every block renders on exactly
  // one route. Account/Security/Notifications/Data stay in Settings only.
  const appearanceOnly = section === 'appearance'
  const settingsOnly = section !== 'appearance'
  const activeTheme = THEMES.find((meta) => meta.id === theme) ?? THEMES[0]
  // A preview equal to the applied theme is not a pending choice.
  const pendingPreview = previewThemeId && previewThemeId !== theme ? previewThemeId : null
  const previewMeta = pendingPreview ? THEMES.find((meta) => meta.id === pendingPreview) ?? null : null
  const shownTheme = pendingPreview ?? theme
  const pickTheme = onThemePreview ?? onThemeChange
  const modeLabel = appearanceMode === 'light' ? 'روشن' : appearanceMode === 'dark' ? 'تاریک' : 'سیستم'

  return <div className="page-view settings-view">
    {!section && <header className="page-header">
      <div><span className="section-label">SYSTEM</span><h1>تنظیمات</h1><p className="page-sub">کنترل‌های واقعی حساب، ظاهر، اعلان‌ها و داده‌ها — همه در یک جا.</p></div>
    </header>}

    {/* Appearance gets the same page-level header every other view has — it
        used to live *inside* the card, so the themes page opened with a
        bordered form instead of a title. */}
    {appearanceOnly && <header className="page-header">
      <div><span className="section-label">APPEARANCE</span><h1>ظاهر و تم</h1><p className="page-sub">حالت روشن، تاریک یا هماهنگ با دستگاه را انتخاب کن؛ روی هر تم بزن تا اول پیش‌نمایش ببینی، بعد اعمال کنی.</p></div>
    </header>}

    {/* A long all-in-one page needs a way in: six chips that scroll to each
        card without touching location.hash (the shell's own routing state). */}
    {!section && <nav className="settings-jump" aria-label="پرش به بخش">
      {SETTINGS_JUMP.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => document.getElementById(item.id)?.scrollIntoView({
            behavior: getReduceMotion() ? 'auto' : 'smooth',
            block: 'start',
          })}
        >{item.label}</button>
      ))}
    </nav>}

    {/* ---------- Appearance — one block per route (user: «تنظیمات قسمت ظاهرش
         کامل همش تکراریه»). The main Settings page gets a status row of what
         is active plus the behaviour controls («کنترل واقعی در تنظیمات نیست»);
         /appearance owns the picker — mode + gallery. ---------- */}
    {show('appearance') && <section className="settings-card wide appearance-card" id="settings-appearance">
      {settingsOnly && <div className="appearance-status">
        <span className="theme-swatches" aria-hidden="true">
          <span style={{ background: activeTheme.swatch.bg }} />
          <span style={{ background: activeTheme.swatch.surface }} />
          <span style={{ background: activeTheme.swatch.accent }} />
          <span style={{ background: activeTheme.swatch.ink }} />
        </span>
        <span className="appearance-status-text">
          <b>{activeTheme.label}</b>
          <small>{modeLabel}</small>
        </span>
        <Button variant="secondary" onClick={() => onNavigate?.('appearance')}>رفتن به ظاهر و تم‌ها</Button>
      </div>}

      {appearanceOnly && <>
       <div className="appearance-mode" role="radiogroup" aria-label="حالت ظاهر">
         <button type="button" role="radio" aria-checked={appearanceMode === 'light'} className={appearanceMode === 'light' ? 'active' : ''} onClick={() => onAppearanceModeChange('light')}><Sun size={16} /> روشن</button>
         <button type="button" role="radio" aria-checked={appearanceMode === 'dark'} className={appearanceMode === 'dark' ? 'active' : ''} onClick={() => onAppearanceModeChange('dark')}><Moon size={16} /> تاریک</button>
         <button type="button" role="radio" aria-checked={appearanceMode === 'system'} className={appearanceMode === 'system' ? 'active' : ''} onClick={() => onAppearanceModeChange('system')}><Monitor size={16} /> سیستم</button>
       </div>
        {/* Preview-before-apply bar. Sticky under the shell topbar while the
            gallery is scrolled, so the commit and cancel actions stay in reach
            beside whichever card was clicked; the page around the gallery has
            already recoloured live (not saved). */}
        {previewMeta && <div className="theme-preview-bar">
          <span className="theme-preview-bar-copy" role="status" aria-live="polite">
            <Eye size={15} aria-hidden="true" />
            <span className="theme-preview-bar-text">
              <b>{previewMeta.label}</b>
              <span>پیش‌نمایش زنده — هنوز اعمال نشده</span>
            </span>
          </span>
          <span className="theme-preview-bar-actions">
            <Button variant="primary" onClick={onThemePreviewApply}>اعمال این تم</Button>
            <Button variant="secondary" onClick={onThemePreviewCancel}>انصراف</Button>
          </span>
        </div>}
        {/* Grouped into two families so eighteen palettes read as a choice, not a
            wall. The preview below is drawn from this theme's own four tokens, so
            the card shows exactly what the app will paint — no stock photograph
            standing in for a palette. The button also carries data-theme={id},
            so everything token-driven inside it (preview radius, title type)
            resolves to THAT theme, not the ambient one. */}
        {(['dark', 'light'] as const).map((kind) => {
          const group = THEMES.filter((meta) => meta.kind === kind)
          return <div className="theme-group" key={kind}>
        <div className="theme-group-head">
          <span className="section-label">{kind === 'dark' ? 'DARK' : 'LIGHT'}</span>
          <b>{kind === 'dark' ? 'تاریک' : 'روشن'}</b>
          <small>{group.length} تم</small>
        </div>
        <div className="theme-gallery" role="radiogroup" aria-label="انتخاب تم">
        {group.map((meta) => (
          <button key={meta.id} role="radio" aria-checked={shownTheme === meta.id} data-theme-preview={meta.id}
             data-theme={meta.id}
             className={`theme-card ${theme === meta.id ? 'active' : ''}${pendingPreview === meta.id ? ' is-preview' : ''}`}
             onClick={() => pickTheme(meta.id)}>
            <span className="theme-preview" style={{ background: meta.swatch.bg }}>
              <ThemeArtwork themeId={meta.id} />
              <span className="tp-stage">
                <span className="tp-rail" style={{ background: meta.swatch.surface }} />
                <span className="tp-panel" style={{ background: meta.swatch.surface }}>
                  <em className="tp-line" style={{ background: meta.swatch.ink, opacity: 0.55 }} />
                  <em className="tp-line tp-line--short" style={{ background: meta.swatch.ink, opacity: 0.28 }} />
                  <i className="tp-meter" style={{ background: meta.swatch.ink, opacity: 0.14 }}>
                    <u style={{ background: meta.swatch.accent }} />
                  </i>
                  <span className="tp-cta" style={{ background: meta.swatch.accent, color: meta.swatch.bg }} />
                </span>
              </span>
              <span className="tp-accent" style={{ background: meta.swatch.accent }} />
            </span>
            <div className="theme-card-info">
              <div className="theme-card-title">
                <b>{meta.label}</b>
                <small>{meta.kind === 'dark' ? 'تاریک' : 'روشن'}</small>
              </div>
              <span className="theme-card-hint">{meta.hint}</span>
              <div className="theme-swatches">
                <span style={{ background: meta.swatch.bg }} title="پس‌زمینه" />
                <span style={{ background: meta.swatch.surface }} title="سطح" />
                <span style={{ background: meta.swatch.accent }} title="رنگ تأکید" />
                <span style={{ background: meta.swatch.ink }} title="متن" />
              </div>
            </div>
            {theme === meta.id && <Check size={14} className="theme-check" />}
            {pendingPreview === meta.id && <Eye size={14} className="theme-preview-mark" aria-hidden="true" />}
          </button>
        ))}
        </div>
          </div>
        })}
      </>}

      {settingsOnly && <>
      <div className="toggle-row motion-row">
        <Switch label="کاهش حرکت و انیمیشن" checked={reducedMotion}
          onChange={toggleMotion} />
      </div>
      <div className="toggle-row motion-row">
        <Switch label="صدای رابط کاربری" checked={uiSound}
          onChange={toggleSound} />
      </div>
      <div className="sound-control-row">
        <p className="settings-p">هر تم یک هویت صوتی کوتاه دارد؛ با تغییر تم، صدا هم عوض می‌شود. کتابخانهٔ صداها داخل صفحهٔ تمرکز تنظیم می‌شود.</p>
        <Button variant="ghost" data-no-sound onClick={playUiSoundPreview}>تست صدا</Button>
        <Button variant="secondary" onClick={() => onNavigate?.('focus')}>کتابخانهٔ صداها</Button>
      </div>
      <div className="toggle-row motion-row">
        <Switch label="نوار کناری جمع‌شده (دسکتاپ)" checked={collapsed} onChange={onCollapseChange} />
      </div>
      <div className="toggle-row motion-row">
        <Switch label="زبان انگلیسی" checked={lang === 'en'} onChange={(on) => switchLang(on ? 'en' : 'fa')} />
      </div>
      {autostart !== null && (
        <div className="toggle-row motion-row">
          <Switch label="اجرای خودکار زنترا هنگام روشن شدن سیستم" description="پنجره زنترا خودکار باز می‌شود؛ فقط در نسخهٔ ویندوز."
            checked={autostart} onChange={toggleAutostart} />
        </div>
      )}
      </>}
    </section>}

    {/* ---------- Account ---------- */}
    {settingsOnly && show('account') && <section className="settings-card" id="settings-account">
      <b><User size={14} /> حساب</b>
      {me ? (
        <ul className="settings-list">
          <li>
            <span>نام نمایشی</span>
            {nameEditing ? (
              <span className="settings-name-row">
                <input value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} maxLength={80}
                  aria-label="نام نمایشی جدید" dir="auto" autoFocus />
                <Button variant="primary" onClick={() => void saveName()} disabled={savingName || !nameDraft.trim()}>
                  {savingName ? 'در حال ذخیره…' : 'ذخیره'}
                </Button>
                <Button variant="ghost" onClick={() => setNameEditing(false)}>انصراف</Button>
              </span>
            ) : (
              <b className="settings-name-view">
                <StatValue value={me.display_name} empty="تعیین نشده" />
                <Button variant="ghost" onClick={() => { setNameDraft(me.display_name); setNameEditing(true) }}>ویرایش</Button>
              </b>
            )}
          </li>
<li><span>نام کاربری تلگرام</span><b dir={me.username ? 'ltr' : undefined}><StatValue value={me.username ? `@${me.username}` : null} empty="اتصال نداری" /></b></li>
          <li><span>شناسه داخلی</span><b dir="ltr">{me.user_id}</b></li>
        </ul>
      ) : <Skeleton height="14px" width="45%" />}
    </section>}

    {/* ---------- Notifications ---------- */}
    {settingsOnly && show('notifications') && <section className="settings-card" id="settings-notifications">
      <b><Info size={14} /> اعلان‌ها</b>
      <ul className="settings-list">
        <li><span>اعلان‌های داخل برنامه</span><b>فعال</b></li>
        <li>
          <span>یادآور عادت‌ها (اعلان سیستمی)</span>
          <b dir="ltr">{permissionLabel[permission]}</b>
          {permission === 'default' && <Button variant="secondary" onClick={() => void askPermission()}><Bell size={14} /> فعال‌سازی</Button>}
        </li>
        <li><span>گزارش روزانه</span><b>در گزارش روز</b></li>
      </ul>
      <small className="settings-hint">{permissionHint[permission]}</small>
    </section>}

    {/* ---------- Data ---------- */}
    {settingsOnly && show('data') && <section className="settings-card" id="settings-data">
      <b><RefreshCw size={14} /> داده‌ها و حریم خصوصی</b>
      <ul className="settings-list">
        <li>
          <span>خروجی کامل از داده‌های من</span>
          <Button variant="secondary" onClick={() => void downloadData()}><Download size={14} /> دانلود JSON</Button>
        </li>
        <li>
          <span>بازیابی از فایل خروجی</span>
          <Button variant="secondary" onClick={() => importInputRef.current?.click()}><Upload size={14} /> انتخاب فایل</Button>
          <input ref={importInputRef} type="file" accept="application/json,.json" hidden
            aria-label="فایل خروجی زنترا برای بازیابی"
            onChange={(event) => void pickImportFile(event)} />
        </li>
        <li>
          <span>درون‌ریزی تیک‌ها از CSV</span>
          <Button variant="secondary" onClick={() => csvInputRef.current?.click()}><Upload size={14} /> انتخاب فایل CSV</Button>
          <input ref={csvInputRef} type="file" accept=".csv,text/csv" hidden
            aria-label="فایل CSV تیک‌ها برای درون‌ریزی"
            onChange={(event) => void pickCsvFile(event)} />
        </li>
        <li>
          <span>حذف دائمی حساب</span>
          <Button variant="ghost" className="settings-danger" onClick={() => setDeleteOpen((value) => !value)}><Trash2 size={14} /> حذف حساب</Button>
        </li>
      </ul>
      {importPending && <div className="delete-confirm">
        <p>عادت‌ها، تاریخچه و دستاوردهای فعلی این حساب با محتوای فایل جایگزین می‌شود و این کار قابل بازگشت نیست. اگر می‌خواهی، اول خروجی بگیر.</p>
        <div className="delete-actions">
          <Button variant="secondary" onClick={() => setImportPending(null)}>لغو</Button>
          <Button variant="primary" onClick={() => void restoreData()}>تأیید بازیابی</Button>
        </div>
      </div>}
      {csvPending && <div className="delete-confirm">
        <p>تیک‌های این فایل به تاریخچهٔ حساب اضافه می‌شوند؛ هیچ داده‌ای حذف یا جایگزین نمی‌شود. ستون‌ها با عنوان انگلیسی date و habit و (اختیاری) done هستند و تاریخ شمسی یا میلادی پذیرفته می‌شود.</p>
        <div className="delete-actions">
          <Button variant="secondary" onClick={() => setCsvPending(null)}>لغو</Button>
          <Button variant="primary" onClick={() => void importCsvData()}>تأیید درون‌ریزی</Button>
        </div>
      </div>}
      {deleteOpen && <div className="delete-confirm">
        <p>عادت‌ها، تاریخچه، دستاوردها و عضویت‌های تو برای همیشه پاک می‌شوند و قابل بازگشت نیستند.</p>
        <input type="password" value={deletePassword}
          onChange={(event) => setDeletePassword(event.target.value)}
          placeholder="رمز عبور حساب ایمیلی (در صورت وجود)"
          aria-label="رمز عبور برای تأیید حذف" />
        <div className="delete-actions">
          <Button variant="secondary" onClick={() => setDeleteOpen(false)}>لغو</Button>
          <Button variant="primary" onClick={() => void removeAccount()}>تأیید حذف</Button>
        </div>
      </div>}
      <small className="settings-hint">خروجی شامل نمایه، عادت‌ها، تاریخچه و عضویت‌های گروه توست؛ بازیابی همان عادت‌ها و تاریخچه را برمی‌گرداند و نام نمایش و امنیت حساب دست‌نخورده می‌ماند. حذف حساب فقط داده‌های تو را پاک میکند و روی حساب و گروه‌های کاربران دیگر اثری ندارد.</small>
    </section>}

    {/* ---------- Connections: Telegram link / email ---------- */}
    {show('security') && <section className="settings-card wide" id="settings-connections">
      <b><Link2 size={14} /> اتصال حساب‌ها</b>
      {linkStatus && <>
        <div className={`link-account-row ${linkStatus.telegram.connected ? 'connected' : ''}`}>
          <span>تلگرام</span>
          {linkStatus.telegram.connected
            ? <b>{linkStatus.telegram.username ? `@${linkStatus.telegram.username}` : 'متصل'}</b>
            : <small>از داخل ربات تلگرام وارد شو تا متصل شود</small>}
        </div>
        <div className={`link-account-row ${linkStatus.email.connected ? 'connected' : ''}`}>
          <span><Mail size={14} /> ایمیل</span>
          {linkStatus.email.connected
            ? <b dir="ltr">{linkStatus.email.email}</b>
            : <small>وصل نیست — با فرم زیر اضافه کن</small>}
        </div>
      </>}

      {/* Google Health (the Google Fit successor): read-only steps + weight.
          Renders only when the backend reports the deployment configured —
          an unconfigured install shows nothing rather than a dead button. */}
      {health?.configured && (
        <div className={`link-account-row health-row ${health.connected ? 'connected' : ''}`}>
          <span><Footprints size={14} /> Google Health</span>
          {!health.connected && (
            <div className="health-conn">
              <small>قدم و وزن را از Google Health می‌خواند؛ فقط خواندنی است.</small>
              <Button variant="secondary" disabled={healthBusy}
                onClick={() => void connectHealth()} icon={<Footprints size={14} />}>
                اتصال Google Health
              </Button>
            </div>
          )}
          {health.connected && (
            <div className="health-conn">
              {health.steps.length > 0 && (
                <small>{`آخرین قدم: ${health.steps[0].steps} در ${healthDay(health.steps[0].date)}`}</small>
              )}
              {health.weight.length > 0 && (
                <small>{`آخرین وزن: ${health.weight[0].kg} کیلوگرم`}</small>
              )}
              {health.steps.length === 0 && health.weight.length === 0 && (
                <small>هنوز داده‌ای از Google Health نیومده.</small>
              )}
              {health.synced_at && (
                <small>{`آخرین همگام‌سازی: ${healthStampFmt.format(new Date(health.synced_at))}`}</small>
              )}
              {healthDisconnecting ? (
                <div className="health-confirm">
                  <small>اتصال قطع شود؟ دادهٔ همگام‌شدهٔ قدم و وزن پاک می‌شود.</small>
                  <div className="health-actions">
                    <Button variant="danger" disabled={healthBusy} onClick={() => void removeHealth()}>قطع شود</Button>
                    <Button variant="ghost" disabled={healthBusy} onClick={() => setHealthDisconnecting(false)}>لغو</Button>
                  </div>
                </div>
              ) : (
                <div className="health-actions">
                  <Button variant="secondary" loading={healthBusy} onClick={() => void syncHealth()}>همگام‌سازی</Button>
                  <Button variant="ghost" onClick={() => setHealthDisconnecting(true)}>قطع اتصال</Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!linkStatus?.email.connected && <>
        <div className="conn-form link-email-form">
          <input type="email" placeholder="you@example.com" value={emailInput} dir="ltr"
            aria-label="ایمیل برای اتصال" onChange={(e) => setEmailInput(e.target.value)} maxLength={254} />
          <input type="password" placeholder="رمز عبور (8+)" value={passwordInput} dir="ltr"
            aria-label="رمز عبور" onChange={(e) => setPasswordInput(e.target.value)} maxLength={128} />
          <Button variant="secondary" onClick={() => void addEmail()} icon={<Link2 size={14} />}>
            اتصال ایمیل
          </Button>
        </div>
        <small className="settings-hint">با این کار می‌توانی بدون تلگرام، با ایمیل وارد زنترا شوی؛ داده‌ها همان حساب می‌مانند.</small>
      </>}
    </section>}

    {/* ---------- Two-factor login (email accounts only) ---------- */}
    {show('security') && twoFactor && <section className="settings-card wide" id="settings-2fa">
      <b><ShieldCheck size={14} /> ورود دو مرحله‌ای</b>

      {!twoFactor.email_ready && (
        <small className="settings-hint">
          دو مرحله‌ای فقط برای حساب ایمیلی با رمز عبور فعال می‌شود؛ اول ایمیل و رمز عبور را در بخش بالا وصل کن.
        </small>
      )}

      {twoFactor.email_ready && !twoFactor.enabled && !tfSecret && <>
        <p className="settings-p">
          با فعال‌سازی، ورود با ایمیل علاوه بر رمز عبور به کد ۶ رقمی برنامهٔ احرازگر (مثل Google Authenticator)
          هم نیاز دارد؛ رمز عبور به‌تنهایی دیگر کافی نیست.
        </p>
        <Button variant="secondary" loading={tfBusy} onClick={() => void startTwoFactor()} icon={<ShieldCheck size={14} />}>
          شروع فعال‌سازی
        </Button>
      </>}

      {twoFactor.email_ready && tfSecret && <>
        <p className="settings-p">
          ۱. این کلید را در برنامهٔ احرازگر وارد کن (یا با «کپی کلید» بگذار).<br />
          ۲. کد ۶ رقمیِ همان برنامه را اینجا بنویس و تأیید کن.
        </p>
        <div className="conn-form">
          <code dir="ltr">{tfSecret}</code>
          <Button variant="ghost" onClick={() => void copyTotpSecret()} icon={<Copy size={14} />}>
            کپی کلید
          </Button>
        </div>
        <div className="conn-form">
          <input inputMode="numeric" placeholder="123456" value={tfCode} dir="ltr"
            aria-label="کد دو مرحله‌ای" onChange={(e) => setTfCode(e.target.value)} maxLength={32} />
          <Button variant="secondary" loading={tfBusy} onClick={() => void confirmTwoFactor()}>
            تأیید و فعال‌سازی
          </Button>
        </div>
        <Button variant="ghost" onClick={() => { setTfSecret(''); setTfCode('') }}>
          انصراف
        </Button>
      </>}

      {twoFactor.enabled && tfBackupCodes && <>
        <b>کدهای پشتیبان</b>
        <ul dir="ltr">
          {tfBackupCodes.map((code) => <li key={code}>{code}</li>)}
        </ul>
        <small className="settings-hint">
          هر کد فقط یک‌بار کار می‌کند و اینجا فقط یک‌بار نمایش داده می‌شود؛ در جای امنی نگهشان دار.
        </small>
        <Button variant="secondary" onClick={() => setTfBackupCodes(null)}>متوجه شدم</Button>
      </>}

      {twoFactor.enabled && !tfBackupCodes && <>
        <div className="link-account-row connected">
          <span><ShieldCheck size={14} /> وضعیت</span>
          <b>فعال</b>
        </div>
        <small className="settings-hint">
          برای غیرفعال کردن، کد برنامهٔ احرازگر یا یک کد پشتیبانِ مصرف‌نشده را وارد کن.
        </small>
        <div className="conn-form">
          <input inputMode="numeric" placeholder="123456" value={tfCode} dir="ltr"
            aria-label="کد برای غیرفعال‌سازی" onChange={(e) => setTfCode(e.target.value)} maxLength={32} />
          <Button variant="secondary" loading={tfBusy} onClick={() => void stopTwoFactor()}>
            غیرفعال کردن
          </Button>
        </div>
      </>}
    </section>}

    {!section && <section className="settings-card" id="settings-about">
      <b><Info size={14} /> درباره</b>
      <p className="settings-p">زنترا — سیستم رشد شخصی<br />عادت‌ها، فوکوس، اهداف و رقابت در یک سیستم.</p>
      {/* Re-open the what's-new dialog for the current release; App owns the
          dialog and listens for this event (the zentra:* seam used elsewhere). */}
      <Button variant="ghost" className="settings-whats-new"
        icon={<Sparkles size={15} aria-hidden="true" />}
        onClick={() => window.dispatchEvent(new CustomEvent('zentra:whats-new'))}>
        چه خبر زنترا؟
      </Button>
      {/* Install row (D9): renders only while the browser keeps a live
          beforeinstallprompt offer; prompting consumes it (one-shot). */}
      {canInstall && (
        <Button variant="ghost" className="settings-whats-new"
          icon={<Download size={15} aria-hidden="true" />}
          onClick={() => void promptInstall()}>
          نصب برنامه
        </Button>
      )}
      {/* Music credit — CC BY 4.0 requires it; English on purpose (proper
          nouns + licence name, no translation layer needed). */}
      {/* Open Food Facts barcode data — ODbL attribution (English on purpose:
          proper noun + licence name, same as the music credit below). */}
      <p className="settings-p">
        <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Product data: Open Food Facts</a>
        {' · '}
        <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">ODbL 1.0</a>
      </p>
      <p className="settings-p">
        <a href="https://incompetech.com" target="_blank" rel="noreferrer">Music: Kevin MacLeod (incompetech.com)</a>
        {' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
      </p>
    </section>}

    {/* Top level on purpose: inside the connections card this flash only ever
        rendered when that section did — invisible to any caller passing a
        `section` prop (the notifications flow, for one) — and buried at the
        bottom of a card on the main page. Top level always renders. */}
    {linkToast && <Toast tone={linkToastTone} className="inline-toast" message={linkToast} onDismiss={dismissLinkToast} />}
  </div>
}
