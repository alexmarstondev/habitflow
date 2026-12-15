import type { ZentraName } from '../components/ui/ZentraIcon'

export type View =
  | 'dashboard' | 'habits' | 'activity' | 'analytics' | 'checklist'
  | 'challenges' | 'achievements' | 'focus' | 'connections'
  | 'friends'
  | 'groups' | 'calendar' | 'profile' | 'settings' | 'appearance' | 'leaderboard' | 'admin'
  | 'progress' | 'calories' | 'landing' | 'about'
  // The public site's own pages (Features / Download / Feedback). They render
  // outside the app shell, like `landing`, but are distinct destinations so
  // each one has a shareable URL.
  | 'features' | 'download' | 'feedback'
  // Transient screen behind a shared /friend/<code> link — never a nav door,
  // it only exists while an invite is being opened.
  | 'friend-invite'

export type NavItem = { view: View; icon: ZentraName; label: string; shortcut?: string }
export type NavSection = { title?: string; view?: View; items: NavItem[] }

/**
 * Nine doors, not sixteen. The sidebar carries the daily loop first, then
 * review + social, then account — and every destination that left the sidebar
 * still has its own route and page; only the number of doors shrank:
 *   - پروفایل → the identity block above the nav (one click, both states).
 *   - اتصال‌ها → the Settings اتصال‌ها card and ⌘K.
 *   - فعالیت / تقویم / جدول امتیاز / گروه‌ها → ⌘K palette entries.
 *   (ظاهر has its door back as of 2026-12-14 — user ask.)
 * Icons are ZentraIcon names, so every destination keeps one glyph for one
 * meaning across the sidebar, the mobile bar and Home.
 *
 * Analytics is deliberately NOT here: it lives behind a تحلیل tab inside
 * Progress (progressive disclosure), while the `/analytics` route itself is
 * unchanged for direct links.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'پیگیری',
    items: [
      { view: 'dashboard', icon: 'home', label: 'خانه', shortcut: 'G D' },
      { view: 'habits', icon: 'habit', label: 'عادت‌ها', shortcut: 'G H' },
      { view: 'checklist', icon: 'checklist', label: 'چک‌لیست', shortcut: 'G C' },
      { view: 'focus', icon: 'focus', label: 'تمرکز', shortcut: 'G F' },
      { view: 'calories', icon: 'calories', label: 'کالری‌شمار', shortcut: 'G L' },
    ],
  },
  {
    title: 'بینش‌ها',
    items: [
      { view: 'progress', icon: 'progress', label: 'پیشرفت', shortcut: 'G N' },
    ],
  },
  {
    title: 'اجتماع',
    items: [
      // Direct account-to-account friendships; the دوستان scope of the
      // leaderboard is fed from here.
      { view: 'friends', icon: 'friends', label: 'دوستان', shortcut: 'G B' },
      // One destination for challenges and achievements (Section 22). The
      // page keeps both tabs; a second entry would be a duplicate door to the
      // same room, so the social group gains the space instead.
      { view: 'challenges', icon: 'challenge', label: 'رقابت و افتخار', shortcut: 'G Q' },
    ],
  },
  {
    title: 'حساب کاربری',
    items: [
      { view: 'settings', icon: 'settings', label: 'تنظیمات', shortcut: 'G S' },
      // The user's ask (2026-12-14): appearance is a section of its own, not
      // buried inside Settings — the desktop sidebar gains the door the mobile
      // bar already had (same position: after تنظیمات).
      { view: 'appearance', icon: 'appearance', label: 'ظاهر', shortcut: 'G T' },
    ],
  },
]

export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items)
export const ADMIN_NAV_ITEM: NavItem = { view: 'admin', icon: 'admin', label: 'پنل مدیریت', shortcut: 'G M' }

/**
 * Bottom bar order: the five primary destinations first, the rest behind "بیشتر".
 *
 * Mobile keeps the full destination set — the bottom bar is a different
 * surface from the desktop sidebar (cut to nine doors, see NAV_SECTIONS),
 * and its sheet is transient rather than always-on chrome.
 */
export const MOBILE_NAV: NavItem[] = [
  { view: 'dashboard', icon: 'home', label: 'خانه' },
  { view: 'habits', icon: 'habit', label: 'عادت‌ها' },
  { view: 'checklist', icon: 'checklist', label: 'چک‌لیست' },
  { view: 'focus', icon: 'focus', label: 'تمرکز' },
  { view: 'calories', icon: 'calories', label: 'کالری‌شمار' },
  { view: 'progress', icon: 'progress', label: 'پیشرفت' },
  { view: 'activity', icon: 'activity', label: 'فعالیت' },
  { view: 'leaderboard', icon: 'leaderboard', label: 'امتیازها' },
  { view: 'friends', icon: 'friends', label: 'دوستان' },
  { view: 'challenges', icon: 'challenge', label: 'رقابت و افتخار' },
  { view: 'groups', icon: 'group', label: 'گروه‌ها' },
  { view: 'calendar', icon: 'calendar', label: 'تقویم' },
  { view: 'connections', icon: 'connections', label: 'اتصال‌ها' },
  { view: 'profile', icon: 'profile', label: 'پروفایل' },
  { view: 'settings', icon: 'settings', label: 'تنظیمات' },
  { view: 'appearance', icon: 'appearance', label: 'ظاهر' },
]

/**
 * Which nav item owns a view. Delisted views light the door they now live
 * behind (`اتصال‌ها` → Settings); `achievements` is a tab of the merged
 * challenges/achievements destination; `profile` is owned by the sidebar's
 * identity block, which checks the raw view itself. Everything else owns
 * itself. Callers compare against the result instead of the raw view, which
 * keeps "is this destination active?" in one place instead of three.
 */
const NAV_OWNER: Partial<Record<View, View>> = {
  achievements: 'challenges',
  connections: 'settings',
}
export function navOwner(view: View): View {
  return NAV_OWNER[view] ?? view
}
