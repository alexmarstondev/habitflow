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

export type NavItem = { view: View; icon: ZentraName; label: string; shortcut?: string }
export type NavSection = { title?: string; view?: View; items: NavItem[] }

/**
 * Four groups — پیگیری / بینش‌ها / اجتماع / حساب کاربری — in the order the
 * sidebar renders them. Icons are ZentraIcon names, so every destination keeps
 * one glyph for one meaning across the sidebar, the mobile bar and Home.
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
      { view: 'activity', icon: 'activity', label: 'فعالیت من', shortcut: 'G A' },
      // Calendar is a view onto history, not an account setting — it belongs
      // with the other places the past is read.
      { view: 'calendar', icon: 'calendar', label: 'تقویم', shortcut: 'G K' },
    ],
  },
  {
    title: 'اجتماع',
    items: [
      { view: 'leaderboard', icon: 'leaderboard', label: 'جدول امتیاز', shortcut: 'G R' },
      // Direct account-to-account friendships (the دوستان scope of the board
      // above is fed from here), so it sits with the other social destinations.
      { view: 'friends', icon: 'friends', label: 'دوستان', shortcut: 'G B' },
      // One destination for challenges and achievements (Section 22). The
      // page keeps both tabs; a second entry would be a duplicate door to the
      // same room, so the social group gains the space instead.
      { view: 'challenges', icon: 'challenge', label: 'رقابت و افتخار', shortcut: 'G Q' },
      { view: 'groups', icon: 'group', label: 'گروه‌ها', shortcut: 'G U' },
    ],
  },
  {
    title: 'حساب کاربری',
    items: [
      { view: 'profile', icon: 'profile', label: 'پروفایل', shortcut: 'G P' },
      { view: 'settings', icon: 'settings', label: 'تنظیمات', shortcut: 'G S' },
      { view: 'appearance', icon: 'appearance', label: 'ظاهر', shortcut: 'G T' },
      { view: 'connections', icon: 'connections', label: 'اتصال‌ها', shortcut: 'G O' },
    ],
  },
]

export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items)
export const ADMIN_NAV_ITEM: NavItem = { view: 'admin', icon: 'admin', label: 'پنل مدیریت', shortcut: 'G M' }

/** Bottom bar order: the five primary destinations first, the rest behind "بیشتر". */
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
 * Which nav item owns a view. `achievements` is a tab of the merged
 * challenges/achievements destination, so the single nav entry must light up
 * for it; every other view owns itself. Callers compare against the result
 * instead of the raw view, which keeps "is this destination active?" in one
 * place instead of three.
 */
const NAV_OWNER: Partial<Record<View, View>> = { achievements: 'challenges' }
export function navOwner(view: View): View {
  return NAV_OWNER[view] ?? view
}
