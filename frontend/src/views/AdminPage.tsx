import { useCallback, useEffect, useState } from 'react'
import { MagneticButton } from '../components/ui/MagneticButton'
import { NumberStepper } from '../components/ui/NumberStepper'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Select } from '../components/ui/Select'
import { Switch } from '../components/ui/Switch'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import { Modal } from '../components/ui/Modal'
import { EmptyState } from '../components/ui/EmptyState'
import { StatValue } from '../components/ui/StatValue'
import { ErrorState } from '../components/ui/ErrorState'
import {
  Activity as ActivityIcon, BarChart3, Bot, FileText, Gauge, Globe,
  Megaphone, RefreshCw, ScrollText, Send, ShieldCheck, Terminal, Users,
} from 'lucide-react'
import {
  apiErrorMessage,
  getAdminAnalytics, getAdminAnnouncements, getAdminBot, getAdminGroupDetail,
  getAdminGroups, getAdminHealth, getAdminOverview, getAdminReports,
  getAdminSession, getAdminSettings, getAdminUsers, getAuditLog, queueTestWelcome,
  retryAdminReport, sendTestAdminReport, tagEveryone, updateAdminGroup,
  updateAdminSettings,
  type AdminAnalytics, type AdminBot, type AdminGroup, type AdminOverview,
  type AdminReportView, type AdminSession, type AdminSettings, type AdminUserRow,
  type AnnouncementStateView, type AuditEntry, type AdminHealth, type GroupDetail,
} from '../api'
import { percentOf } from '../lib/format'

const TABS = [
  { key: 'overview', label: 'نمای کلی', icon: Gauge },
  { key: 'groups', label: 'گروه‌ها', icon: Users },
  { key: 'users', label: 'کاربران', icon: Users },
  { key: 'features', label: 'قابلیت‌های ربات', icon: Bot },
  { key: 'bot', label: 'مدیریت ربات', icon: Bot },
  { key: 'commands', label: 'فرمان‌ها', icon: Terminal },
  { key: 'analytics', label: 'تحلیل‌ها', icon: BarChart3 },
  { key: 'reports', label: 'گزارش‌ها', icon: FileText },
  { key: 'announcements', label: 'اعلان‌ها', icon: Megaphone },
  { key: 'audit', label: 'گزارش ممیزی', icon: ScrollText },
  { key: 'health', label: 'سلامت سیستم', icon: ActivityIcon },
] as const

type TabKey = typeof TABS[number]['key']

const FEATURE_LABELS: Record<string, string> = {
  tracking: 'Habit Tracking',
  auto_participation: 'Auto Participation',
  checkin: 'Check-in',
  daily_summary: 'Daily Summary',
  leaderboard: 'Leaderboard',
  weekly_challenge: 'Weekly Challenge',
  xp: 'Growth Points',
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
  moderation: 'Moderation',
  goodbye: 'Goodbye Message',
  tag_everyone: 'Tag Everyone',
  tag_mention_new_member: 'Tag New Members',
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

  if (error) return <ErrorState message={apiErrorMessage(error, '')} />
  if (!session) return <PageSkeleton title cards={1} />

  return <div className="page-view">
    <header className="page-header">
      <div>
        <span className="section-label">ADMIN CONTROL CENTER</span>
        <h1>پنل مدیریت <em>Zentra</em></h1>
      </div>
      <i className="chip-on">{session.role === 'super_admin' ? 'SUPER ADMIN' : session.role.toUpperCase()}</i>
    </header>

    <SegmentedControl
      className="admin-tabs"
      value={tab}
      onChange={setTab}
      label="بخش‌های پنل مدیریت"
      options={TABS.map(({ key, label, icon: Icon }) => ({ value: key, label: <><Icon size={14} /> {label}</> }))}
    />

    {tab === 'overview' && <OverviewTab />}
    {tab === 'groups' && <GroupsTab />}
    {tab === 'users' && <UsersTab />}
    {tab === 'features' && <FeaturesTab role={session.role} />}
    {tab === 'bot' && <BotTab />}
    {tab === 'commands' && <CommandsTab />}
    {tab === 'analytics' && <AnalyticsTab />}
    {tab === 'reports' && <ReportsTab role={session.role} />}
    {tab === 'announcements' && <AnnouncementsTab />}
    {tab === 'audit' && <AuditTab />}
    {tab === 'health' && <HealthTab />}
  </div>
}

/* ---------------- Overview ---------------- */

function OverviewTab() {
  const [data, setData] = useState<AdminOverview | null>(null)

  const load = useCallback(() => {
    getAdminOverview().then(setData).catch(() => undefined)
  }, [])
  useEffect(load, [load])

  if (!data) return <PageSkeleton title cards={1} />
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
      <b>وضعیت ربات</b>
      <ul className="settings-list">
        <li><span>Token configured</span><b dir="ltr">{data.bot_status.configured ? 'Yes' : 'No'}</b></li>
        <li><span>Polling started</span><b dir="ltr">{data.bot_status.started ? 'Running' : 'Stopped'}</b></li>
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

  if (!groups) return <PageSkeleton title cards={1} />
  if (!groups.length) return <EmptyState title="هنوز گروهی ثبت نشده. ربات را به یک گروه اضافه کن." />

  return <div className="admin-groups-layout">
    <aside className="admin-group-list">
      {groups.map((group) => (
        <button key={group.id} className={`admin-group-item ${selected?.id === group.id ? 'active' : ''}`}
          onClick={() => setSelected(group)}>
          <b>{group.title || 'بدون عنوان'}</b>
          <small>{group.active ? 'فعال' : 'غیرفعال'} · {group.member_count} عضو</small>
          <small dir="ltr">{group.chat_id}</small>
        </button>
      ))}
    </aside>
    {selected && <GroupEditor key={selected.id} group={selected} onSaved={load} />}
  </div>
}

const GROUP_TABS = [
  { key: 'features', label: 'قابلیت‌ها' },
  { key: 'permissions', label: 'دسترسی‌ها' },
  { key: 'schedule', label: 'زمان‌بندی' },
  { key: 'welcome', label: 'خوش‌آمدگویی' },
  { key: 'members', label: 'اعضا' },
  { key: 'leaderboard', label: 'جدول امتیازات' },
] as const

function GroupEditor({ group, onSaved }: { group: AdminGroup; onSaved: () => void }) {
  const [tab, setTab] = useState<typeof GROUP_TABS[number]['key']>('features')
  const [detail, setDetail] = useState<GroupDetail | null>(null)
  const [tagOpen, setTagOpen] = useState(false)

  useEffect(() => {
    getAdminGroupDetail(group.id).then(setDetail).catch(() => setDetail(null))
  }, [group.id])

  return <section className="admin-group-editor">
    <header className="admin-group-head">
      <div>
        <h2>{group.title || 'بدون عنوان'}</h2>
        <small dir="ltr">{group.chat_id} · {group.timezone} · deadline {group.deadline}</small>
      </div>
      <div className="admin-group-head-actions">
        <button className="btn accent" onClick={() => setTagOpen(true)}>Tag Everyone</button>
        <i className={`chip-on ${group.active ? '' : 'off'}`}>{group.active ? 'فعال' : 'غیرفعال'}</i>
      </div>
    </header>

    <div className="admin-kpis">
      <div><small>اعضای شناخته‌شده</small><b>{group.known_members}</b></div>
      <div><small>شرکت‌کننده امروز</small><b>{group.participants_today}</b></div>
      <div><small>جاافتاده امروز</small><b>{group.missed_today}</b></div>
<div><small>قهرمان آخرین گزارش</small><b><StatValue value={group.champion} empty="تعیین نشده" /></b></div>
<div><small>آخرین خلاصه</small><b dir={group.last_summary_date ? 'ltr' : undefined}><StatValue value={group.last_summary_date} empty="خلاصه‌ای ثبت نشده" /></b></div>
    </div>

    <SegmentedControl
      className="group-tabs"
      value={tab}
      onChange={setTab}
      label="زبانه‌های تنظیمات گروه"
      options={GROUP_TABS.map(({ key, label }) => ({ value: key, label }))}
    />

    {tab === 'features' && <FeaturesPane group={group} busyGuard={onSaved} />}
    {tab === 'permissions' && <PermissionsPane group={group} detail={detail} onSaved={onSaved} />}
    {tab === 'schedule' && <SchedulePane group={group} onSaved={onSaved} />}
    {tab === 'welcome' && <WelcomePane group={group} detail={detail} onSaved={onSaved} />}
    {tab === 'members' && <MembersPane detail={detail} />}
    {tab === 'leaderboard' && <GroupLeaderboardPane detail={detail} recentDays={detail?.recent_days ?? []} />}

    {tagOpen && <TagEveryoneModal chatId={group.chat_id} estimated={group.member_count}
      cooldownSeconds={detail?.tag.cooldown_seconds ?? 300} onClose={() => setTagOpen(false)} onDone={onSaved} />}
  </section>
}

function FeaturesPane({ group, busyGuard }: { group: AdminGroup; busyGuard: () => void }) {
  const [busy, setBusy] = useState(false)
  const { message: toast, showToast, dismiss } = useToast()

  async function patch(payload: Parameters<typeof updateAdminGroup>[1]) {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, payload)
      showToast('ذخیره شد', 2200)
      busyGuard()
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  return <>
    <div className="admin-feature-grid">
      {Object.entries(group.features).map(([key, state]) => (
        <div key={key} className={`feature-toggle ${state.inherited ? '' : 'overridden'}`}
          title={state.inherited ? 'ارث‌بری از Global' : 'Override برای این گروه'}>
          <Switch
            label={<>{FEATURE_LABELS[key] ?? key}{!state.inherited && <em>override</em>}</>}
            checked={state.enabled}
            disabled={busy}
            onChange={(enabled) => void patch({ features: { [key]: enabled } })}
          />
        </div>
      ))}
    </div>
      {toast && <Toast tone="ok" className="inline-toast" message={toast} onDismiss={dismiss} />}
  </>
}

function SchedulePane({ group, onSaved }: { group: AdminGroup; onSaved: () => void }) {
  const [deadline, setDeadline] = useState(group.deadline ?? '23:00')
  const [timezone, setTimezone] = useState(group.timezone ?? 'Asia/Tehran')
  const [deleteSeconds, setDeleteSeconds] = useState(group.auto_delete_seconds)
  const [reminders, setReminders] = useState('60')
  const [summaryHour, setSummaryHour] = useState('23:55')
  const [busy, setBusy] = useState(false)
  const { message: toast, showToast, dismiss } = useToast()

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
      showToast('زمان‌بندی ذخیره شد', 2200)
      onSaved()
    } catch (e) {
      showToast(apiErrorMessage(e, 'خطا'))
    } finally { setBusy(false) }
  }

  return <>
    <div className="admin-schedule-row">
      <label className="field">
        <span>ساعت Deadline</span>
        <input type="time" value={deadline} onChange={(e) => setDeadline(e.target.value)} dir="ltr" />
      </label>
      <div className="field">
        <span>Timezone</span>
        <Select value={timezone} onChange={setTimezone}
          options={['Asia/Tehran', 'UTC', 'Europe/Berlin', 'Asia/Dubai'].map((tz) => ({ value: tz, label: tz }))} />
      </div>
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
        <NumberStepper value={deleteSeconds} min={10} max={86400} label="زمان حذف خودکار" onChange={(next) => setDeleteSeconds(typeof next === 'number' ? next : 10)} />
      </label>
      <button className="btn primary" disabled={busy} onClick={() => void save()}>ذخیره زمان‌بندی</button>
    </div>
      {toast && <Toast tone="ok" className="inline-toast" message={toast} onDismiss={dismiss} />}
  </>
}

function WelcomePane({ group, detail, onSaved }: { group: AdminGroup; detail: GroupDetail | null; onSaved: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const { message: toast, tone, showToast, dismiss } = useToast()
  const custom = detail?.welcome.custom_text
  // The stored text is server-escaped; mirror that for the live preview so
  // what you see is exactly what the group will receive.
  const previewText = escapeHtml(text.trim()) || custom || 'به Ascend خوش اومدی، <b>دوست عزیز</b>! …'

  function flash(kind: 'ok' | 'err', message: string) {
    showToast(message, 3000, kind === 'err' ? 'error' : 'ok')
  }

  async function saveWelcome() {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, { welcome_text: text })
      flash('ok', 'متن خوش‌آمد ذخیره شد')
      onSaved()
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  async function sendTest() {
    setBusy(true)
    try {
      await queueTestWelcome(group.id)
      flash('ok', 'پیام تست در صف ارسال به گروه قرار گرفت (تا یک دقیقه)')
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  async function toggleWelcome(enabled: boolean) {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, { welcome_enabled: enabled })
      flash('ok', enabled ? 'خوش‌آمد روشن شد' : 'خوش‌آمد خاموش شد')
      onSaved()
    } catch (e) {
      flash('err', e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  return <>
    <div className="welcome-toolbar">
      <button className={`btn ${group.welcome_enabled ? 'success' : 'ghost'}`} disabled={busy}
        onClick={() => void toggleWelcome(!group.welcome_enabled)}>
        {group.welcome_enabled ? 'فعال' : 'غیرفعال'} — تغییر
      </button>
      <button className="btn secondary" disabled={busy} onClick={() => void sendTest()}>
        Test Welcome
      </button>
    </div>

    <textarea className="welcome-editor" rows={5} maxLength={3500} value={text}
      onChange={(e) => setText(e.target.value)} aria-label="متن پیام خوش‌آمد"
      placeholder={custom ? custom.replace(/<[^>]+>/g, '') : 'متن سفارشی… (خالی = پیش‌فرض Ascend) — HTML مجاز است'} />

    <div className="welcome-preview">
      <small>PREVIEW</small>
      <div dir="rtl" dangerouslySetInnerHTML={{ __html: previewText }} />
    </div>

    <div className="onboard-row">
      <button className="btn primary" disabled={busy || !text.trim()} onClick={() => void saveWelcome()}>ذخیره متن</button>
    </div>
    {toast && <Toast tone={tone} className="inline-toast" message={toast} onDismiss={dismiss} />}
  </>
}

function MembersPane({ detail }: { detail: GroupDetail | null }) {
  if (!detail) return <PageSkeleton title cards={1} />
  if (!detail.members.length) return <EmptyState title="هنوز عضوی ثبت نشده." />
  return <table className="admin-table">
    <thead><tr><th>عضو</th><th>وضعیت</th><th>منبع</th><th>miss</th><th>امتیاز</th><th>Streak</th></tr></thead>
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
  if (!detail) return <PageSkeleton title cards={1} />
  const rows = detail.leaderboard[period] ?? []
  return <>
    <SegmentedControl
      value={period}
      onChange={setPeriod}
      label="Leaderboard period"
      options={[
        { value: 'today', label: 'امروز' },
        { value: 'week', label: 'هفته' },
        { value: 'all', label: 'کلی' },
      ]}
    />
    <table className="admin-table">
      <thead><tr><th>#</th><th>عضو</th><th>امتیاز دوره</th><th>Streak</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.rank}>
            <td dir="ltr">{row.rank <= 3 ? ['#1', '#2', '#3'][row.rank - 1] : row.rank}</td>
            <td><b>{row.name}</b></td>
            <td dir="ltr">{row.xp_gained}</td>
            <td dir="ltr">{row.streak}</td>
          </tr>
        ))}
      </tbody>
    </table>
    {recentDays.length > 0 && <>
      <b className="recent-days-title">گزارش‌های اخیر گروه</b>
      <ul className="audit-list">
        {recentDays.map((day) => (
          <li key={day.date}>
            <code dir="ltr">{day.date}</code>
            <span>تحویل‌دهنده: {day.submitted}{day.champion ? ` · ${day.champion}` : ''}</span>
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
      aria-label="جستجوی کاربران" onChange={(e) => setQuery(e.target.value)} />
    {!rows ? <PageSkeleton title cards={1} /> : <table className="admin-table">
      <thead><tr><th>کاربر</th><th>نوع</th><th>ایمیل</th><th>Lv</th><th>امتیاز</th><th>Streak</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td><b><StatValue value={row.name} empty="بدون نام" /></b> {row.username && <small dir="ltr">@{row.username}</small>}</td>
            <td><i className={`kind-chip ${row.kind}`}>{row.kind === 'email' ? 'Email' : 'Telegram'}</i></td>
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

  if (!settings) return <PageSkeleton title cards={1} />

  async function toggle(key: string, value: boolean) {
    if (readOnly || !settings) return
    setSettings({ ...settings, global_features: { ...settings.global_features, [key]: value } })
    try { await updateAdminSettings({ [key]: value }) } catch { /* reverted next load */ }
  }

  return <>
    <section className="settings-card">
      <b>تنظیمات کلی ربات {readOnly && <small>(فقط Super Admin)</small>}</b>
      <div className="feature-toggle-list">
        {GLOBAL_FEATURE_KEYS.map((key) => (
          <div key={key} className="feature-toggle global">
            <Switch label={FEATURE_LABELS[key]} checked={Boolean(settings.global_features[key])} disabled={readOnly}
              onChange={(checked) => void toggle(key, checked)} />
          </div>
        ))}
      </div>
      <small className="settings-hint">این کلیدها روی همه گروه‌ها اعمال می‌شوند مگر گروه Override داشته باشد.</small>
    </section>
    <section className="settings-card">
      <b>مقصدهای گزارش</b>
      <p className="settings-p">{settings.report_destinations_count} مقصد از ADMIN_REPORT_DESTINATIONS پیکربندی شده است.</p>
    </section>
  </>
}

/* ---------------- Reports ---------------- */

function ReportsTab({ role }: { role: AdminSession['role'] }) {
  const [reports, setReports] = useState<AdminReportView[] | null>(null)
  const [configured, setConfigured] = useState(0)
  const { message: toast, showToast, dismiss } = useToast()

  const load = useCallback(() => {
    getAdminReports().then((r) => { setReports(r.reports); setConfigured(r.destinations_configured) })
      .catch(() => setReports([]))
  }, [])
  useEffect(load, [load])

  async function resend(id: string) {
    try {
      await retryAdminReport(id)
      showToast('برای ارسال مجدد صف شد')
      load()
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'خطا')
    }
  }

  async function sendTest() {
    try {
      await sendTestAdminReport()
      showToast('گزارش تست برای همه مقصدها ارسال شد')
      load()
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'خطا')
    }
  }

  return <section className="settings-card wide">
    <header className="reports-head">
      <b>گزارش‌های مدیریتی <small>({configured} مقصد)</small></b>
      {role === 'super_admin' && (
        <button className="btn secondary" onClick={() => void sendTest()}><Send size={14} /> ارسال گزارش تست</button>
      )}
    </header>
      {toast && <Toast tone="ok" className="inline-toast" message={toast} onDismiss={dismiss} />}
    {!reports ? <PageSkeleton title cards={1} /> : !reports.length ? <EmptyState title="هنوز گزارشی ساخته نشده." /> :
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
                    <RefreshCw size={14} /> ارسال مجدد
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
  if (!items) return <PageSkeleton title cards={1} />
  return <section className="settings-card wide">
    <b>وضعیت اعلان‌ها</b>
    {items.map((item) => (
      <div key={item.id} className="announcement-row">
        <Globe size={14} />
        <code dir="ltr">{item.id}</code>
        <small>کاربران: {item.sent_users} ارسال / {item.pending_users} در انتظار · گروه‌ها: <bdi dir="ltr">{item.sent_groups} / {item.pending_groups}</bdi></small>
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
  if (!entries) return <PageSkeleton title cards={1} />
  return <section className="settings-card wide">
    <b>گزارش ممیزی <small>(1000 رویداد اخیر نگه داشته می‌شود)</small></b>
    {!entries.length ? <EmptyState title="هنوز رویدادی ثبت نشده." /> :
      <ul className="audit-list">
        {entries.map((entry) => (
          <li key={entry.id}>
            <code dir="ltr">{entry.action}</code>
            <span>{entry.summary}</span>
            <small dir="ltr">{entry.actor === 'system' ? 'system' : entry.actor.slice(0, 10)}{entry.actor.length > 10 ? '…' : ''} · {entry.at.slice(0, 19).replace('T', ' ')}</small>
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
  if (!health) return <PageSkeleton title cards={1} />
  const rows: [string, string][] = [
    ['Bot status', health.bot.started ? 'Running' : health.bot.configured ? 'Stopped' : 'Not configured'],
    ['Scheduler', health.scheduler.active ? 'Minute-tick active' : 'Inactive'],
    ['Persistence', health.persistence.status === 'ok' ? 'Ok' : health.persistence.integrity],
    ['Data size', `${(health.persistence.data_size / 1024).toFixed(0)} KB`],
    ['Users / habits', `${health.persistence.users_count} / ${health.persistence.habits_count}`],
    ['Last save', health.persistence.last_save?.slice(0, 19).replace('T', ' ') ?? '—'],
    ['Last backup', health.last_backup?.slice(0, 19).replace('T', ' ') ?? '—'],
    ['Last failed delivery', health.last_failed_delivery
      ? `${health.last_failed_delivery.destination} — ${health.last_failed_delivery.error}`
      : '—'],
  ]
  return <section className="settings-card wide">
    <b><ShieldCheck size={14} /> سلامت سیستم</b>
    <ul className="settings-list">
      {rows.map(([key, value]) => (
        <li key={key}><span>{key}</span><b dir="ltr">{value}</b></li>
      ))}
    </ul>
  </section>
}

/* ---------------- Group Permissions (Moderation / Goodbye / Tag) ---------------- */

type ModToggleKey = 'spam' | 'flood' | 'link_filter' | 'mention_spam' | 'caps_spam' | 'repeated' | 'cleanup' | 'auto_warn'

const MOD_TOGGLES: [ModToggleKey, string][] = [
  ['link_filter', 'فیلتر لینک'],
  ['caps_spam', 'اسپم حروف بزرگ'],
  ['mention_spam', 'منشن اسپم'],
  ['repeated', 'پیام تکراری'],
  ['flood', 'فلاد (پیام پشت سر هم)'],
  ['cleanup', 'پاکسازی خودکار'],
  ['auto_warn', 'اخطار خودکار'],
]

function PermissionsPane({ group, detail, onSaved }: { group: AdminGroup; detail: GroupDetail | null; onSaved: () => void }) {
  const [m, setM] = useState(detail?.moderation)
  const [g, setG] = useState(detail?.goodbye)
  const [tag, setTag] = useState(detail?.tag)
  const [busy, setBusy] = useState(false)
  const { message: toast, tone, showToast, dismiss } = useToast()

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (detail) { setM(detail.moderation); setG(detail.goodbye); setTag(detail.tag) }
  }, [detail])

  if (!detail || !m || !g || !tag) return <PageSkeleton title cards={1} />

  function flash(kind: 'ok' | 'err', text: string) {
    showToast(text, 3000, kind === 'err' ? 'error' : 'ok')
  }

  async function save() {
    setBusy(true)
    try {
      await updateAdminGroup(group.id, {
        moderation: m as unknown as Record<string, unknown>,
        goodbye_enabled: g!.enabled,
        goodbye_text: g!.text ?? '',
        goodbye_auto_delete: g!.auto_delete,
        goodbye_delete_after_seconds: g!.delete_after_seconds,
        tag_mention_new_member: tag!.mention_new_member,
        tag_delete_after_seconds: tag!.delete_after_seconds,
      })
      flash('ok', 'تنظیمات دسترسی ذخیره شد')
      onSaved()
    } catch (e) {
      flash('err', apiErrorMessage(e, 'خطا'))
    } finally { setBusy(false) }
  }

  return <>
    <section className="settings-card">
      <b>Moderation</b>
      <div className="feature-toggle"><Switch label="فعال‌سازی نظارت خودکار" checked={m.enabled} disabled={busy}
        onChange={(enabled) => setM({ ...m, enabled })} /></div>
      {m.enabled && <>
        <div className="admin-schedule-row">
          <div className="field"><span>عملکرد</span>
            <Select value={m.action} onChange={(action) => setM({ ...m, action })}
              options={[{ value: 'warn', label: 'اخطار' }, { value: 'delete', label: 'حذف' }, { value: 'mute', label: 'ساکت کردن' }]} /></div>
          <label className="field"><span>آستانه (پیام)</span>
            <NumberStepper value={m.threshold} min={1} label="آستانه پیام" onChange={(next) => setM({ ...m, threshold: typeof next === 'number' ? next : 1 })} /></label>
          <label className="field"><span>پنجره (ثانیه)</span>
            <NumberStepper value={m.window} min={1} label="پنجره زمانی" onChange={(next) => setM({ ...m, window: typeof next === 'number' ? next : 1 })} /></label>
        </div>
        <div className="admin-feature-grid">
          {MOD_TOGGLES.map(([key, label]) => (
            <div key={key} className="feature-toggle"><Switch label={label} checked={m[key]} disabled={busy}
              onChange={(checked) => setM({ ...m, [key]: checked })} /></div>
          ))}
        </div>
      </>}
    </section>

    <section className="settings-card">
      <b>Goodbye</b>
      <div className="feature-toggle"><Switch label="فعال‌سازی پیام خداحافظی" checked={g.enabled} disabled={busy}
        onChange={(enabled) => setG({ ...g, enabled })} /></div>
      {g.enabled && <>
        <textarea className="welcome-editor" rows={3} maxLength={3500} value={g.text ?? ''}
          onChange={(e) => setG({ ...g, text: e.target.value })} placeholder="متن خداحافظی — متغیرهای {name} و {first} پشتیبانی می‌شوند" />
        <div className="feature-toggle"><Switch label="حذف خودکار پیام" checked={g.auto_delete} disabled={busy}
          onChange={(auto_delete) => setG({ ...g, auto_delete })} /></div>
        {g.auto_delete && <label className="field"><span>حذف بعد از (ثانیه)</span>
          <NumberStepper value={g.delete_after_seconds} min={10} label="زمان حذف پیام خداحافظی" onChange={(next) => setG({ ...g, delete_after_seconds: typeof next === 'number' ? next : 10 })} /></label>}
      </>}
    </section>

    <section className="settings-card">
      <b>Tag Everyone</b>
      <div className="feature-toggle"><Switch label="منشن خودکار عضو جدید در خوش‌آمدگویی" checked={tag.mention_new_member} disabled={busy}
        onChange={(mention_new_member) => setTag({ ...tag, mention_new_member })} /></div>
      <label className="field"><span>حذف خودکار منشن‌ها (ثانیه)</span>
        <NumberStepper value={tag.delete_after_seconds} min={10} label="زمان حذف منشن" onChange={(next) => setTag({ ...tag, delete_after_seconds: typeof next === 'number' ? next : 10 })} /></label>
    </section>

    <div className="onboard-row">
      <button className="btn primary" disabled={busy} onClick={() => void save()}>ذخیره تنظیمات</button>
    </div>
    {toast && <Toast tone={tone} className="inline-toast" message={toast} onDismiss={dismiss} />}
  </>
}

function TagEveryoneModal({ chatId, estimated, cooldownSeconds, onClose, onDone }: {
  chatId: string; estimated: number; cooldownSeconds: number; onClose: () => void; onDone: () => void
}) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ queued: boolean; estimated_members: number; messages: number } | null>(null)
  const [err, setErr] = useState('')

  async function send() {
    setBusy(true); setErr('')
    try {
      const r = await tagEveryone(chatId, message)
      setResult(r); onDone()
    } catch (e) {
      setErr(apiErrorMessage(e, 'خطا'))
    } finally { setBusy(false) }
  }

  return <Modal
    open
    onClose={onClose}
    title="منشن همه اعضا"
    footer={<>
      <button className="btn ghost" onClick={onClose}>بستن</button>
      <MagneticButton className="btn primary" disabled={busy || !!result} onClick={() => void send()}>ارسال منشن</MagneticButton>
    </>}
  >
    <div className="modal-mark"><Megaphone size={18} /></div>
    <span className="section-label">TAG EVERYONE</span>
    <p>پیام به <b dir="ltr">{estimated}</b> عضو شناخته‌شده ارسال می‌شود. فاصله مجاز بین ارسال‌ها: <b dir="ltr">{cooldownSeconds}s</b>.</p>
    <textarea rows={4} maxLength={3500} value={message} onChange={(e) => setMessage(e.target.value)}
      aria-label="متن پیام گروهی" placeholder="پیام اختیاری برای گروه…" />
    {result && <Toast tone="ok" className="inline-toast" message={<>
              در صف قرار گرفت · {result.estimated_members} عضو · {result.messages} پیام
            </>} />}
    {err && <Toast tone="error" className="inline-toast" message={err} />}
  </Modal>
}

/* ---------------- Bot Live ---------------- */

function BotTab() {
  const [bot, setBot] = useState<AdminBot | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const load = () => {
    setRefreshing(true)
    return getAdminBot().then(setBot).catch(() => setBot(null)).finally(() => setRefreshing(false))
  }
  useEffect(() => {
    let alive = true
    getAdminBot().then((next) => { if (alive) setBot(next) }).catch(() => { if (alive) setBot(null) })
    return () => { alive = false }
  }, [])
  if (!bot) return <PageSkeleton title cards={1} />

  const live = bot.bot_started
  const identity: { label: string; value: number | string; dir?: boolean }[] = [
    { label: 'Bot Username', value: bot.username ? `@${bot.username}` : '—', dir: true },
    { label: 'Connected Groups', value: bot.connected_groups },
    { label: 'Uptime', value: bot.uptime_seconds != null ? `${Math.floor(bot.uptime_seconds / 3600)}h` : '—', dir: true },
  ]
  const activity: { label: string; value: number | string }[] = [
    { label: 'Active Users Today', value: bot.active_users_today },
    { label: 'Messages Processed', value: bot.messages_processed },
    { label: 'Commands Processed', value: bot.commands_processed },
    { label: 'Today Completions', value: bot.today_completions },
    { label: 'Today Group Submissions', value: bot.today_group_submissions },
  ]
  return (
    <section className="bot-live">
      <header className="bot-live-head">
        <div className={`bot-status-pill ${live ? 'on' : 'off'}`}>
          <span className="dot" /> {live ? 'Online' : 'Offline'}
        </div>
        <button className="btn ghost icon" onClick={() => void load()} disabled={refreshing} aria-label="Refresh">
          {refreshing ? '…' : '⟳'}
        </button>
      </header>

      <section className="settings-card">
        <b>Bot Identity</b>
        <div className="admin-stat-grid">
          {identity.map((s) => (
            <div key={s.label} className="stat-chip"><div><small>{s.label}</small><b dir={s.dir ? 'ltr' : undefined}>{s.value}</b></div></div>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <b>Activity</b>
        <div className="admin-stat-grid">
          {activity.map((s) => (
            <div key={s.label} className="stat-chip"><div><small>{s.label}</small><b dir="ltr">{s.value}</b></div></div>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <b>Health</b>
        <div className="admin-stat-grid">
          <div className={`stat-chip ${bot.errors > 0 ? 'alert' : ''}`}>
            <div><small>Errors</small><b dir="ltr">{bot.errors}</b></div>
          </div>
        </div>
      </section>
    </section>
  )
}

/* ---------------- Commands ---------------- */

const USER_COMMANDS: [string, string][] = [
  ['start', 'شروع و اتصال حساب'],
  ['menu', 'منوی اصلی'],
  ['today', 'عادت‌های امروز'],
  ['stats', 'آمار من'],
  ['leaderboard', 'جدول رده‌بندی'],
  ['report', 'گزارش روزانه'],
  ['invite', 'دعوت دوستان'],
  ['help', 'راهنما'],
]
const ADMIN_COMMANDS: [string, string][] = [
  ['admin', 'پنل مدیریت (فقط ادمین گروه)'],
  ['tag', 'منشن همه اعضا'],
  ['moderation', 'تنظیم نظارت خودکار'],
  ['welcome', 'تنظیم خوش‌آمدگویی'],
  ['reports', 'گزارش‌های مدیریتی'],
]

function CommandsTab() {
  return <>
    <section className="settings-card"><b>دستورات کاربر</b>
      <ul className="cmd-list">
        {USER_COMMANDS.map(([c, d]) => <li key={c}><code dir="ltr">/{c}</code><span>{d}</span></li>)}
      </ul></section>
    <section className="settings-card"><b>دستورات ادمین (فقط ادمین گروه)</b>
      <ul className="cmd-list">
        {ADMIN_COMMANDS.map(([c, d]) => <li key={c}><code dir="ltr">/{c}</code><span>{d}</span></li>)}
      </ul></section>
  </>
}

/* ---------------- Analytics ---------------- */

function AnalyticsTab() {
  const [a, setA] = useState<AdminAnalytics | null>(null)
  useEffect(() => { getAdminAnalytics().then(setA).catch(() => setA(null)) }, [])
  if (!a) return <PageSkeleton title cards={1} />
  const maxGroup = Math.max(1, ...a.top_groups.map((g) => g.submissions_today))
  const maxUser = Math.max(1, ...a.top_users.map((u) => u.xp))
  const kpis = [
    { label: 'Active Users Today', value: a.today_active_users },
    { label: 'New Users', value: a.new_users },
    { label: 'Completions Today', value: a.completions_today },
    { label: 'Growth Points Today', value: a.xp_today },
    { label: 'Active Groups', value: `${a.active_groups}/${a.total_groups}` },
    { label: 'Moderation Events', value: a.moderation_events },
    { label: 'Welcome Messages', value: a.welcome_messages },
    { label: 'Tag Operations', value: a.tag_operations },
  ]
  return <>
    <section className="admin-stat-grid">
      {kpis.map((k) => <div key={k.label} className="stat-chip"><div><small>{k.label}</small><b dir="ltr">{k.value}</b></div></div>)}
    </section>
    <section className="settings-card"><b>پرتلاش‌ترین گروه‌ها</b>
      {a.top_groups.length === 0 ? <EmptyState title="داده‌ای نیست." /> :
        <div className="bar-list">
          {a.top_groups.map((g) => (
            <div key={g.id} className="bar-row">
              <span className="bar-label">{g.title || g.id}</span>
              <ProgressBar className="bar-row-track" value={percentOf(g.submissions_today, maxGroup)} />
              <b dir="ltr">{g.submissions_today}</b>
            </div>
          ))}
        </div>}
    </section>
    <section className="settings-card"><b>برترین کاربران (امتیاز رشد)</b>
      {a.top_users.length === 0 ? <EmptyState title="داده‌ای نیست." /> :
        <div className="bar-list">
          {a.top_users.map((u) => (
            <div key={u.uid} className="bar-row">
              <span className="bar-label">{u.name}</span>
              <ProgressBar className="bar-row-track alt" value={percentOf(u.xp, maxUser)} />
              <b dir="ltr">{u.xp}</b>
            </div>
          ))}
        </div>}
    </section>
  </>
}
