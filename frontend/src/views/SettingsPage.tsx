import { useEffect, useState } from 'react'

export default function SettingsPage({ collapsed, onCollapseChange }: {
  collapsed: boolean
  onCollapseChange: (value: boolean) => void
}) {
  const [me, setMe] = useState<{ display_name: string; username?: string; user_id: string } | null>(null)

  useEffect(() => {
    import('../api').then(({ getMe }) => getMe().then(setMe).catch(() => undefined))
  }, [])

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">SYSTEM</span><h1>تنظیمات</h1></div>
    </header>

    <section className="settings-card">
      <b>👤 حساب</b>
      {me ? (
        <ul className="settings-list">
          <li><span>نام نمایشی</span><b>{me.display_name || '—'}</b></li>
          <li><span>نام کاربری تلگرام</span><b dir="ltr">{me.username ? `@${me.username}` : '—'}</b></li>
          <li><span>شناسه داخلی</span><b dir="ltr">{me.user_id}</b></li>
        </ul>
      ) : <small>در حال بارگذاری…</small>}
    </section>

    <section className="settings-card">
      <b>🖥 رابط کاربری</b>
      <label className="toggle-row">
        <span>Sidebar جمع‌شده (دسکتاپ)</span>
        <input type="checkbox" checked={collapsed} onChange={(e) => onCollapseChange(e.target.checked)} />
      </label>
      <small className="settings-hint">Ctrl+K برای Command Center · Ctrl+B برای Sidebar</small>
    </section>

    <section className="settings-card">
      <b>🔐 امنیت و اتصال‌ها</b>
      <p className="settings-p">
        احراز هویت از طریق Telegram WebApp با امضای HMAC انجام می‌شود؛ توکن ربات هرگز به مرورگر ارسال نمی‌شود.
        سرویس‌های خارجی (GitHub و…) از صفحه Connections با API رسمی متصل می‌شوند.
      </p>
    </section>

    <section className="settings-card">
      <b>ℹ️ درباره</b>
      <p className="settings-p">HabitFlow — Personal Growth OS<br />عادت‌ها، فوکوس، اهداف و رقابت در یک سیستم.</p>
    </section>
  </div>
}
