import type { ZentraName } from '../components/ui/ZentraIcon'

export type View =
  | 'dashboard' | 'habits' | 'activity' | 'analytics' | 'checklist'
  | 'challenges' | 'achievements' | 'focus' | 'connections'
  | 'groups' | 'calendar' | 'profile' | 'settings' | 'appearance' | 'leaderboard' | 'admin'
  | 'progress' | 'calories' | 'landing'

export type NavItem = { view: View; icon: ZentraName; label: string; shortcut?: string; soon?: boolean }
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
      { view: 'calories', icon: 'calories', label: 'کالری‌شمار', shortcut: 'G L', soon: true },
    ],
  },
  {
    title: 'بینش‌ها',
    items: [
      { view: 'progress', icon: 'progress', label: 'پیشرفت', shortcut: 'G N' },
      { view: 'activity', icon: 'activity', label: 'فعالیت من', shortcut: 'G A' },
    ],
  },
  {
    title: 'اجتماع',
    items: [
      { view: 'leaderboard', icon: 'leaderboard', label: 'جدول امتیاز', shortcut: 'G R' },
      { view: 'challenges', icon: 'challenge', label: 'چالش‌ها', shortcut: 'G Q' },
      { view: 'achievements', icon: 'achievement', label: 'دستاوردها', shortcut: 'G V' },
      { view: 'groups', icon: 'group', label: 'گروه‌ها', shortcut: 'G U' },
    ],
  },
  {
    title: 'حساب کاربری',
    items: [
      { view: 'profile', icon: 'profile', label: 'پروفایل', shortcut: 'G P' },
      { view: 'settings', icon: 'settings', label: 'تنظیمات', shortcut: 'G S' },
      { view: 'appearance', icon: 'appearance', label: 'ظاهر', shortcut: 'G T' },
      { view: 'calendar', icon: 'calendar', label: 'تقویم', shortcut: 'G K' },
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
  { view: 'challenges', icon: 'challenge', label: 'چالش‌ها' },
  { view: 'achievements', icon: 'achievement', label: 'دستاوردها' },
  { view: 'groups', icon: 'group', label: 'گروه‌ها' },
  { view: 'calendar', icon: 'calendar', label: 'تقویم' },
  { view: 'connections', icon: 'connections', label: 'اتصال‌ها' },
  { view: 'profile', icon: 'profile', label: 'پروفایل' },
  { view: 'settings', icon: 'settings', label: 'تنظیمات' },
  { view: 'appearance', icon: 'appearance', label: 'ظاهر' },
]
