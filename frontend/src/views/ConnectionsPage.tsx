import { useEffect, useState } from 'react'
import { Link2, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import {
  connectProvider, disconnectProvider, getConnections,
  syncProvider, type ProviderInfo,
} from '../api'

export default function ConnectionsPage() {
  const [providers, setProviders] = useState<ProviderInfo[] | null>(null)
  const [usernameInput, setUsernameInput] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  function refresh() { getConnections().then((p) => setProviders(p.providers)).catch(() => setProviders([])) }
  useEffect(() => { refresh() }, [])

  function flash(kind: 'ok' | 'err', text: string) {
    setToast({ kind, text })
    window.setTimeout(() => setToast(null), 4000)
  }

  async function doConnect(info: ProviderInfo) {
    const username = (usernameInput[info.provider] || '').trim()
    if (!username) { flash('err', 'نام کاربری را وارد کن.'); return }
    setBusy(info.provider)
    try {
      await connectProvider(info.provider, username)
      flash('ok', `${info.title} متصل شد ✅`)
      refresh()
    } catch (e) {
      flash('err', e instanceof Error ? e.message.replace(/^API error \d+:\s*/, '') : 'اتصال ناموفق بود.')
    } finally { setBusy(null) }
  }

  async function doSync(info: ProviderInfo) {
    setBusy(info.provider)
    try {
      const r = await syncProvider(info.provider)
      flash('ok', `همگام‌سازی شد (${r.merged_days ?? 0} روز به‌روزرسانی شد)`)
      refresh()
    } catch (e) {
      flash('err', e instanceof Error ? e.message.replace(/^API error \d+:\s*/, '') : 'همگام‌سازی ناموفق بود.')
    } finally { setBusy(null) }
  }

  async function doDisconnect(info: ProviderInfo) {
    setBusy(info.provider)
    try { await disconnectProvider(info.provider); refresh() } finally { setBusy(null) }
  }

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">INTEGRATIONS</span><h1>Connections</h1></div>
    </header>
    <p className="page-sub">سرویس‌های خارجی را وصل کن تا فعالیتشان در Activity Graph، Analytics و Goals وارد شود.</p>

    {toast && <div className={`inline-toast ${toast.kind}`}>{toast.text}</div>}

    {!providers && <div className="skeleton-view"><div className="skel skel-card" /><div className="skel skel-card" /></div>}
    <div className="conn-list">
      {providers?.map((info) => {
        const connected = Boolean(info.connection?.status === 'connected')
        const upcoming = info.status === 'upcoming'
        return <section key={info.provider} className={`conn-card ${connected ? 'connected' : ''} ${upcoming ? 'upcoming' : ''}`}>
          <div className="conn-head">
            <span className="conn-emoji">{info.emoji}</span>
            <b>{info.title}</b>
            {upcoming && <i className="chip-soon">به‌زودی</i>}
            {!upcoming && connected && <i className="chip-on">متصل ✓</i>}
          </div>
          <p>{upcoming ? info.description : connected
            ? `حساب: ${info.connection?.username}`
            : info.description}</p>

          {!upcoming && !connected && (
            <div className="conn-form">
              <input value={usernameInput[info.provider] ?? ''}
                onChange={(e) => setUsernameInput((m) => ({ ...m, [info.provider]: e.target.value }))}
                placeholder={`نام کاربری ${info.title}`} maxLength={80} />
              <button disabled={busy === info.provider} onClick={() => void doConnect(info)}>
                <Link2 size={14} /> اتصال
              </button>
            </div>
          )}

          {!upcoming && connected && <>
            {info.connection?.sync_status === 'error' && <p className="sync-error">⚠️ {info.connection.sync_error}</p>}
            <div className="conn-snapshot">
              {info.connection?.snapshot?.week_events != null && (
                <div><small>This week</small><b>{String(info.connection.snapshot.week_events)} contributions</b></div>
              )}
              {info.connection?.snapshot?.public_repos != null && (
                <div><small>Public repos</small><b>{String(info.connection.snapshot.public_repos)}</b></div>
              )}
              <div><small>Last sync</small><b>{info.connection?.last_synced_at ? new Date(info.connection.last_synced_at).toLocaleDateString('fa-IR') : '—'}</b></div>
            </div>
            <div className="conn-actions">
              <button onClick={() => void doSync(info)} disabled={busy === info.provider}>
                <RefreshCw size={13} /> Sync now
              </button>
              <button className="danger" onClick={() => void doDisconnect(info)} disabled={busy === info.provider}>
                <Trash2 size={13} /> قطع اتصال
              </button>
            </div>
          </>}

          {!upcoming && <small className="conn-note">
            {info.provider === 'github'
              ? 'فعالیت عمومی GitHub از API رسمی دریافت می‌شود و در Activity Score لحاظ می‌گردد.'
              : 'به‌محض دسترسی پایدار، این اتصال فعال خواهد شد.'}
          </small>}
        </section>
      })}

      <section className="conn-card telegram-card">
        <div className="conn-head"><span className="conn-emoji">✈️</span><b>Telegram</b><i className="chip-on">هستهٔ سیستم</i></div>
        <p>ربات تلگرام، گروه‌های accountability و Mini App از طریق همین حساب به HabitFlow متصل هستند.</p>
        <div className="conn-snapshot">
          <div><small>Mini App</small><b><ShieldCheck size={12} /> امن · HMAC</b></div>
          <div><small>گروه‌ها</small><b>Ascend-ready</b></div>
        </div>
      </section>
    </div>
  </div>
}
