import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Bell, Check, Command, Ellipsis, Palette, RefreshCw, Search, X } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import {
  apiErrorMessage,
  createHabit, getAdminSession, getDashboard, getMe, getSession, guestLogin, isQueuedOffline, logout,
  toggleHabit, type ApiError, type DashboardResponse,
} from './api'
import { Sidebar } from './shell/Sidebar'
import { MOBILE_NAV, NAV_ITEMS, ADMIN_NAV_ITEM, navOwner, type View } from './lib/nav'
import { ZentraIcon } from './components/ui/ZentraIcon'
import { IconButton } from './components/ui/IconButton'
import { Toast } from './components/ui/Toast'
import { useToast } from './components/ui/useToast'
import { Button } from './components/ui/Button'
import { UPDATE_READY_EVENT } from './lib/pwa'
import { NotificationCenter, CommandPalette } from './shell/CommandCenter'
import Onboarding from './shell/Onboarding'
import HabitWizard, { type HabitWizardValue } from './components/HabitWizard/HabitWizard'
import { LoadingScreen } from './components/LoadingScreen'
import { ReportButton, ReportModal } from './components/ReportModal'
import { WhatsNewDialog } from './components/WhatsNewDialog'
import { RadioPlayer } from './components/radio/RadioPlayer'
import { RadioOverlay } from './components/radio/RadioOverlay'
import { getTelegramWebApp } from './lib/telegram'
import { initFocusTimerEngine, useFocusTimer } from './lib/focusTimer'
import { retryPendingFocusSaves } from './lib/focusRecovery'
import { THEMES, applyAppearanceMode, applyTheme, previewTheme, applyReduceMotion, getReduceMotion, getStoredAppearanceMode, getStoredTheme, THEME_CHANGE_EVENT, type AppearanceMode, type ThemeId } from './lib/theme'
import { Switch } from './components/ui/Switch'
import { PageSkeleton } from './components/ui/PageSkeleton'
import { updateWithViewTransition } from './lib/viewTransition'
import { useReminders } from './lib/useReminders'
import { snoozeReminder } from './lib/reminders'
import { ReminderBanner, type ReminderNotice } from './components/ReminderBanner'
import { pushWidgetStats } from './lib/native'
import { initMediaKeys } from './lib/mediaKeys'
import { initOfflineQueue, OFFLINE_QUEUED_EVENT, QUEUE_SYNCED_EVENT } from './lib/offlineQueue'
import { recordToggle, takeLastToggle } from './lib/undo'
import { canUseCalorieTracker } from './lib/calorieBeta'
import { currentWhatsNew, markWhatsNewSeen, readSeenVersion, unseenWhatsNew, type WhatsNewRelease } from './lib/whatsNew'
import './App.css'

type TelegramStatus = 'connecting' | 'inside' | 'outside'
const TELEGRAM_AUTH_ERROR = 'اتصال به حساب تلگرام انجام نشد. لطفاً صفحه را از داخل ربات زنترا باز کنید.'

// Mode rows reuse the canonical dark/light theme swatches — no new hexes here
// (Section 7 hex budget) and the colours always match the themes themselves.
const MODE_SWATCH = {
  dark: THEMES.find((item) => item.id === 'midnight')?.swatch,
  light: THEMES.find((item) => item.id === 'duolingo')?.swatch,
}

// Lightweight URL <-> view sync so direct links and refreshes land on the
// right screen (the backend SPA fallback always serves index.html).
const VIEW_BY_PATH: Record<string, View> = {
  '': 'dashboard', dashboard: 'dashboard', habits: 'habits', activity: 'activity',
  leaderboard: 'leaderboard', analytics: 'analytics', checklist: 'checklist', focus: 'focus',
  challenges: 'challenges', achievements: 'achievements', connections: 'connections',
  friends: 'friends',
  groups: 'groups', calendar: 'calendar', profile: 'profile', settings: 'settings', admin: 'admin',
  appearance: 'appearance',
  progress: 'progress',
  calories: 'calories',
  landing: 'landing',
  about: 'about',
  features: 'features',
  download: 'download',
  feedback: 'feedback',
}
function viewFromPath(): View {
  const p = (window.location.pathname || '/').replace(/^\/+|\/+$/g, '')
  // /friend/<code> — the invite code is data in the URL, not a static key.
  if (p.startsWith('friend/')) return 'friend-invite'
  return VIEW_BY_PATH[p] ?? 'dashboard'
}
function pathForView(view: View): string {
  if (view === 'dashboard') return '/'
  // The invite screen's code lives in the URL; a path sync must keep it.
  if (view === 'friend-invite') return window.location.pathname
  return '/' + view
}

/** The public site's pages: rendered outside the app shell, like `landing`. */
const SITE_VIEWS: View[] = ['landing', 'features', 'download', 'about', 'feedback']
const isSiteView = (view: View): boolean => SITE_VIEWS.includes(view)

// Sidebar kbd hints ("G D", "G S", …) map through this for the g-chord handler.
const SHORTCUT_VIEWS: Record<string, View> = {
  ...Object.fromEntries(
    [...NAV_ITEMS, ADMIN_NAV_ITEM].flatMap((item) => {
      const key = item.shortcut?.split(' ')[1]?.toLowerCase()
      return key ? [[key, item.view] as const] : []
    })
  ),
  // "G V" reaches the achievements tab of the merged destination. The hint is
  // gone from the sidebar (one entry, one hint), but the chord keeps working so
  // muscle memory is not silently broken.
  v: 'achievements',
}

const Dashboard = lazy(() => import('./views/Dashboard'))
const HabitsToday = lazy(() => import('./views/Habits'))
const ActivityPage = lazy(() => import('./views/ActivityPage'))
const LeaderboardPage = lazy(() => import('./views/Leaderboard').then((m) => ({ default: m.LeaderboardPage })))
const AnalyticsPage = lazy(() => import('./views/AnalyticsPage'))
const ChecklistPage = lazy(() => import('./views/ChecklistPage'))
const FocusPage = lazy(() => import('./views/FocusPage'))
const CompetitionPage = lazy(() => import('./views/CompetitionPage'))
const ConnectionsPage = lazy(() => import('./views/ConnectionsPage'))
const FriendsPage = lazy(() => import('./views/FriendsPage'))
const FriendInvitePage = lazy(() => import('./views/FriendInvitePage'))
const GroupsView = lazy(() => import('./views/Groups').then((m) => ({ default: m.GroupsView })))
const CalendarPage = lazy(() => import('./views/CalendarPage'))
const ProfileView = lazy(() => import('./views/Profile').then((m) => ({ default: m.ProfileView })))
const SettingsPage = lazy(() => import('./views/SettingsPage'))
const ProgressView = lazy(() => import('./views/Progress'))
const CaloriesPage = lazy(() => import('./views/CaloriesPage'))
const CalorieBetaPage = lazy(() => import('./views/CalorieBeta'))
const AdminPage = lazy(() => import('./views/AdminPage'))

function FocusWidget({ onNavigate }: { onNavigate: (view: View) => void }) {
  const shared = useFocusTimer()
  if (shared.status === 'idle') return null
  const mm = String(Math.floor(shared.remainingSec / 60)).padStart(2, '0')
  const ss = String(shared.remainingSec % 60).padStart(2, '0')
  return <button
    className={`focus-widget ${shared.status === 'running' ? 'running' : 'paused'}`}
    onClick={() => onNavigate('focus')}
    aria-label={`تایمر تمرکز ${mm}:${ss} — بازکردن صفحه تمرکز`}>
    <i className="focus-widget-dot" aria-hidden="true" />
    <b className="num">{mm}:{ss}</b>
    <span>{shared.status === 'running' ? 'تمرکز' : 'متوقف'}</span>
  </button>
}

function App() {
  const [view, setView] = useState<View>(() => viewFromPath())
// The bottom bar shares the sidebar's owner rule (merged challenges/achievements).
const activeNav = navOwner(view)
  const [loginRequested, setLoginRequested] = useState(() => window.location.hash === '#login')
  const [overlayMode, setOverlayMode] = useState(() => window.location.hash === '#overlay')
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined)

  useEffect(() => {
    const syncAuthPage = () => {
      setLoginRequested(window.location.hash === '#login')
      setOverlayMode(window.location.hash === '#overlay')
    }
    window.addEventListener('hashchange', syncAuthPage)
    return () => window.removeEventListener('hashchange', syncAuthPage)
  }, [])

  // The OAuth callback lands on a bare `/?auth_error=…` (or `/?auth=google`
  // on success) with no hash. Failures must reach the login screen — LoginView
  // reads the code and shows its message — and the success flag is dropped
  // from the address bar. App never consumes auth_error itself, so no race
  // with the lazy-loaded LoginView reading it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.has('auth_error')) {
      if (window.location.hash !== '#login') window.location.hash = 'login'
    } else if (params.has('auth')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    }
  }, [])
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Success/neutral feedback (e.g. the undo shortcut) — failures keep using
  // the error banner above.
  const { message: notice, tone: noticeTone, showToast: showNotice, dismiss: dismissNotice } = useToast()
  const [addOpen, setAddOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false)
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)

  const [reportOpen, setReportOpen] = useState(false)
  // What's-new dialog: the release being announced, or null. App decides when
  // it may appear (once per version, signed-in, past onboarding); Settings
  // asks for it through the `zentra:whats-new` event.
  const [whatsNew, setWhatsNew] = useState<WhatsNewRelease | null>(null)
  const [theme, setThemeState] = useState<ThemeId>(() => getStoredTheme())
  // Uncommitted theme being tried on from the Appearance gallery. Painted live
  // (previewTheme) but never saved; null means nothing is pending.
  const [themePreview, setThemePreview] = useState<ThemeId | null>(null)
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>(() => getStoredAppearanceMode())
  const [reducedMotion, setReducedMotion] = useState(() => getReduceMotion())
  const [unread, setUnread] = useState(0)
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus>('connecting')
  const [browserAuth, setBrowserAuth] = useState<'checking' | 'authenticated' | 'unauthenticated'>('checking')
  const [guestMode, setGuestMode] = useState(false)
  // System reminders for habit `reminder` times, only for a signed-in session.
  // The hook polls regardless of permission now: with no grant it raises the
  // in-app banner instead of staying silent (see lib/useReminders.ts).
  useReminders(browserAuth === 'authenticated')
  // The in-app half of delivery: `zentra:reminder` is dispatched by the hook
  // when the browser has no notification permission. Persists until dismissed
  // — a ping that auto-hides while the user is away from the screen is a ping
  // they never saw, and the once-a-day key means it will not come back.
  const [reminderNotice, setReminderNotice] = useState<ReminderNotice | null>(null)
  useEffect(() => {
    const onReminder = (event: Event) => {
      const detail = (event as CustomEvent<ReminderNotice>).detail
      if (detail?.id && detail?.day && detail?.name) setReminderNotice(detail)
    }
    window.addEventListener('zentra:reminder', onReminder)
    return () => window.removeEventListener('zentra:reminder', onReminder)
  }, [])
  const snoozeReminderNotice = () => {
    if (!reminderNotice) return
    const until = snoozeReminder(window.localStorage, reminderNotice.day, reminderNotice.id, new Date())
    if (until === null) {
      // Storage blocked: keep the banner up rather than dismiss a reminder the
      // scheduler will not be able to bring back.
      showNotice('ذخیرهٔ یادآوری ممکن نشد؛ حافظهٔ مرورگر در دسترس نیست.', 4500, 'error')
      return
    }
    setReminderNotice(null)
    showNotice('یادآوری ۱۰ دقیقه دیگر دوباره می‌آید.', 3500, 'ok')
  }
  const [onboardingDone, setOnboardingDone] = useState<boolean>(() =>
    localStorage.getItem('hf_onboarded') === '1')
  const [onboardingResolved, setOnboardingResolved] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem('hf_sidebar_collapsed') === '1',
  )

  // What's new: once per version, and only once the user is actually inside
  // the app — guests (the desktop shell opens as one) and first-run onboarding
  // wait their turn so two dialogs never stack on a fresh account. The ref
  // makes the attempt one-shot: closing the dialog (Escape/backdrop/X) must
  // not pop it straight back open.
  const whatsNewTried = useRef(false)
  useEffect(() => {
    if (whatsNewTried.current) return
    if (loading || guestMode || browserAuth !== 'authenticated' || !onboardingDone) return
    whatsNewTried.current = true
    const unseen = unseenWhatsNew(readSeenVersion())
    if (unseen) setWhatsNew(unseen)
  }, [loading, guestMode, browserAuth, onboardingDone])

  // Manual entry (Settings → درباره): reopening never changes what counts as
  // seen — only the dialog's own button dismisses a version.
  useEffect(() => {
    const onOpen = () => setWhatsNew(currentWhatsNew())
    window.addEventListener('zentra:whats-new', onOpen)
    return () => window.removeEventListener('zentra:whats-new', onOpen)
  }, [])

  // Update-reload (D9): a redeploy claimed this tab while it was open, so
  // the page runs pre-update assets. Persists until acted on (a stale tab
  // should refresh on the user's call, never mid-typing) and yields while a
  // notice toast is up — both are fixed at the same coordinates.
  const [updateReady, setUpdateReady] = useState(false)
  useEffect(() => {
    const onUpdate = () => setUpdateReady(true)
    window.addEventListener(UPDATE_READY_EVENT, onUpdate)
    return () => window.removeEventListener(UPDATE_READY_EVENT, onUpdate)
  }, [])

  useEffect(() => {
    const syncAppearance = () => {
      setThemeState(getStoredTheme())
      setAppearanceMode(getStoredAppearanceMode())
    }
    window.addEventListener(THEME_CHANGE_EVENT, syncAppearance)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, syncAppearance)
  }, [])

  // Preview-before-apply safety net: leaving the Appearance page or pressing
  // Escape abandons an unconfirmed preview, so the session never keeps a theme
  // the user did not actually apply.
  useEffect(() => {
    if (view === 'appearance') return
    if (themePreview === null) return
    previewTheme(theme)
    setThemePreview(null)
  }, [view, themePreview, theme])

  useEffect(() => {
    if (themePreview === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      previewTheme(theme)
      setThemePreview(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [themePreview, theme])

  // The frameless desktop shell draws its caption buttons over the top-right
  // corner — keep that strip on the active theme's tokens instead of the boot
  // colour. No bridge on the web, so this is a no-op there.
  useEffect(() => {
    const desktop = window.zentraDesktop
    if (!desktop?.setCaptionStyle) return
    const styles = getComputedStyle(document.documentElement)
    const bg = styles.getPropertyValue('--bg').trim()
    const ink = styles.getPropertyValue('--ink').trim()
    if (bg && ink) desktop.setCaptionStyle(bg, ink)
  }, [theme, themePreview, appearanceMode])

  // ---- Telegram WebApp detection (unchanged contract) ----
  useEffect(() => {
    let attempts = 0
    let resolved = false
    const checkTelegram = () => {
      if (resolved) return
      const webApp = getTelegramWebApp()
      if (!webApp) {
        attempts += 1
        if (attempts >= 20) {
          resolved = true
          window.clearInterval(timer)
          setTelegramStatus('outside')
        }
        return
      }
      try { webApp.ready?.(); webApp.expand?.() } catch { /* non-fatal */ }
      resolved = true
      window.clearInterval(timer)
      setTelegramStatus(webApp.initData ? 'inside' : 'outside')
    }
    const timer = window.setInterval(checkTelegram, 120)
    checkTelegram()
    return () => {
      resolved = true
      window.clearInterval(timer)
    }
  }, [])

  const refreshUnread = useCallback(() => {
    void import('./api').then(({ getNotifications }) =>
      getNotifications().then((n) => setUnread(n.unread)).catch(() => undefined),
    )
  }, [])
  useEffect(() => { if (!telegramStatus.includes('connect')) refreshUnread() }, [view, refreshUnread, telegramStatus])

  // ---- admin visibility ----
  useEffect(() => {
    if (!telegramStatus.includes('connect')) {
      void getAdminSession().then(() => setIsAdmin(true)).catch(() => setIsAdmin(false))
    }
  }, [telegramStatus])

  // ---- compact identity for the sidebar: one best-effort fetch per session ----
  const [identity, setIdentity] = useState<{ name: string; photoUrl?: string | null; avatarIcon?: string | null; level?: number; emoji?: string } | null>(null)
  // Escape closes the anchored topbar popovers. They are not modals - no trap,
  // no scroll lock - but a keyboard user must still be able to dismiss them
  // without reaching for the backdrop.
  useEffect(() => {
    if (!themeMenuOpen && !notifOpen && !mobileMoreOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setThemeMenuOpen(false)
      setNotifOpen(false)
      setMobileMoreOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [themeMenuOpen, notifOpen, mobileMoreOpen])

  useEffect(() => {
    if (identity) return
    if (browserAuth !== 'authenticated' && telegramStatus !== 'inside') return
    let cancelled = false
    getMe()
      .then((me) => {
        if (cancelled) return
        setIdentity({
          name: me.display_name || '',
          photoUrl: me.photo_url,
          avatarIcon: me.avatar_icon,
          level: me.level?.level,
          emoji: me.level?.emoji,
        })
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [browserAuth, telegramStatus, identity])

  // ---- onboarding gate: trust the server when reachable, else local flag ----
  useEffect(() => {
    if (telegramStatus === 'connecting') return
    if (telegramStatus === 'outside' && browserAuth !== 'authenticated') return
    let cancelled = false
    void import('./api').then(({ getOnboardingStatus }) =>
      getOnboardingStatus()
        .then((status) => {
          if (!cancelled && status.done) {
            localStorage.setItem('hf_onboarded', '1')
            setOnboardingDone(true)
          }
        })
        .catch(() => undefined)
        .finally(() => { if (!cancelled) setOnboardingResolved(true) }),
    )
    return () => { cancelled = true }
  }, [telegramStatus, browserAuth])

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const data = await getDashboard(selectedDate)
      setDashboard(data)
    } catch (loadError) {
      const apiError = loadError as ApiError
      if (apiError.status === 401 && telegramStatus === 'inside') {
        setError(TELEGRAM_AUTH_ERROR)
      } else if (apiError.code !== 'auth') {
        setError(apiError.code === 'network'
          ? 'نتوانستیم به زنترا وصل شویم.'
          : 'بارگذاری داشبورد ناموفق بود.')
      }
    } finally { setLoading(false) }
  }, [telegramStatus, selectedDate])

  // Import/restore replaced habits and history server-side — re-read them so
  // the dashboard, sidebar counts and views stop showing the pre-restore data.
  useEffect(() => {
    const onRestored = () => { void load() }
    window.addEventListener('zentra:restored', onRestored)
    return () => window.removeEventListener('zentra:restored', onRestored)
  }, [load])

  // The undo shortcut (Ctrl/Cmd+Shift+Z) changed data server-side — same
  // refresh contract as a restore, so the dashboard shows the reversed tick.
  useEffect(() => {
    const onUndone = () => { void load() }
    window.addEventListener('zentra:undone', onUndone)
    return () => window.removeEventListener('zentra:undone', onUndone)
  }, [load])

  // Offline queue feedback. A kept change is not a failure — the optimistic
  // state stays on screen — so it gets its own message; when the queue drains,
  // the server holds those changes and every open view re-reads them.
  useEffect(() => {
    const onQueued = () => showNotice('اینترنت در دسترس نیست؛ تغییر در صف همگام‌سازی ماند.', 4500, 'info')
    const onSynced = () => {
      showNotice('تغییرهای ذخیره‌شده با سرور همگام شدند.', 3500, 'ok')
      void load()
    }
    window.addEventListener(OFFLINE_QUEUED_EVENT, onQueued)
    window.addEventListener(QUEUE_SYNCED_EVENT, onSynced)
    return () => {
      window.removeEventListener(OFFLINE_QUEUED_EVENT, onQueued)
      window.removeEventListener(QUEUE_SYNCED_EVENT, onSynced)
    }
  }, [showNotice, load])

  // Drain whatever the last session left behind, then on every reconnect.
  useEffect(() => initOfflineQueue(), [])

  // Android home-screen widget: hand over today's counts on every dashboard
  // change (load, toggle, restore). No-op outside the app's WebView — the
  // widget re-reads the API itself every 30 minutes when this never runs.
  useEffect(() => {
    if (!dashboard) return
    pushWidgetStats(dashboard.stats.completed_habits, dashboard.stats.total_habits)
  }, [dashboard])

  useEffect(() => {
    if (telegramStatus === 'inside' && !dashboard) { void load(); return }
    if (telegramStatus === 'outside' && browserAuth === 'checking' && !dashboard) {
      let cancelled = false
      // Never hang forever on a slow/unreachable session check.
      const timeout = window.setTimeout(() => {
        if (!cancelled) setBrowserAuth('unauthenticated')
      }, 6000)
      const enter = (session: { user?: { guest?: boolean } }) => {
        if (cancelled) return
        setGuestMode(Boolean(session.user?.guest))
        setBrowserAuth('authenticated')
        void load()
      }
      void getSession()
        .then(enter)
        .catch(() => {
          if (cancelled) return
          // The desktop shell opens straight into the app as a guest — no
          // sign-in wall on launch. An explicit #login request (the welcome
          // page's CTA, the guest banner) still shows the login screen, and
          // accounts stay required for the features the backend gates.
          if (window.zentraDesktop && window.location.hash !== '#login') {
            void guestLogin('کاربر دسکتاپ').then(enter).catch(() => {
              if (!cancelled) setBrowserAuth('unauthenticated')
            })
          } else {
            setBrowserAuth('unauthenticated')
          }
        })
        .finally(() => window.clearTimeout(timeout))
      return () => { cancelled = true; window.clearTimeout(timeout) }
    }
  }, [telegramStatus, browserAuth, dashboard, load])

  useEffect(() => {
    if (selectedDate && dashboard && dashboard.selected_date !== selectedDate) void load()
  }, [selectedDate, dashboard, load])

  // ---- shared focus timer engine (tab title + widget + ringer) ----
  useEffect(() => {
    initFocusTimerEngine()
    // Hardware media keys: the shell forwards them, this decides radio vs.
    // focus session (lib/mediaKeys.ts). Unsubscribes on the web — no bridge.
    const stopMediaKeys = initMediaKeys()
    // A session that expired while the tab was closed is committed here as a
    // draft. FocusPage only flushes drafts when /focus is visited, so without
    // this a user who never went back there would never get it saved.
    const flush = () => void retryPendingFocusSaves()
    flush()
    window.addEventListener('online', flush)
    window.addEventListener('focus', flush)
    return () => {
      stopMediaKeys()
      window.removeEventListener('online', flush)
      window.removeEventListener('focus', flush)
    }
  }, [])

  useEffect(() => {
    const path = pathForView(view)
    if (window.location.pathname !== path) window.history.replaceState(null, '', path + window.location.search + window.location.hash)
  }, [view])

  useEffect(() => {
    const restoreView = () => setView(viewFromPath())
    window.addEventListener('popstate', restoreView)
    return () => window.removeEventListener('popstate', restoreView)
  }, [])

  function toggleSidebar() {
    setSidebarCollapsed((c) => {
      localStorage.setItem('hf_sidebar_collapsed', c ? '0' : '1')
      return !c
    })
  }

  function pickTheme(id: ThemeId) {
    applyTheme(id)
    setThemeState(id)
    setThemePreview(null)
    const selected = THEMES.find((meta) => meta.id === id)
    if (selected) setAppearanceMode(selected.kind)
  }

  // Gallery card click: try the theme on without saving it. Clicking the
  // already-applied card simply drops a pending preview of some other theme.
  function chooseThemePreview(id: ThemeId) {
    if (id === theme) {
      if (themePreview !== null) {
        previewTheme(theme)
        setThemePreview(null)
      }
      return
    }
    previewTheme(id)
    setThemePreview(id)
  }

  function cancelThemePreview() {
    if (themePreview === null) return
    previewTheme(theme)
    setThemePreview(null)
  }

  function applyThemePreview() {
    if (themePreview === null) return
    pickTheme(themePreview)
  }

  function pickAppearanceMode(mode: AppearanceMode) {
    applyAppearanceMode(mode)
    setAppearanceMode(mode)
    setThemePreview(null)
  }

  function requireAccount() {
    setError('برای استفاده از این بخش، ابتدا با ایمیل، گوگل یا تلگرام وارد حساب شو.')
  }

  // The one navigation path. Every view change runs through the View
  // Transitions adapter, so the shell cannot end up with two entry points —
  // one that animates (sidebar, bottom nav) and one that does not (Home,
  // Progress, keyboard chords). The state update is flushed synchronously
  // inside the transition so the browser snapshots the NEW view.
  const navigate = useCallback((nextView: View) => {
    if (nextView === 'admin' && !isAdmin) {
      requireAccount()
      return
    }
    // Re-selecting the current view changes nothing, so it must not flash.
    if (nextView === view) return
    const path = pathForView(nextView)
    updateWithViewTransition(() => {
      if (window.location.pathname !== path) {
        window.history.pushState(null, '', path + window.location.search + window.location.hash)
      }
      setView(nextView)
    })
  }, [isAdmin, view])

  // A view change is a new page: land at its top. Without this the previous
  // view's scroll offset carries over (clamped at best), so the new view
  // opens mid-page — the "the top of the page disappeared" report. The ref
  // skips the first run, so a browser refresh keeps its restored position.
  const lastViewRef = useRef(view)
  useEffect(() => {
    if (lastViewRef.current === view) return
    lastViewRef.current = view
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [view])

  // ---- global shortcuts ----
  // The sidebar advertises "G D"-style chords; make every hint real.
  useEffect(() => {
    let chord = false
    let chordTimer = 0
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(true); return }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleSidebar(); return }
      const target = e.target instanceof HTMLElement ? e.target : null
      const typing = target !== null && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      if (e.ctrlKey || e.metaKey || e.altKey || typing) return
      if (chord) {
        chord = false
        window.clearTimeout(chordTimer)
        const next = SHORTCUT_VIEWS[e.key.toLowerCase()]
        if (next) { e.preventDefault(); navigate(next) }
        return
      }
      if (e.key.toLowerCase() === 'g') {
        chord = true
        chordTimer = window.setTimeout(() => { chord = false }, 1600)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(chordTimer)
    }
  }, [navigate])

  // Ctrl/Cmd+Shift+Z: undo the last habit toggle. api.toggleHabit records
  // every toggle (lib/undo.ts), so this works from any view; each view then
  // re-reads on `zentra:undone`. Typing contexts stay untouched — their own
  // undo (text fields) wins.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.key.toLowerCase() !== 'z') return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName))) return
      const entry = takeLastToggle()
      if (!entry) return
      e.preventDefault()
      toggleHabit(entry.id, entry.date)
        .then(() => {
          window.dispatchEvent(new Event('zentra:undone'))
          showNotice('آخرین تیک برداشته شد.', 3000, 'ok')
        })
        .catch(() => {
          recordToggle(entry.id, entry.date) // the undo failed — keep it retryable
          setError('بازگردانی انجام نشد.')
        })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showNotice])

  async function changeHabit(id: string) {
    if (!dashboard) return
    const prev = dashboard
    const done = !dashboard.habits.find((h) => h.id === id)?.completed
    // Optimistic: the tick must appear even with no connection — a queued
    // toggle is kept locally, so reverting it would show the user a failure
    // that did not happen.
    setDashboard({
      ...dashboard,
      habits: dashboard.habits.map((h) => h.id === id ? { ...h, completed: done } : h),
      stats: {
        ...dashboard.stats,
        completed_habits: Math.max(0, dashboard.stats.completed_habits + (done ? 1 : -1)),
        completed_items: Math.max(0, dashboard.stats.completed_items + (done ? 1 : -1)),
      },
    })
    try { await toggleHabit(id, dashboard.today, done); void load() }
    catch (reason) {
      if (isQueuedOffline(reason)) return // kept for replay; the toast already said so
      setDashboard(prev)
      setError('تغییر وضعیت عادت انجام نشد.')
    }
  }

  async function addHabit(value: HabitWizardValue) {
    try {
      // Pass the optional fields through: this path (FAB / topbar wizard) used
      // to drop description, goal AND reminder entirely — a یادآوری typed into
      // the wizard silently never reached the server, so nothing could fire.
      const category = value.category === 'custom' && value.customCategory.trim()
        ? `custom:${value.customCategory.trim()}`
        : value.category
      await createHabit(value.name.trim(), value.schedule, value.icon || undefined, value.color || undefined, {
        ...(value.description ? { description: value.description } : {}),
        ...(value.goal ? { goal: value.goal } : {}),
        ...(value.reminder ? { reminder: value.reminder } : {}),
        ...(category ? { category } : {}),
      })
      setAddOpen(false)
      await load()
    } catch (addError) {
      const apiError = addError as ApiError
      setError(apiErrorMessage(apiError, 'ساخت عادت ناموفق بود.'))
      throw addError
    }
  }

  async function toggleFirstPendingHabit() {
    if (!dashboard) return
    const pending = dashboard.habits.find((h) => !h.completed)
    if (pending) await changeHabit(pending.id)
  }

  function finishOnboarding(goal: string | null) {
    if (goal) localStorage.setItem('hf_goal', goal)
    localStorage.setItem('hf_onboarded', '1')
    setOnboardingDone(true)
    void import('./api').then(({ completeOnboarding }) =>
      completeOnboarding(goal).catch(() => undefined))
  }

  // ---- auth gates ----
  // The desktop shell's always-on-top overlay window loads this same bundle
  // at #overlay: no shell, no auth, just the mirrored radio card.
  if (overlayMode) return <RadioOverlay />
  // The marketing tour is the public front door — main and only. It renders
  // before any gate so an anonymous visitor never sees a spinner. `#login`
  // (the page's own CTA) falls through to the normal login flow below. The
  // inner site pages (Features/Download/About/Feedback) ride the same gate.
  if (isSiteView(view) && !loginRequested) return <Suspense fallback={<LoadingScreen label="زنترا" />}>
    {view === 'landing' ? <LandingPage /> : <SiteRoute view={view} />}
  </Suspense>
  if (telegramStatus === 'connecting') return <LoadingScreen label="در حال آماده‌سازی…" />
  if (telegramStatus === 'outside' && browserAuth !== 'authenticated') {
    if (browserAuth === 'checking') return <LoadingScreen label="در حال بررسی نشست" />
    if (!loginRequested && view !== 'friend-invite') {
      // The tour is the fallback for any anonymous path that isn't one of the
      // site's own pages, so a mistyped URL still lands somewhere real. An
      // invite link is the exception: it must reach the sign-in step, with
      // its code still in the URL, or the link is worthless to a stranger.
      return <Suspense fallback={<LoadingScreen label="زنترا" />}>
        <LandingPage />
      </Suspense>
    }
    return import.meta.env.DEV
      ? <DevLogin onDone={() => { setBrowserAuth('authenticated'); void load() }} />
      : <LazyLogin onDone={() => {
        void getSession().then((session) => {
          setGuestMode(Boolean(session.user?.guest))
          setBrowserAuth('authenticated')
          void load()
        })
      }} />
    // authenticated session falls through to the full OS shell
  }
  if (error && telegramStatus === 'inside' && !dashboard) return <main className="auth-screen" dir="rtl">
    <div className="auth-orbit"><RefreshCw size={24} /></div>
    <span className="section-label">CONNECTION FAILED</span>
    <h1>اتصال برقرار نشد</h1>
    <p>{error}</p>
    <div className="test-login-form">
      <button onClick={() => { setDashboard(null); void load() }}>تلاش دوباره</button>
    </div>
  </main>

  const currentView = () => {
    // The public site pages stay open to guests too — they are the front door,
    // not app data.
    if (guestMode && !isSiteView(view) && view !== 'dashboard' && view !== 'focus') {
      return <GuestLockedView view={view} onLogin={() => {
        // #login survives the reload, so the desktop shell's auto-guest entry
        // (which skips that hash) shows the login screen instead of looping.
        window.location.hash = 'login'
        void logout().then(() => window.location.reload())
      }} />
    }
    switch (view) {
      case 'dashboard': return <Dashboard onNavigate={navigate} data={dashboard} loading={loading} unread={unread}
        selectedDate={selectedDate} onDateChange={setSelectedDate} onAddHabit={() => setAddOpen(true)}
        onOpenNotifications={() => setNotifOpen(true)} onDashboardChanged={setDashboard} />
      case 'habits': return <HabitsToday />
      case 'activity': return <ActivityPage onStartFocus={() => navigate('focus')} />
      case 'leaderboard': return <LeaderboardPage />
      case 'analytics': return <AnalyticsPage />
      case 'checklist': return <ChecklistPage selectedDate={selectedDate} onDateChange={setSelectedDate} />
      case 'focus': return <FocusPage />
      // One destination, two tabs (Section 22): the path picks the tab so a
      // refresh, the back button and Profile's achievements link land right.
      case 'challenges': return <CompetitionPage tab="challenges" onTabChange={navigate} />
      case 'achievements': return <CompetitionPage tab="achievements" onTabChange={navigate} />
      case 'connections': return <ConnectionsPage />
      case 'friends': return <FriendsPage />
      case 'friend-invite': return <FriendInvitePage onNavigate={navigate} />
      case 'groups': return <GroupsView />
      case 'calendar': return <CalendarPage />
      case 'progress': return <ProgressView onNavigate={navigate} />
      case 'landing': return <LandingPage />
      case 'features':
      case 'download':
      case 'about':
      case 'feedback': return <SiteRoute view={view} />
      // The calorie tracker is in Beta (Section H): admins keep the real page
      // for QA, everyone else gets the read-only preview so the unfinished
      // tracker is never presented as a working log. Implementation, API and
      // stored records stay intact behind lib/calorieBeta.ts.
      case 'calories': return canUseCalorieTracker(isAdmin)
        ? <CaloriesPage />
        : <CalorieBetaPage onNavigate={navigate} />
      case 'profile': return <ProfileView onNavigate={navigate} />
      case 'settings': return <SettingsPage collapsed={sidebarCollapsed} onCollapseChange={(v) => { setSidebarCollapsed(v); localStorage.setItem('hf_sidebar_collapsed', v ? '1' : '0') }} theme={theme} appearanceMode={appearanceMode} onThemeChange={pickTheme} onAppearanceModeChange={pickAppearanceMode} onNavigate={navigate} />
      case 'appearance': return <SettingsPage section="appearance" collapsed={sidebarCollapsed} onCollapseChange={(v) => { setSidebarCollapsed(v); localStorage.setItem('hf_sidebar_collapsed', v ? '1' : '0') }} theme={theme} previewThemeId={themePreview} onThemePreview={chooseThemePreview} onThemePreviewApply={applyThemePreview} onThemePreviewCancel={cancelThemePreview} appearanceMode={appearanceMode} onThemeChange={pickTheme} onAppearanceModeChange={pickAppearanceMode} onNavigate={navigate} />
      case 'admin': return <AdminPage />
    }

    function GuestLockedView({ view, onLogin }: { view: View; onLogin: () => void }) {
      const labels: Partial<Record<View, string>> = {
        habits: 'عادت‌ها', activity: 'فعالیت', checklist: 'چک‌لیست', calendar: 'تقویم',
        progress: 'پیشرفت', profile: 'پروفایل', settings: 'ظاهر و تنظیمات', connections: 'اتصال‌ها',
        friends: 'دوستان',
        'friend-invite': 'دعوت دوستی',
        groups: 'گروه‌ها', achievements: 'دستاوردها', challenges: 'رقابت و افتخار', analytics: 'تحلیل‌ها',
        leaderboard: 'جدول رتبه‌بندی', calories: 'کالری‌شمار',
      }
      return <section className="guest-locked-view" aria-labelledby="guest-locked-title">
        <div className="guest-locked-glow" aria-hidden="true" />
        <span className="section-label">PREVIEW MODE</span>
        <h1 id="guest-locked-title">{labels[view] ?? 'این بخش'} آمادهٔ دیدن است</h1>
        <p>می‌توانی قابلیت‌های زنترا را ببینی، اما برای استفاده و ذخیره‌کردن اطلاعات باید وارد حساب شوی.</p>
        <button className="btn primary guest-locked-cta" onClick={onLogin}>ورود یا ساخت حساب</button>
        <small>Focus در حالت مهمان آزاد است و برای شروع نیازی به حساب ندارد.</small>
      </section>
    }
  }

  // Motion for React drives the chart layer only; this root config makes it
  // honour the same reduce-motion choice as the CSS rules and the View
  // Transitions adapter, so there is one switch that actually switches.
  return <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}><div className={`os-shell ${sidebarCollapsed ? 'side-collapsed' : ''}`} dir="rtl">
    <Sidebar view={view} onNavigate={navigate} collapsed={sidebarCollapsed}
      onToggleCollapse={toggleSidebar} isAdmin={isAdmin}
      name={identity?.name} photoUrl={identity?.photoUrl} avatarIcon={identity?.avatarIcon}
      levelEmoji={identity?.emoji} levelNumber={identity?.level} />

    <div className="os-main">
      <header className="topbar os-topbar">
        <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
          <Search size={16} /> <span>جستجوی سریع…</span> <kbd>Ctrl K</kbd>
        </button>
        <div className="top-actions">
          <div className="theme-menu-wrap">
            <IconButton label="ظاهر و تم" onClick={() => setThemeMenuOpen((open) => !open)}>
              <Palette size={16} />
            </IconButton>
            {themeMenuOpen && <>
              <button className="menu-backdrop" aria-label="بستن" onClick={() => setThemeMenuOpen(false)} />
              <div className="quick-theme-menu" role="menu">
                <div className="theme-menu-heading">
                  <div><b>ظاهر زنترا</b><small>رنگی که با حال امروزت هماهنگ است</small></div>
                  <span className="theme-current-dot" style={{ background: THEMES.find((item) => item.id === theme)?.swatch.accent }} />
                </div>
                 <div className="quick-theme-grid">
                   <button role="menuitemradio" aria-checked={appearanceMode === 'system'}
                     className={appearanceMode === 'system' ? 'active' : ''} title="تم سیستم"
                     onClick={() => pickAppearanceMode('system')}>
                     <span className="theme-swatch" style={{ background: 'linear-gradient(135deg, #0b0b0d 0 42%, #f7fbf4 43% 100%)' }} />
                     <span className="theme-copy"><b>سیستم</b><small>هماهنگ با دستگاه</small></span>
                     {appearanceMode === 'system' && <Check size={14} />}
                   </button>
                   <button role="menuitemradio" aria-checked={appearanceMode === 'dark'}
                     className={appearanceMode === 'dark' ? 'active' : ''} title="حالت تاریک"
                     onClick={() => pickAppearanceMode('dark')}>
                     <span className="theme-swatch" style={{ background: `linear-gradient(135deg, ${MODE_SWATCH.dark?.bg} 0 42%, ${MODE_SWATCH.dark?.accent} 43% 100%)` }} />
                     <span className="theme-copy"><b>تاریک</b><small>تیره و آرام</small></span>
                     {appearanceMode === 'dark' && <Check size={14} />}
                   </button>
                   <button role="menuitemradio" aria-checked={appearanceMode === 'light'}
                     className={appearanceMode === 'light' ? 'active' : ''} title="حالت روشن"
                     onClick={() => pickAppearanceMode('light')}>
                     <span className="theme-swatch" style={{ background: `linear-gradient(135deg, ${MODE_SWATCH.light?.bg} 0 42%, ${MODE_SWATCH.light?.accent} 43% 100%)` }} />
                     <span className="theme-copy"><b>روشن</b><small>روشن و خوانا</small></span>
                     {appearanceMode === 'light' && <Check size={14} />}
                   </button>
                 </div>
                 {/* Every theme one tap away: a dot grid beats three mystery
                     rows — the palette lives in the menu itself. Hint rides on
                     title, name on aria-label. */}
                 <div className="quick-theme-dots" role="radiogroup" aria-label="تم‌های زنترا">
                   {THEMES.map((meta) => (
                     <button key={meta.id} role="menuitemradio" aria-checked={theme === meta.id}
                       className={`qt-dot${theme === meta.id ? ' active' : ''}`}
                       aria-label={meta.label} title={`${meta.label} — ${meta.hint}`}
                       onClick={() => pickTheme(meta.id)}>
                       <span className="qt-dot-fill" style={{ background: `linear-gradient(135deg, ${meta.swatch.accent} 0 50%, ${meta.swatch.surface} 51% 100%)` }} />
                       {theme === meta.id && <Check size={13} />}
                     </button>
                   ))}
                 </div>
                 <button className="more-themes-link" onClick={() => { setThemeMenuOpen(false); navigate('appearance') }}>
                   همهٔ تم‌ها و ظاهر <span>←</span>
                 </button>
                <div className="reduce-motion-row">
                  <Switch label="کاهش انیمیشن‌ها" checked={reducedMotion} onChange={(on) => { applyReduceMotion(on); setReducedMotion(on) }} />
                </div>
              </div>
            </>}
          </div>
          <IconButton label={unread > 0 ? `اعلان‌ها، ${unread} خوانده‌نشده` : 'اعلان‌ها'}
            onClick={() => { setNotifOpen((o) => !o); refreshUnread() }}>
            <Bell size={16} />
            {unread > 0 && <i className="badge-dot">{unread}</i>}
          </IconButton>
          <ReportButton onClick={() => setReportOpen(true)} />
          <button className="add-btn" aria-label="افزودن عادت" title="افزودن عادت"
            onClick={() => guestMode ? requireAccount() : setAddOpen(true)}>
            <ZentraIcon name="plus" size={17} strokeWidth={2.2} />
          </button>
          <button className="logout-button" onClick={() => { void logout().then(() => window.location.reload()) }}>خروج</button>
        </div>
        <NotificationCenter open={notifOpen} onClose={() => setNotifOpen(false)} />
      </header>

      {error && <button className="error-banner" onClick={() => setError('')}><span>{error}</span><X size={16} /></button>}

      {notice && <Toast message={notice} tone={noticeTone} onDismiss={dismissNotice} />}

      {updateReady && !notice && (
        <Toast message="نسخهٔ جدیدی از زنترا آماده است."
          action={<Button variant="primary" onClick={() => window.location.reload()}>تازه‌سازی</Button>}
          onDismiss={() => setUpdateReady(false)} />
      )}

      {reminderNotice && (
        <ReminderBanner
          notice={reminderNotice}
          onSnooze={snoozeReminderNotice}
          onDismiss={() => setReminderNotice(null)}
        />
      )}

      {guestMode && <div className="guest-banner"><span>حالت مهمان فعال است؛ تمرکز و رادیو آزادند و برای استفاده از بقیهٔ بخش‌ها حساب بساز.</span><button onClick={() => { window.location.hash = 'login'; void logout().then(() => window.location.reload()) }}>ورود / ثبت‌نام</button></div>}
      <main className={`os-content ${guestMode ? 'guest-mode' : ''}`}>
        <div key={view} className="view-enter">
          <Suspense fallback={<PageSkeleton title stats />}>{currentView()}</Suspense>
        </div>
      </main>
      {/* Mobile hides the sidebar entirely, so the contract footer lives here
          too: same text, end of content, clear of the fixed bars. */}
      <div className="sidebar-foot mobile-only">
        <span className="sf-text">تقدیم به M 💜</span>
      </div>
      <FocusWidget onNavigate={navigate} />
    </div>

    {/* Fixed at the root: the shell's boot animation used to leave an identity
        transform behind (see .os-shell in os.css), which captured this bar.
        Guests get the radio too — it is a public stream, and the desktop shell
        opens as a guest, so gating it hid the feature entirely. */}
    <RadioPlayer />

    {!onboardingDone && onboardingResolved && <Onboarding onDone={finishOnboarding} />}

    <nav className="bottom-nav mobile-only">
{MOBILE_NAV.slice(0, 5).map(({ view: key, icon, label }) => (
    <button key={key} className={activeNav === key ? 'active' : ''} onClick={() => navigate(key)}>
          <ZentraIcon name={icon} size={18} strokeWidth={1.6} /><span>{label}</span>
        </button>
      ))}
      <button onClick={() => setMobileMoreOpen((open) => !open)}>
        <Ellipsis size={18} strokeWidth={1.6} aria-hidden="true" /><span>بیشتر</span>
      </button>
    </nav>
    {mobileMoreOpen && <div className="mobile-more-menu mobile-only">
      {[...MOBILE_NAV.slice(5), ...(isAdmin ? [ADMIN_NAV_ITEM] : [])].map(({ view: key, icon, label }) => (
        <button key={key} onClick={() => { navigate(key); setMobileMoreOpen(false) }}><ZentraIcon name={icon} size={17} />{label}</button>
      ))}
    </div>}

    <button className="btn fab mobile-only" aria-label="افزودن عادت" onClick={() => guestMode ? requireAccount() : setAddOpen(true)}>
      <ZentraIcon name="plus" size={22} strokeWidth={2.2} />
    </button>

    <CommandPalette key={paletteOpen ? 'palette-open' : 'palette-close'} open={paletteOpen} onClose={() => setPaletteOpen(false)}
      onNavigate={navigate} onAddHabit={() => guestMode ? requireAccount() : setAddOpen(true)}
      onStartFocus={() => navigate('focus')}
      onToggleFirstPendingHabit={() => void toggleFirstPendingHabit()} />

    {addOpen && <AddHabitModal onClose={() => setAddOpen(false)} onSubmit={addHabit} />}
    {reportOpen && <ReportModal onClose={() => setReportOpen(false)} />}
    {whatsNew && (
      <WhatsNewDialog
        release={whatsNew}
        onDismiss={() => { markWhatsNewSeen(whatsNew.version); setWhatsNew(null) }}
      />
    )}
  </div></MotionConfig>
}

const LoginView = lazy(() => import('./views/LoginView'))
const LandingPage = lazy(() => import('./pages/Landing/LandingPage'))
const SiteRoute = lazy(() => import('./pages/Landing/SitePages'))

function LazyLogin({ onDone }: { onDone: () => void }) {
  return <Suspense fallback={<LoadingScreen label="زنترا" />}>
    <LoginView onDone={onDone} />
  </Suspense>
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
    <div className="auth-orbit"><Command size={24} /></div>
    <span className="section-label">DEV LOGIN</span>
    <h1>ورود آزمایشی</h1>
    <form className="test-login-form" onSubmit={submit}>
      <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} maxLength={64} autoFocus
        aria-label="شناسه کاربر آزمایشی" placeholder="arsham" />
      <button type="submit" disabled={busy || !identifier.trim()}>{busy ? '...' : 'ورود'}</button>
    </form>
  </main>
}

function AddHabitModal({ onClose, onSubmit, error }: { onClose: () => void; onSubmit: (value: HabitWizardValue) => Promise<void>; error?: string }) {
  const [busy, setBusy] = useState(false)
  async function submit(value: HabitWizardValue) { if (busy) return; setBusy(true); try { await onSubmit(value) } finally { setBusy(false) } }
  return <HabitWizard busy={busy} error={error} onClose={onClose} onSubmit={(value) => { void submit(value) }} />
}

export default App
