import { useCallback, useEffect, useState } from 'react'
import {
  Activity as ActivityIcon, Bot, FileText, Gauge, Globe,
  Megaphone, RefreshCw, ScrollText, Send, ShieldCheck, Users,
} from 'lucide-react'
import {
  getAdminAnnouncements, getAdminGroupDetail, getAdminGroups, getAdminHealth,
  getAdminOverview, getAdminReports, getAdminSession, getAdminSettings,
  getAdminUsers, getAuditLog, queueTestWelcome, retryAdminReport,
  sendTestAdminReport, updateAdminGroup, updateAdminSettings,
  type AdminGroup, type AdminOverview, type AdminReportView, type AdminSession,
  type AdminSettings, type AdminUserRow, type AnnouncementStateView,
  type AuditEntry, type AdminHealth, type GroupDetail,
} from '../api'

const TABS = [
  { key: 'overview', label: '🛡️ Overview', icon: Gauge },
  { key: 'groups', label: '👥 Groups', icon: Users },
  { key: 'users', label: '👤 Users', icon: Users },
  { key: 'features', label: '🤖 Bot Features', icon: Bot },
  { key: 'reports', label: '📨 Reports', icon: FileText },
  { key: 'announcements', label: '📢 Announcements', icon: Megaphone },
  { key: 'audit', label: '📜 Audit Log', icon: ScrollText },
  { key: 'health', label: '🩺 System Health', icon: ActivityIcon },
] as const

type TabKey = typeof TABS[number]['key']

const FEATURE_LABELS: Record<string, string> = {
  tracking: 'Habit Tracking',
  auto_participation: 'Auto Participation',
  checkin: 'Check-in',
  daily_summary: 'Daily Summary',
  leaderboard: 'Leaderboard',
  weekly_challenge: 'Weekly Challenge',
  xp: 'XP',
  streak: 'Streak',
  miss_penalty: 'Miss Penalty',
  streak_freeze: 'Streak Freeze',
  season: 'Season',
  welcome: 'Welcome Message',
  welcome_auto_delete: 'Welcome Auto-Delete',
  reminders: 'Reminder',
  group_announcements: 'Group Announcements',
  bot_enabled: 'Enable Bot Globally',
  announcements: 'Enable Announcements Globally',
  gamification: 'Gamification Globally',
}

const GLOBAL_FEATURE_KEYS = ['bot_enabled', 'announcements', 'gamification', 'welcome'] as const

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export default function AdminPage() {
  const [tab, setTab] = useState<TabKey>('overview')
  const [session, setSession] = useState<AdminSession | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    getAdminSession().then(setSession).catch((e) => setError(e.message))
  }, [])

  if (error) return <div className="empty-state">🔒 {error.replace(/^API error \d+:\s*/, '')}</div>
  if (!session) return <ViewSkeleton />

  return <div className="page-view">
    <header className="page-header">
      <div>
        <span className="section-label">ADMIN CONTROL CENTER</span>
        <h1>پنل مدیریت <em>HabitFlow</em></h1>
      </div>
      <i className="chip-on">{session.role === 'super_admin' ? 'SUPER ADMIN' : session.role.toUpperCase()}</i>
    </header>

    <nav className="range-tabs admin-tabs">
      {TABS.map(({ key, label }) => (
        <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
          {label}
        </button>
      ))}
    </nav>

    {tab === 'overview' && <OverviewTab />}
    {tab === 'groups' && <GroupsTab />}
    {tab === 'users' && <UsersTab />}
    {tab === 'features' && <FeaturesTab role={session.role} />}
    {tab === 'reports' && <ReportsTab role={session.role} />}
    {tab === 'announcements' && <AnnouncementsTab />}
    {tab === 'audit' && <AuditTab />}
    {tab === 'health' && <HealthTab />}
  </div>
}

function ViewSkeleton() {
  return <div className="skeleton-view" aria-busy="true"><div className="skel skel-title" /><div className="skel skel-card tall" /></div>
}

/* ---------------- Overview ---------------- */

function OverviewTab() {
  const [data, setData] = useState<AdminOverview | null>(null)

  const load = useCallback(() => {
    getAdminOverview().then(setData).catch(() => undefined)
  }, [])
  useEffect(load, [load])

  if (!data) return <ViewSkeleton />
  const stats = [
    { label: 'Total Users', value: data.total_users },
    { label: 'Active Today', value: data.active_today },
    { label: 'Telegram Users', value: data.telegram_users },
    { label: 'Email Users', value: data.email_users },
    { label: 'Groups Active', value: `${data.groups_active}/${data.groups_total}` },
    { label: 'Pending Reports', value: data.pending_reports },
    { label: 'Failed Deliveries', value: data.failed_report_destinations },
  ]
  return <>
    <section className="admin-stat-grid">
      {stats.map((stat) => (
        <div key={stat.label} className={`stat-chip ${Number(stat.value) > 0 && stat.label.includes('Failed') ? 'alert' : ''}`}>
          <div><small>{stat.label}</small><b dir="ltr">{stat.value}</b></div>
        </div>
      ))}
    </section>
    <section className="settings-card">
      <b>🤖 وضعیت ربات</b>
      <ul className="settings-list">
        <li><span>Token configured</span><b dir="ltr">{data.bot_status.configured ? '✅' : '❌'}</b></li>
        <li><span>Polling started</span><b dir="ltr">{data.bot_status.started ? '✅ running' : '⛔'}</b></li>
        {data.bot_status.last_error && <li><span>Last error</span><b dir="ltr" className="sync-error">{data.bot_status.last_error}</b></li>}
      </ul>
    </section>
  </>
}

/* ---------------- Groups ---------------- */

function GroupsTab() {
  const [groups, setGroups] = useState<AdminGroup[] | null>(null)
  const [selected, setSelected] = useState<AdminGroup | null>(null)

  const load = useCallback(() => {
    getAdminGroups().then((r) => {
      setGroups(r.groups)
      setSelected((current) => current ? r.groups.find((g) => g.id === current.id) ?? r.groups[0] ?? null : r.groups[0] ?? null)
    }).catch(() => setGroups([]))
  }, [])
  useEffect(load, [load])

  if (!groups) return <ViewSkeleton />
  if (!groups.length) return <div className="empty-state">هنوز گروهی ثبت نشده. ربات را به یک گروه اضافه کن.</div>

  return <div className="admin-groups-layout">
    <aside className="admin-group-list">
      {groups.map((group) => (
        <button key={group.id} className={`admin-group-item ${selected?.id === group.id ? 'active' : ''}`}
          onClick={() => setSelected(group)}>
          <b>{group.title || 'بدون عنوان'}</b>
          <small>{group.active ? '🟢 فعال' : '🔴 غیرفعال'} · {group.member_count} عضو</small>
          <small dir="ltr">{group.chat_id}</small>
        </button>
      ))}
    </aside>
    {selected && <GroupEditor key={selected.id} group={selected} onSaved={load} />}
  </div>
}

const GROUP_TABS = [
  { key: 'features', label: '⚙️ Features' },
  { key: 'schedule', label: '⏰ Schedule' },
  { key: 'welcome', label: '👋 Welcome' },
  { key: 'members', label: '👥 Members' },
  { key: 'leaderboard', label: '🏆 Leaderboard' },
] as const

function GroupEditor({ group, onSaved }: { group: AdminGroup; onSaved: () => void }) {
  const [tab, setTab] = useState<typeof GROUP_TABS[number]['key']>('features')
  const [detail, setDetail] = useState<GroupDetail | null>(null)

  useEffect(() => {
    getAdminGroupDetail(group.id).then(setDetail).catch(() => setDetail(null))
  }, [group.id])

  return <section className="admin-group-editor">
    <header className="admin-group-head">
      <div>
        <h2>{group.title || 'بدون عنوان'}</h2>
        <small dir="ltr">{group.chat_id} · {group.timezone} · deadline {group.deadline}</small>
      </div>
      <i className={`chip-on ${group.active ? '' : 'off'}`}>{group.active ? 'فعال' : 'غیرفعال'}</i>
    </header>

    <div className="admin-kpis">
      <div><small>اعضای شناخته‌شده</small><b>{group.known_members}</b></div>
      <div><small>شرکت‌کننده امروز</small><b>{group.participants_today}</b></div>
      <div><small>جاافتاده امروز</small><b>{group.missed_today}</b></div>
      <div><small>قهرمان آخرین گزارش</small><b>{group.champion ?? '—'}</b></div>
      <div><small>آخرین خلاصه</small><b dir="ltr">{group.last_summary_date ?? '—'}</b></div>
    </div>

    <nav className="range-tabs group-tabs">
      {GROUP_TABS.map(({ key, label }) => (
        <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
      ))}
    </nav>

    {tab === 'features' && <FeaturesPane group={group} busyGuard={onSaved} />}
    {tab === 'schedule' && <SchedulePane group={group} onSaved={onSaved} />}
    {tab === 'welcome' && <WelcomePane group={group} detail={detail} onSaved={onSaved} />}
    {tab === 'members' && <MembersPane detail={detail} />}
    {tab === 'leaderboard' && <GroupLeaderboardPane detail={detail} recentDays={detail?.recent_days ?? []} />}
  </section>
}

function FeaturesPane({ group, busyGuard }: { group: AdminGroup; busyGuard: () => void }) {
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')

  async function patch(payload: Parameters<typeof updateAdminGroup>[1]) {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, payload)
      setToast('ذخیره شد ✅')
      window.setTimeout(() => setToast(''), 2200)
      busyGuard()
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  return <>
    <div className="admin-feature-grid">
      {Object.entries(group.features).map(([key, state]) => (
        <label key={key} className={`feature-toggle ${state.inherited ? '' : 'overridden'}`}
          title={state.inherited ? 'ارث‌بری از Global' : 'Override برای این گروه'}>
          <span>
            {FEATURE_LABELS[key] ?? key}
            {!state.inherited && <em>override</em>}
          </span>
          <input type="checkbox" checked={state.enabled}
            onChange={(e) => void patch({ features: { [key]: e.target.checked } })}
            disabled={busy} />
          <i aria-hidden="true" />
        </label>
      ))}
    </div>
    {toast && <p className="inline-toast ok">{toast}</p>}
  </>
}

function SchedulePane({ group, onSaved }: { group: AdminGroup; onSaved: () => void }) {
  const [deadline, setDeadline] = useState(group.deadline ?? '23:00')
  const [timezone, setTimezone] = useState(group.timezone ?? 'Asia/Tehran')
  const [deleteSeconds, setDeleteSeconds] = useState(group.auto_delete_seconds)
  const [reminders, setReminders] = useState('60')
  const [summaryHour, setSummaryHour] = useState('23:55')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')

  async function save() {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, {
        deadline,
        timezone,
        delete_after_seconds: deleteSeconds,
        reminder_minutes_before: reminders.split(',').map((value) => Number(value.trim())).filter((n) => n > 0),
        summary_hour: summaryHour,
      })
      setToast('زمان‌بندی ذخیره شد ⏰')
      window.setTimeout(() => setToast(''), 2200)
      onSaved()
    } catch (e) {
      setToast(e instanceof Error ? e.message.replace(/^API error \d+:\s*/, '') : 'خطا')
    } finally { setBusy(false) }
  }

  return <>
    <div className="admin-schedule-row">
      <label className="field">
        <span>ساعت Deadline</span>
        <input type="time" value={deadline} onChange={(e) => setDeadline(e.target.value)} dir="ltr" />
      </label>
      <label className="field">
        <span>Timezone</span>
        <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
          {['Asia/Tehran', 'UTC', 'Europe/Berlin', 'Asia/Dubai'].map((tz) => <option key={tz}>{tz}</option>)}
        </select>
      </label>
      <label className="field">
        <span>ساعت Daily Summary</span>
        <input type="time" value={summaryHour} onChange={(e) => setSummaryHour(e.target.value)} dir="ltr" />
      </label>
      <label className="field">
        <span>Reminder (دقیقه قبل، با کاما)</span>
        <input value={reminders} onChange={(e) => setReminders(e.target.value)} dir="ltr" placeholder="60, 120" />
      </label>
      <label className="field">
        <span>حذف خودکار Welcome (ثانیه)</span>
        <input type="number" min={10} max={86400} value={deleteSeconds}
          onChange={(e) => setDeleteSeconds(Number(e.target.value))} dir="ltr" />
      </label>
      <button className="btn primary" disabled={busy} onClick={() => void save()}>ذخیره زمان‌بندی</button>
    </div>
    {toast && <p className="inline-toast ok">{toast}</p>}
  </>
}

function WelcomePane({ group, detail, onSaved }: { group: AdminGroup; detail: GroupDetail | null; onSaved: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const custom = detail?.welcome.custom_text
  // The stored text is server-escaped; mirror that for the live preview so
  // what you see is exactly what the group will receive.
  const previewText = escapeHtml(text.trim()) || custom || '👋 به Ascend خوش اومدی، <b>دوست عزیز</b>! …'

  function flash(kind: 'ok' | 'err', message: string) {
    setToast({ kind, text: message })
    window.setTimeout(() => setToast(null), 3000)
  }

  async function saveWelcome() {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, { welcome_text: text })
      flash('ok', 'متن خوش‌آمد ذخیره شد ✅')
      onSaved()
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  async function sendTest() {
    setBusy(true)
    try {
      await queueTestWelcome(group.id)
      flash('ok', 'پیام تست در صف ارسال به گروه قرار گرفت 📤 (تا یک دقیقه)')
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  async function toggleWelcome(enabled: boolean) {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, { welcome_enabled: enabled })
      flash('ok', enabled ? 'خوش‌آمد روشن شد ✅' : 'خوش‌آمد خاموش شد ⛔')
      onSaved()
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  return <>
    <div className="welcome-toolbar">
      <button className={`btn ${group.welcome_enabled ? 'success' : 'ghost'}`} disabled={busy}
        onClick={() => void toggleWelcome(!group.welcome_enabled)}>
        {group.welcome_enabled ? '✅ فعال' : '⛔ غیرفعال'} — تغییر
      </button>
      <button className="btn secondary" disabled={busy} onClick={() => void sendTest()}>
        📤 Test Welcome
      </button>
    </div>

    <textarea className="welcome-editor" rows={5} maxLength={3500} value={text}
      onChange={(e) => setText(e.target.value)}
      placeholder={custom ? custom.replace(/<[^>]+>/g, '') : 'متن سفارشی… (خالی = پیش‌فرض Ascend) — HTML مجاز است'} />

    <div className="welcome-preview">
      <small>PREVIEW</small>
      <div dir="rtl" dangerouslySetInnerHTML={{ __html: previewText }} />
    </div>

    <div className="onboard-row">
      <button className="btn primary" disabled={busy || !text.trim()} onClick={() => void saveWelcome()}>ذخیره متن</button>
    </div>
    {toast && <div className={`inline-toast ${toast.kind}`}>{toast.text}</div>}
  </>
}

function MembersPane({ detail }: { detail: GroupDetail | null }) {
  if (!detail) return <ViewSkeleton />
  if (!detail.members.length) return <div className="empty-state">هنوز عضوی ثبت نشده.</div>
  return <table className="admin-table">
    <thead><tr><th>عضو</th><th>وضعیت</th><th>منبع</th><th>miss</th><th>XP</th><th>🔥</th></tr></thead>
    <tbody>
      {detail.members.map((member) => (
        <tr key={member.uid}>
          <td><b>{member.name}</b> <small dir="ltr">{member.uid}</small></td>
          <td><i className={`chip-on ${member.status === 'active' ? '' : 'off'}`}>{member.status}</i></td>
          <td><code className="source-chip">{member.source}</code></td>
          <td dir="ltr">{member.miss_streak}/{member.total_misses}</td>
          <td dir="ltr">{member.xp}</td>
          <td dir="ltr">{member.streak}</td>
        </tr>
      ))}
    </tbody>
  </table>
}

function GroupLeaderboardPane({ detail, recentDays }: { detail: GroupDetail | null; recentDays: GroupDetail['recent_days'] }) {
  const [period, setPeriod] = useState<'today' | 'week' | 'all'>('today')
  if (!detail) return <ViewSkeleton />
  const rows = detail.leaderboard[period] ?? []
  return <>
    <div className="range-tabs">
      {(['today', 'week', 'all'] as const).map((key) => (
        <button key={key} className={period === key ? 'active' : ''}
          onClick={() => setPeriod(key)}>
          {key === 'today' ? 'امروز' : key === 'week' ? 'هفته' : 'کلی'}
        </button>
      ))}
    </div>
    <table className="admin-table">
      <thead><tr><th>#</th><th>عضو</th><th>XP دوره</th><th>🔥</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.rank}>
            <td dir="ltr">{row.rank <= 3 ? ['🥇', '🥈', '🥉'][row.rank - 1] : row.rank}</td>
            <td><b>{row.name}</b></td>
            <td dir="ltr">{row.xp_gained}</td>
            <td dir="ltr">{row.streak}</td>
          </tr>
        ))}
      </tbody>
    </table>
    {recentDays.length > 0 && <>
      <b className="recent-days-title">📅 گزارش‌های اخیر گروه</b>
      <ul className="audit-list">
        {recentDays.map((day) => (
          <li key={day.date}>
            <code dir="ltr">{day.date}</code>
            <span>تحویل‌دهنده: {day.submitted}{day.champion ? ` · 🏆 ${day.champion}` : ''}</span>
          </li>
        ))}
      </ul>
    </>}
  </>
}

/* ---------------- Users ---------------- */

function UsersTab() {
  const [rows, setRows] = useState<AdminUserRow[] | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      getAdminUsers(query).then((r) => setRows(r.users)).catch(() => setRows([]))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [query])

  return <section className="settings-card wide">
    <input className="admin-search" placeholder="جستجوی نام، یوزرنیم یا ایمیل…" value={query}
      onChange={(e) => setQuery(e.target.value)} />
    {!rows ? <ViewSkeleton /> : <table className="admin-table">
      <thead><tr><th>کاربر</th><th>نوع</th><th>ایمیل</th><th>Lv</th><th>XP</th><th>🔥</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td><b>{row.name || '—'}</b> {row.username && <small dir="ltr">@{row.username}</small>}</td>
            <td><i className={`kind-chip ${row.kind}`}>{row.kind === 'email' ? '✉️' : '🟦'}</i></td>
            <td dir="ltr">{row.email ?? '—'}</td>
            <td dir="ltr">{row.level}</td>
            <td dir="ltr">{row.xp}</td>
            <td dir="ltr">{row.streak}</td>
          </tr>
        ))}
      </tbody>
    </table>}
  </section>
}

/* ---------------- Global Features ---------------- */

function FeaturesTab({ role }: { role: AdminSession['role'] }) {
  const [settings, setSettings] = useState<AdminSettings | null>(null)
  const readOnly = role !== 'super_admin'

  useEffect(() => {
    getAdminSettings().then(setSettings).catch(() => setSettings(null))
  }, [])

  if (!settings) return <ViewSkeleton />

  async function toggle(key: string, value: boolean) {
    if (readOnly || !settings) return
    setSettings({ ...settings, global_features: { ...settings.global_features, [key]: value } })
    try { await updateAdminSettings({ [key]: value }) } catch { /* reverted next load */ }
  }

  return <>
    <section className="settings-card">
      <b>🌐 تنظیمات کلی ربات {readOnly && <small>(فقط Super Admin)</small>}</b>
      <div className="feature-toggle-list">
        {GLOBAL_FEATURE_KEYS.map((key) => (
          <label key={key} className="feature-toggle global">
            <span>{FEATURE_LABELS[key]}</span>
            <input type="checkbox" checked={Boolean(settings.global_features[key])}
              onChange={(e) => void toggle(key, e.target.checked)} disabled={readOnly} />
            <i aria-hidden="true" />
          </label>
        ))}
      </div>
      <small className="settings-hint">این کلیدها روی همه گروه‌ها اعمال می‌شوند مگر گروه Override داشته باشد.</small>
    </section>
    <section className="settings-card">
      <b>📨 مقصدهای گزارش</b>
      <p className="settings-p">{settings.report_destinations_count} مقصد از ADMIN_REPORT_DESTINATIONS پیکربندی شده است.</p>
    </section>
  </>
}

/* ---------------- Reports ---------------- */

function ReportsTab({ role }: { role: AdminSession['role'] }) {
  const [reports, setReports] = useState<AdminReportView[] | null>(null)
  const [configured, setConfigured] = useState(0)
  const [toast, setToast] = useState('')

  const load = useCallback(() => {
    getAdminReports().then((r) => { setReports(r.reports); setConfigured(r.destinations_configured) })
      .catch(() => setReports([]))
  }, [])
  useEffect(load, [load])

  async function resend(id: string) {
    try {
      await retryAdminReport(id)
      setToast('برای ارسال مجدد صف شد 🔄')
      load()
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'خطا')
    }
    window.setTimeout(() => setToast(''), 2400)
  }

  async function sendTest() {
    try {
      await sendTestAdminReport()
      setToast('گزارش تست برای همه مقصدها ارسال شد 📤')
      load()
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'خطا')
    }
    window.setTimeout(() => setToast(''), 2600)
  }

  return <section className="settings-card wide">
    <header className="reports-head">
      <b>📨 گزارش‌های مدیریتی <small>({configured} مقصد)</small></b>
      {role === 'super_admin' && (
        <button className="btn secondary" onClick={() => void sendTest()}><Send size={13} /> ارسال گزارش تست</button>
      )}
    </header>
    {toast && <p className="inline-toast ok">{toast}</p>}
    {!reports ? <ViewSkeleton /> : !reports.length ? <div className="empty-state">هنوز گزارشی ساخته نشده.</div> :
      <table className="admin-table">
        <thead><tr><th>گزارش</th><th>زمان</th><th>ارسال</th><th>وضعیت مقصدها</th><th /></tr></thead>
        <tbody>
          {reports.map((report) => (
            <tr key={report.id}>
              <td><b>{report.title}</b><small className="report-kind">{report.kind}</small></td>
              <td dir="ltr">{report.created_at?.slice(0, 16).replace('T', ' ')}</td>
              <td dir="ltr">{report.sent_count}/{Object.keys(report.destinations).length}</td>
              <td>
                {Object.entries(report.destinations).map(([dest, state]) => (
                  <i key={dest} className={`dest-dot ${state.status}`} title={`${dest}: ${state.status}${state.error ? ` — ${state.error}` : ''}`}>
                    {state.status === 'sent' ? '●' : state.status === 'pending' ? '◐' : '○'}
                  </i>
                ))}
                {report.failed_destinations.length > 0 && (
                  <small className="sync-error"> {report.failed_destinations.length} failed</small>
                )}
              </td>
              <td>
                {report.resend_allowed && (
                  <button className="btn ghost retry-btn" onClick={() => void resend(report.id)}>
                    <RefreshCw size={12} /> ارسال مجدد
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>}
  </section>
}

/* ---------------- Announcements ---------------- */

function AnnouncementsTab() {
  const [items, setItems] = useState<AnnouncementStateView[] | null>(null)
  useEffect(() => {
    getAdminAnnouncements().then((r) => setItems(r.announcements)).catch(() => setItems([]))
  }, [])
  if (!items) return <ViewSkeleton />
  return <section className="settings-card wide">
    <b>📢 وضعیت اعلان‌ها</b>
    {items.map((item) => (
      <div key={item.id} className="announcement-row">
        <Globe size={14} />
        <code dir="ltr">{item.id}</code>
        <small>کاربران: {item.sent_users} ارسال / {item.pending_users} در انتظار · گروه‌ها: {item.sent_groups} / {item.pending_groups}</small>
        {item.completed_at ? <i className="chip-on">تکمیل</i> : <i className="chip-soon">در جریان</i>}
      </div>
    ))}
  </section>
}

/* ---------------- Audit ---------------- */

function AuditTab() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  useEffect(() => {
    getAuditLog(150).then((r) => setEntries(r.entries)).catch(() => setEntries([]))
  }, [])
  if (!entries) return <ViewSkeleton />
  return <section className="settings-card wide">
    <b>📜 Audit Log <small>(۱۰۰۰ رویداد اخیر نگه داشته می‌شود)</small></b>
    {!entries.length ? <div className="empty-state">هنوز رویدادی ثبت نشده.</div> :
      <ul className="audit-list">
        {entries.map((entry) => (
          <li key={entry.id}>
            <code dir="ltr">{entry.action}</code>
            <span>{entry.summary}</span>
            <small dir="ltr">{entry.actor === 'system' ? '⚙️ system' : `👤 ${entry.actor.slice(0, 10)}${entry.actor.length > 10 ? '…' : ''}`} · {entry.at.slice(0, 19).replace('T', ' ')}</small>
          </li>
        ))}
      </ul>}
  </section>
}

/* ---------------- Health ---------------- */

function HealthTab() {
  const [health, setHealth] = useState<AdminHealth | null>(null)
  useEffect(() => {
    getAdminHealth().then(setHealth).catch(() => undefined)
  }, [])
  if (!health) return <ViewSkeleton />
  const rows: [string, string][] = [
    ['Bot status', health.bot.started ? '✅ running' : health.bot.configured ? '⛔ stopped' : '❓ not configured'],
    ['Scheduler', health.scheduler.active ? '✅ minute-tick active' : '⛔ inactive'],
    ['Persistence', health.persistence.status === 'ok' ? '✅ ok' : `⚠️ ${health.persistence.integrity}`],
    ['Data size', `${(health.persistence.data_size / 1024).toFixed(0)} KB`],
    ['Users / habits', `${health.persistence.users_count} / ${health.persistence.habits_count}`],
    ['Last save', health.persistence.last_save?.slice(0, 19).replace('T', ' ') ?? '—'],
    ['Last backup', health.last_backup?.slice(0, 19).replace('T', ' ') ?? '—'],
    ['Last failed delivery', health.last_failed_delivery
      ? `${health.last_failed_delivery.destination} — ${health.last_failed_delivery.error}`
      : '—'],
  ]
  return <section className="settings-card wide">
    <b><ShieldCheck size={14} /> System Health</b>
    <ul className="settings-list">
      {rows.map(([key, value]) => (
        <li key={key}><span>{key}</span><b dir="ltr">{value}</b></li>
      ))}
    </ul>
  </section>
}
