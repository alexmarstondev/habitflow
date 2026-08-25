import { Suspense, lazy, useCallback, useEffect, useState, type FormEvent } from 'react'
import { Bell, Check, Command, Plus, RefreshCw, Search, X, Zap } from 'lucide-react'
import {
  createHabit, getDashboard, getSession, logout,
  toggleHabit, type ApiError, type DashboardResponse,
} from './api'
import { Sidebar, MOBILE_NAV, type View } from './shell/Sidebar'
import { NotificationCenter, CommandPalette } from './shell/CommandCenter'
import { getTelegramWebApp } from './lib/telegram'
import './App.css'

type TelegramStatus = 'connecting' | 'inside' | 'outside'
const TELEGRAM_AUTH_ERROR = 'اتصال به حساب تلگرام انجام نشد. لطفاً صفحه را از داخل ربات HabitFlow باز کنید.'

const Dashboard = lazy(() => import('./views/Dashboard'))
const HabitsToday = lazy(() => import('./views/Habits'))
const ActivityPage = lazy(() => import('./views/ActivityPage'))
const AnalyticsPage = lazy(() => import('./views/AnalyticsPage'))
const GoalsPage = lazy(() => import('./views/GoalsPage'))
const FocusPage = lazy(() => import('./views/FocusPage'))
const ChallengesPage = lazy(() => import('./views/ChallengesPage'))
const AchievementsPage = lazy(() => import('./views/AchievementsPage'))
const ConnectionsPage = lazy(() => import('./views/ConnectionsPage'))
const GroupsView = lazy(() => import('./views/Groups').then((m) => ({ default: m.GroupsView })))
const CalendarPage = lazy(() => import('./views/CalendarPage'))
const ProfileView = lazy(() => import('./views/Profile').then((m) => ({ default: m.ProfileView })))
const SettingsPage = lazy(() => import('./views/SettingsPage'))

function ViewSkeleton() {
  return <div className="skeleton-view" aria-busy="true">
    <div className="skel skel-title" /><div className="skel skel-card" />
    <div className="skel-row"><div className="skel skel-tile" /><div className="skel skel-tile" /><div className="skel skel-tile" /></div>
    <div className="skel skel-card tall" />
  </div>
}

function App() {
  const [view, setView] = useState<View>('dashboard')
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus>('connecting')
  const [browserAuth, setBrowserAuth] = useState<'checking' | 'authenticated' | 'unauthenticated'>('checking')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem('hf_sidebar_collapsed') === '1',
  )

  // ---- Telegram WebApp detection (unchanged contract) ----
  useEffect(() => {
    let attempts = 0
    const checkTelegram = () => {
      const webApp = getTelegramWebApp()
      if (!webApp) {
        attempts += 1
        if (attempts >= 40) { setTelegramStatus('outside'); setBrowserAuth('checking') }
        return
      }
      try { webApp.ready?.(); webApp.expand?.() } catch { /* non-fatal */ }
      setTelegramStatus(webApp.initData ? 'inside' : (attempts >= 50 ? 'outside' : 'connecting'))
    }
    checkTelegram()
    const timer = window.setInterval(checkTelegram, 120)
    return () => window.clearInterval(timer)
  }, [])

  const refreshUnread = useCallback(() => {
    void import('./api').then(({ getNotifications }) =>
      getNotifications().then((n) => setUnread(n.unread)).catch(() => undefined),
    )
  }, [])
  useEffect(() => { if (!telegramStatus.includes('connect')) refreshUnread() }, [view, refreshUnread, telegramStatus])

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const data = await getDashboard()
      setDashboard(data)
    } catch (loadError) {
      const apiError = loadError as ApiError
      if (apiError.status === 401 && telegramStatus === 'inside') {
        setError(TELEGRAM_AUTH_ERROR)
      } else if (apiError.code !== 'auth') {
        setError(apiError.code === 'network'
          ? 'نتوانستیم به HabitFlow وصل شویم.'
          : 'بارگذاری داشبورد ناموفق بود.')
      }
    } finally { setLoading(false) }
  }, [telegramStatus])

  useEffect(() => {
    if (telegramStatus === 'inside' && !dashboard) { void load(); return }
    if (telegramStatus === 'outside' && browserAuth === 'checking' && !dashboard) {
      void getSession()
        .then(() => { setBrowserAuth('authenticated'); void load() })
        .catch(() => setBrowserAuth('unauthenticated'))
    }
  }, [telegramStatus, browserAuth, dashboard, load])

  // ---- global shortcuts ----
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(true) }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleSidebar() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function toggleSidebar() {
    setSidebarCollapsed((c) => {
      localStorage.setItem('hf_sidebar_collapsed', c ? '0' : '1')
      return !c
    })
  }

  async function changeHabit(id: string) {
    if (!dashboard) return
    try { await toggleHabit(id, dashboard.today); void load() } catch { setError('تغییر وضعیت عادت انجام نشد.') }
  }

  async function addHabit(name: string) {
    await createHabit(name)
    setAddOpen(false)
    await load()
  }

  async function toggleFirstPendingHabit() {
    if (!dashboard) return
    const pending = dashboard.habits.find((h) => !h.completed)
    if (pending) await changeHabit(pending.id)
  }

  // ---- auth gates (unchanged semantics) ----
  if (telegramStatus === 'connecting') return <main className="loading-screen"><div className="loading-seal"><Zap size={22} /></div><span>در حال اتصال…</span><div className="loading-bar" /></main>
  if (telegramStatus === 'outside') {
    if (browserAuth === 'checking') return <main className="loading-screen"><div className="loading-seal"><Command size={22} /></div><span>در حال بررسی نشست</span><div className="loading-bar" /></main>
    if (browserAuth === 'unauthenticated') return import.meta.env.DEV
      ? <DevLogin onDone={() => { setBrowserAuth('authenticated'); void load() }} />
      : <main className="auth-screen" dir="rtl">
          <div className="auth-orbit"><Zap size={28} /></div>
          <span className="section-label">PERSONAL GROWTH OS</span>
          <h1>HabitFlow</h1>
          <p>برای همگام‌سازی با حساب تلگرام، از دکمه Mini App داخل ربات وارد شوید.</p>
          <a className="test-login-form" style={{ textDecoration: 'none' }} href="https://t.me/Streak_counteralbot" target="_blank" rel="noreferrer">
            <button type="button">باز کردن ربات در تلگرام</button>
          </a>
        </main>
    // authenticated session falls through to the full OS shell
  }
  if (error && telegramStatus === 'inside' && !dashboard) return <main className="auth-screen" dir="rtl">
    <div className="auth-orbit"><RefreshCw size={26} /></div>
    <span className="section-label">CONNECTION FAILED</span>
    <h1>اتصال برقرار نشد</h1>
    <p>{error}</p>
    <div className="test-login-form">
      <button onClick={() => { setDashboard(null); void load() }}>تلاش دوباره</button>
    </div>
  </main>

  const currentView = () => {
    switch (view) {
      case 'dashboard': return <Dashboard onNavigate={(v) => setView(v)} data={dashboard} loading={loading} unread={unread} />
      case 'habits': return <HabitsToday />
      case 'activity': return <ActivityPage />
      case 'analytics': return <AnalyticsPage />
      case 'goals': return <GoalsPage />
      case 'focus': return <FocusPage />
      case 'challenges': return <ChallengesPage />
      case 'achievements': return <AchievementsPage />
      case 'connections': return <ConnectionsPage />
      case 'groups': return <GroupsView />
      case 'calendar': return <CalendarPage />
      case 'profile': return <ProfileView />
      case 'settings': return <SettingsPage collapsed={sidebarCollapsed} onCollapseChange={(v) => { setSidebarCollapsed(v); localStorage.setItem('hf_sidebar_collapsed', v ? '1' : '0') }} />
    }
  }

  return <div className={`os-shell ${sidebarCollapsed ? 'side-collapsed' : ''}`} dir="rtl">
    <Sidebar view={view} onNavigate={setView} collapsed={sidebarCollapsed}
      onToggleCollapse={toggleSidebar} />

    <div className="os-main">
      <header className="topbar os-topbar">
        <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
          <Search size={15} /> <span>جستجوی سریع…</span> <kbd>Ctrl K</kbd>
        </button>
        <div className="top-actions">
          <button className="icon-btn" aria-label="اعلان‌ها" onClick={() => { setNotifOpen((o) => !o); refreshUnread() }}>
            <Bell size={17} />
            {unread > 0 && <i className="badge-dot">{unread}</i>}
          </button>
          <button className="icon-btn accent-btn" aria-label="افزودن عادت" onClick={() => setAddOpen(true)}>
            <Plus size={17} />
          </button>
          <button className="logout-button" onClick={() => { void logout().then(() => window.location.reload()) }}>خروج</button>
        </div>
        <NotificationCenter open={notifOpen} onClose={() => setNotifOpen(false)} />
      </header>

      {error && <button className="error-banner" onClick={() => setError('')}><span>{error}</span><X size={15} /></button>}

      <main className="os-content">
        <Suspense fallback={<ViewSkeleton />}>{currentView()}</Suspense>
      </main>
    </div>

    <nav className="bottom-nav mobile-only">
      {MOBILE_NAV.map(({ view: key, icon: Icon, label }) => (
        <button key={key} className={view === key ? 'active' : ''} onClick={() => setView(key)}>
          <Icon size={18} strokeWidth={1.6} /><span>{label}</span>
        </button>
      ))}
    </nav>

    <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)}
      onNavigate={setView} onAddHabit={() => setAddOpen(true)}
      onStartFocus={() => setView('focus')}
      onToggleFirstPendingHabit={() => void toggleFirstPendingHabit()} />

    {addOpen && <AddHabitModal onClose={() => setAddOpen(false)} onSubmit={addHabit} />}
  </div>
}

function DevLogin({ onDone }: { onDone: () => void }) {
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!identifier.trim() || busy) return
    const { testLogin } = await import('./api')
    try { await testLogin(identifier.trim()); onDone() } finally { setBusy(false) }
  }
  return <main className="auth-screen" dir="rtl">
    <div className="auth-orbit"><Command size={28} /></div>
    <span className="section-label">DEV LOGIN</span>
    <h1>ورود آزمایشی</h1>
    <form className="test-login-form" onSubmit={submit}>
      <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} maxLength={64} autoFocus placeholder="arsham" />
      <button type="submit" disabled={busy || !identifier.trim()}>{busy ? '...' : 'ورود'}</button>
    </form>
  </main>
}

function AddHabitModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() { if (!name.trim() || busy) return; setBusy(true); try { await onSubmit(name.trim()) } finally { setBusy(false) } }
  return <div className="modal-backdrop" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>
    <div className="modal-mark"><Plus size={18} /></div>
    <span className="section-label">NEW HABIT</span>
    <h2>عادت جدید</h2>
    <p>یک عادت کوچک انتخاب کن؛ استمرار بقیه‌اش با خودت است.</p>
    <input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') void submit() }} placeholder="مثلاً مطالعهٔ ۱۰ دقیقه‌ای" />
    <button disabled={busy || !name.trim()} onClick={() => void submit()}>{busy ? 'در حال ذخیره…' : 'افزودن'} <Check size={16} /></button>
  </div></div>
}

export default App
