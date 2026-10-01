import {
  Activity, Apple, BarChart3, CalendarDays, ClipboardCheck, Flame, GitBranch,
  LayoutDashboard, Medal, Palette, Settings, ShieldCheck, Target, Timer, Trophy, User,
  Users, type LucideIcon,
} from 'lucide-react'

export type View =
  | 'dashboard' | 'habits' | 'activity' | 'analytics' | 'checklist'
  | 'challenges' | 'achievements' | 'focus' | 'connections'
  | 'groups' | 'calendar' | 'profile' | 'settings' | 'appearance' | 'leaderboard' | 'admin'
  | 'progress' | 'calories'

export type NavItem = { view: View; icon: LucideIcon; label: string; shortcut?: string }
export type NavSection = { title?: string; view?: View; items: NavItem[] }

/**
 * Four groups, in the order the sidebar renders them (Section 15). Section
 * titles are Persian like every other label — the destinations are unchanged,
 * only regrouped so the user never weighs fifteen equal-weight items at once.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'پیگیری',
    items: [
      { view: 'dashboard', icon: LayoutDashboard, label: 'خانه', shortcut: 'G D' },
      { view: 'habits', icon: Flame, label: 'عادت‌ها', shortcut: 'G H' },
      { view: 'checklist', icon: ClipboardCheck, label: 'چک‌لیست', shortcut: 'G C' },
      { view: 'focus', icon: Timer, label: 'تمرکز', shortcut: 'G F' },
      { view: 'calories', icon: Apple, label: 'کالری‌شمار', shortcut: 'G L' },
    ],
  },
  {
    title: 'بینش‌ها',
    items: [
      { view: 'progress', icon: BarChart3, label: 'پیشرفت', shortcut: 'G N' },
      { view: 'activity', icon: Activity, label: 'فعالیت من', shortcut: 'G A' },
      { view: 'analytics', icon: Target, label: 'تحلیل‌ها', shortcut: 'G Y' },
    ],
  },
  {
    title: 'اجتماع',
    items: [
      { view: 'leaderboard', icon: Trophy, label: 'جدول امتیاز', shortcut: 'G R' },
      { view: 'challenges', icon: Medal, label: 'چالش‌ها', shortcut: 'G Q' },
      { view: 'achievements', icon: Trophy, label: 'دستاوردها', shortcut: 'G V' },
      { view: 'groups', icon: Users, label: 'گروه‌ها', shortcut: 'G U' },
    ],
  },
  {
    title: 'حساب کاربری',
    items: [
      { view: 'calendar', icon: CalendarDays, label: 'تقویم', shortcut: 'G K' },
      { view: 'connections', icon: GitBranch, label: 'اتصال‌ها', shortcut: 'G O' },
      { view: 'profile', icon: User, label: 'پروفایل', shortcut: 'G P' },
      { view: 'settings', icon: Settings, label: 'تنظیمات', shortcut: 'G S' },
      { view: 'appearance', icon: Palette, label: 'ظاهر', shortcut: 'G T' },
    ],
  },
]

export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items)
export const ADMIN_NAV_ITEM: NavItem = { view: 'admin', icon: ShieldCheck, label: 'پنل مدیریت', shortcut: 'G M' }

/** Bottom bar order: the five primary destinations first, the rest behind "بیشتر". */
export const MOBILE_NAV: NavItem[] = [
  { view: 'dashboard', icon: LayoutDashboard, label: 'خانه' },
  { view: 'habits', icon: Flame, label: 'عادت‌ها' },
  { view: 'checklist', icon: ClipboardCheck, label: 'چک‌لیست' },
  { view: 'focus', icon: Timer, label: 'تمرکز' },
  { view: 'calories', icon: Apple, label: 'کالری‌شمار' },
  { view: 'progress', icon: BarChart3, label: 'پیشرفت' },
  { view: 'activity', icon: Activity, label: 'فعالیت' },
  { view: 'analytics', icon: Target, label: 'تحلیل‌ها' },
  { view: 'leaderboard', icon: Trophy, label: 'امتیازها' },
  { view: 'challenges', icon: Medal, label: 'چالش‌ها' },
  { view: 'achievements', icon: Trophy, label: 'دستاوردها' },
  { view: 'groups', icon: Users, label: 'گروه‌ها' },
  { view: 'calendar', icon: CalendarDays, label: 'تقویم' },
  { view: 'connections', icon: GitBranch, label: 'اتصال‌ها' },
  { view: 'profile', icon: User, label: 'پروفایل' },
  { view: 'settings', icon: Settings, label: 'تنظیمات' },
  { view: 'appearance', icon: Palette, label: 'ظاهر' },
]
