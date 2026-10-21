import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Link2, Loader2, Plane, RefreshCw, ShieldCheck, Trash2, Users } from 'lucide-react'
import {
  apiErrorMessage,
  checkTelegramGroupMembership, connectProvider, disconnectProvider, getConnections, getTelegramConnection,
  startTelegramLink, syncProvider, unlinkTelegram,
  type ProviderInfo, type TelegramConnection,
} from '../api'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { StatValue } from '../components/ui/StatValue'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import { PERSIAN_LATN } from '../lib/format'

/** Human-readable status chip derived from REAL connection fields only. */
function statusChip(info: ProviderInfo): { label: string; cls: string } {
  const conn = info.connection
  if (!conn || conn.status !== 'connected') return { label: 'وصل نیست', cls: 'off' }
  if (conn.sync_status === 'error') return { label: 'خطا در همگام‌سازی', cls: 'err' }
  if (!conn.last_synced_at) return { label: 'متصل · هنوز sync نشده', cls: 'on' }
  return { label: 'متصل ✓', cls: 'on' }
}

export default function ConnectionsPage({ embedded = false }: { embedded?: boolean }) {
  const [providers, setProviders] = useState<ProviderInfo[] | null>(null)
  const [telegram, setTelegram] = useState<TelegramConnection | null>(null)
  const [usernameInput, setUsernameInput] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const { message: toast, tone, showToast, dismiss } = useToast()
  const [groupJoined, setGroupJoined] = useState(false)

  function refresh() {
    getConnections().then((p) => setProviders(p.providers)).catch(() => setProviders([]))
    getTelegramConnection().then(setTelegram).catch(() => undefined)
  }
  useEffect(() => { refresh() }, [])

  function flash(kind: 'ok' | 'err', text: string) {
    showToast(text, 4000, kind === 'err' ? 'error' : 'ok')
  }

  async function doConnect(info: ProviderInfo) {
    const username = (usernameInput[info.provider] || '').trim()
    if (!username) { flash('err', 'نام کاربری را وارد کن.'); return }
    setBusy(`${info.provider}:connect`)
    try {
      await connectProvider(info.provider, username)
      flash('ok', `${info.title} متصل شد`)
      refresh()
    } catch (e) {
      flash('err', apiErrorMessage(e, 'اتصال ناموفق بود.'))
    } finally { setBusy(null) }
  }

  async function doSync(info: ProviderInfo) {
    setBusy(`${info.provider}:sync`)
    try {
      const r = await syncProvider(info.provider)
      flash('ok', `همگام‌سازی شد (${r.merged_days ?? 0} روز به‌روزرسانی شد)`)
      refresh()
    } catch (e) {
      flash('err', apiErrorMessage(e, 'همگام‌سازی ناموفق بود.'))
      refresh()
    } finally { setBusy(null) }
  }

  async function doDisconnect(info: ProviderInfo) {
    setBusy(`${info.provider}:disconnect`)
    try { await disconnectProvider(info.provider); refresh() } finally { setBusy(null) }
  }

  async function doTelegramUnlink() {
    setBusy('telegram:unlink')
    try { await unlinkTelegram(); flash('ok', 'اتصال تلگرام قطع شد.'); refresh() } finally { setBusy(null) }
  }

  async function doTelegramLink() {
    setBusy('telegram:link')
    try {
      const started = await startTelegramLink()
      if (started.deep_link) window.open(started.deep_link, '_blank', 'noopener')
      flash('ok', 'تلگرام باز شد — روی Start بزن تا اتصال کامل شود.')
    } catch (e) {
      flash('err', apiErrorMessage(e, 'شروع اتصال ناموفق بود.'))
    } finally { setBusy(null) }
  }

  async function checkGroup() {
    setBusy('telegram:group')
    try {
      const result = await checkTelegramGroupMembership()
      setGroupJoined(result.joined)
      flash(result.joined ? 'ok' : 'err', result.joined ? 'عضویتت در گروه تأیید شد.' : 'هنوز عضویتت در گروه تأیید نشده است.')
    } catch (e) {
      flash('err', apiErrorMessage(e, 'بررسی عضویت ناموفق بود.'))
    } finally { setBusy(null) }
  }

  return <div className={`page-view ${embedded ? 'connections-embedded' : ''}`.trim()}>
    {!embedded && <header className="page-header">
      <div><span className="section-label">INTEGRATIONS</span><h1>اتصال‌های <em>بیرونی</em></h1></div>
    </header>}
    <p className="page-sub">وضعیت واقعی هر اتصال اینجا نمایش داده می‌شود؛ چیزی «متصل» نشان داده نمی‌شود مگر اینکه واقعاً وصل باشد.</p>
    <aside className="telegram-invite-card">
      <b>زنترا را داخل تلگرام هم داشته باش</b>
      <p>عادت‌ها، گزارش روزانه و Focus را از ربات دنبال کن و به جمع کاربران زنترا بپیوند.</p>
      <div>
        <a href="https://t.me/Streak_counteralbot" target="_blank" rel="noreferrer">باز کردن ربات</a>
        <a href="https://t.me/+s4Xs2WY21cEwNTE0" target="_blank" rel="noreferrer">پیوستن به گروه</a>
        <button type="button" onClick={() => void checkGroup()} disabled={busy === 'telegram:group'}>
          <Users size={14} /> {busy === 'telegram:group' ? 'در حال بررسی…' : groupJoined ? 'عضویت تأیید شد' : 'بررسی عضویت'}
        </button>
      </div>
    </aside>

      {toast && <Toast tone={tone} className="inline-toast" message={toast} onDismiss={dismiss} />}

    {!providers && <PageSkeleton />}
    <div className="conn-list">
      {/* ---- Telegram (core identity integration) ---- */}
      <section className={`conn-card telegram-card ${telegram?.connected ? 'connected' : ''}`}>
        <div className="conn-head">
          <span className="conn-emoji"><Plane size={18} /></span>
          <b>Telegram</b>
          {telegram?.connected
            ? <i className="chip-on"><Check size={14} /> متصل ({telegram.mode === 'native' ? 'حساب اصلی' : 'وصل‌شده'})</i>
            : <i className="chip-off">اتصال تلگرام قطع است</i>}
        </div>
        <p>
          {telegram?.connected
            ? `حساب تلگرام: ${telegram.username ? `@${telegram.username}` : telegram.account_id}`
            : 'اتصال تلگرام قطع شده — با یک کد امن دوباره به حساب وب وصل شو؛ ربات تلگرام هم همچنان کار می‌کند.'}
        </p>
        <div className="conn-actions">
          {telegram?.connected && telegram.mode !== 'native' && (
            <button onClick={() => void doTelegramUnlink()} disabled={busy === 'telegram:unlink'}>
              <Trash2 size={14} /> قطع اتصال
            </button>
          )}
          {telegram?.connected && telegram.mode === 'native' && (
            <small className="conn-note">این حساب از طریق خود تلگرام ساخته شده — همیشه متصل است.</small>
          )}
          {!telegram?.connected && (
            <button className="primary" onClick={() => void doTelegramLink()} disabled={busy === 'telegram:link'}>
              <Link2 size={14} /> {telegram ? 'اتصال دوبارهٔ تلگرام' : 'اتصال تلگرام'}
            </button>
          )}
        </div>
        <small className="conn-note">
          <ShieldCheck size={14} /> اتصال با کد امن 10 دقیقه‌ای انجام می‌شود؛ بدون اشتراک‌گذاری شناسهٔ تلگرام از مرورگر.
        </small>
      </section>

      {providers?.map((info) => {
        const chip = statusChip(info)
        const connected = Boolean(info.connection?.status === 'connected')
        const upcoming = info.status === 'upcoming'
        const syncing = busy === `${info.provider}:sync`
        return <section key={info.provider} className={`conn-card ${connected ? 'connected' : ''} ${upcoming ? 'upcoming' : ''}`}>
          <div className="conn-head">
            <span className="conn-emoji">{info.emoji}</span>
            <b>{info.title}</b>
            {upcoming && <i className="chip-soon">به‌زودی</i>}
            {!upcoming && <i className={`chip-${chip.cls}`}>{chip.label}</i>}
          </div>
          <p>{upcoming ? info.description : connected
            ? `حساب: ${info.connection?.username}`
            : info.description}</p>

          {!upcoming && !connected && (
            <div className="conn-form">
              <input value={usernameInput[info.provider] ?? ''}
                onChange={(e) => setUsernameInput((m) => ({ ...m, [info.provider]: e.target.value }))}
                aria-label={`نام کاربری ${info.title}`}
                placeholder={`نام کاربری ${info.title}`} maxLength={80} />
              <button disabled={busy === `${info.provider}:connect`} onClick={() => void doConnect(info)}>
                {busy === `${info.provider}:connect` ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />} اتصال
              </button>
            </div>
          )}

          {!upcoming && connected && <>
            {info.connection?.sync_status === 'error' && (
              <p className="sync-error"><AlertTriangle size={14} /> {info.connection.sync_error}</p>
            )}
            <div className="conn-snapshot">
              {info.connection?.snapshot?.week_events != null && (
                <div><small>این هفته</small><b>{String(info.connection.snapshot.week_events)} مشارکت</b></div>
              )}
              {info.connection?.snapshot?.public_repos != null && (
                <div><small>مخزن‌های عمومی</small><b>{String(info.connection.snapshot.public_repos)}</b></div>
              )}
              <div><small>آخرین همگام‌سازی</small><b><StatValue value={info.connection?.last_synced_at ? new Date(info.connection.last_synced_at).toLocaleDateString(PERSIAN_LATN) : null} empty="هنوز همگام نشده" /></b></div>
            </div>
            <div className="conn-actions">
              <button onClick={() => void doSync(info)} disabled={syncing}>
                {syncing ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} همگام‌سازی
              </button>
              <button className="danger" onClick={() => void doDisconnect(info)} disabled={busy === `${info.provider}:disconnect`}>
                <Trash2 size={14} /> قطع اتصال
              </button>
            </div>
          </>}

          {!upcoming && <small className="conn-note">
            {info.provider === 'github'
              ? 'دادهٔ استفاده‌شده: رویدادهای عمومی GitHub (contributions هفتگی + repos عمومی) از API رسمی — بدون توکن، بدون دادهٔ خصوصی.'
              : 'به‌محض دسترسی پایدار API، این اتصال فعال خواهد شد.'}
          </small>}
        </section>
      })}
    </div>
  </div>
}