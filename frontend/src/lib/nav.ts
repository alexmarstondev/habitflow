import {
  Apple, BarChart3, CalendarDays, ClipboardCheck, Flame, LayoutDashboard,
  Palette, ShieldCheck, Timer, User, Users, type LucideIcon,
} from 'lucide-react'

export type View =
  | 'dashboard' | 'habits' | 'activity' | 'analytics' | 'checklist'
  | 'challenges' | 'achievements' | 'focus' | 'connections'
  | 'groups' | 'calendar' | 'profile' | 'settings' | 'leaderboard' | 'admin'
  | 'progress' | 'calories'

export type NavItem = { view: View; icon: LucideIcon; label: string; shortcut?: string }

export type NavSection = { title?: string; view?: View; items: NavItem[] }

export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'TRACK',
    items: [
      { view: 'dashboard', icon: LayoutDashboard, label: 'خانه', shortcut: 'G D' },
      { view: 'habits', icon: Flame, label: 'عادت‌ها', shortcut: 'G H' },
      { view: 'checklist', icon: ClipboardCheck, label: 'چک‌لیست', shortcut: 'G C' },
      { view: 'focus', icon: Timer, label: 'تمرکز', shortcut: 'G F' },
      { view: 'calories', icon: Apple, label: 'کالری‌شمار', shortcut: 'G L' },
    ],
  },
  {
    title: 'INSIGHTS',
    items: [
      { view: 'progress', icon: BarChart3, label: 'پیشرفت', shortcut: 'G N' },
      { view: 'groups', icon: Users, label: 'گروه‌ها', shortcut: 'G U' },
      { view: 'calendar', icon: CalendarDays, label: 'تقویم', shortcut: 'G K' },
    ],
  },
  {
    title: 'ACCOUNT',
    items: [
      { view: 'profile', icon: User, label: 'پروفایل', shortcut: 'G P' },
      { view: 'settings', icon: Palette, label: 'ظاهر و تنظیمات', shortcut: 'G S' },
    ],
  },
]

export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items)

export const ADMIN_NAV_ITEM: NavItem = { view: 'admin', icon: ShieldCheck, label: 'پنل مدیریت', shortcut: 'G M' }

export const MOBILE_NAV: NavItem[] = [
  { view: 'dashboard', icon: LayoutDashboard, label: 'خانه' },
  { view: 'habits', icon: Flame, label: 'عادت‌ها' },
  { view: 'checklist', icon: ClipboardCheck, label: 'چک‌لیست' },
  { view: 'focus', icon: Timer, label: 'تمرکز' },
  { view: 'progress', icon: BarChart3, label: 'پیشرفت' },
  { view: 'groups', icon: Users, label: 'گروه‌ها' },
  { view: 'calendar', icon: CalendarDays, label: 'تقویم' },
  { view: 'calories', icon: Apple, label: 'کالری‌شمار' },
  { view: 'profile', icon: User, label: 'پروفایل' },
  { view: 'settings', icon: Palette, label: 'ظاهر و تنظیمات' },
]