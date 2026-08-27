import {
  Activity, BarChart3, BookOpen, CalendarDays, Flame, Link2, Medal, Plug,
  Settings, Sparkles, Swords, Target, Timer, Trophy, User, Users,
  LayoutDashboard, ChevronLeft, ShieldCheck, type LucideIcon,
} from 'lucide-react'
import { BrandMark } from '../components/Brand'

export type View =
  | 'dashboard' | 'habits' | 'activity' | 'analytics' | 'goals'
  | 'challenges' | 'achievements' | 'focus' | 'connections'
  | 'groups' | 'calendar' | 'profile' | 'settings' | 'leaderboard' | 'admin'

type NavItem = { view: View; icon: LucideIcon; label: string; shortcut?: string }

export const NAV_ITEMS: NavItem[] = [
  { view: 'dashboard', icon: LayoutDashboard, label: 'داشبورد', shortcut: 'G D' },
  { view: 'habits', icon: Flame, label: 'عادت‌ها', shortcut: 'G H' },
  { view: 'activity', icon: Activity, label: 'فعالیت', shortcut: 'G A' },
  { view: 'leaderboard', icon: Medal, label: 'لیدربرد', shortcut: 'G L' },
  { view: 'analytics', icon: BarChart3, label: 'تحلیل', shortcut: 'G N' },
  { view: 'goals', icon: Target, label: 'اهداف', shortcut: 'G G' },
  { view: 'focus', icon: Timer, label: 'Focus Mode', shortcut: 'G F' },
  { view: 'challenges', icon: Swords, label: 'چالش‌ها', shortcut: 'G C' },
  { view: 'achievements', icon: Trophy, label: 'دستاوردها', shortcut: 'G T' },
  { view: 'connections', icon: Plug, label: 'Connections', shortcut: 'G X' },
  { view: 'groups', icon: Users, label: 'گروه‌ها', shortcut: 'G U' },
  { view: 'calendar', icon: CalendarDays, label: 'تقویم و یادداشت', shortcut: 'G K' },
  { view: 'profile', icon: User, label: 'پروفایل', shortcut: 'G P' },
  { view: 'settings', icon: Settings, label: 'تنظیمات', shortcut: 'G S' },
]

export const ADMIN_NAV_ITEM: NavItem = { view: 'admin', icon: ShieldCheck, label: 'پنل مدیریت', shortcut: 'G M' }

type SidebarProps = {
  view: View
  onNavigate: (view: View) => void
  collapsed: boolean
  onToggleCollapse: () => void
  levelEmoji?: string
  levelNumber?: number
  isAdmin?: boolean
}

export function Sidebar({ view, onNavigate, collapsed, onToggleCollapse, levelEmoji, levelNumber, isAdmin }: SidebarProps) {
  const items = isAdmin ? [...NAV_ITEMS, ADMIN_NAV_ITEM] : NAV_ITEMS
  return <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
    <div className="sidebar-brand">
      <BrandMark size={collapsed ? 30 : 34} />
      {!collapsed && (
        <div className="brand-copy">
          <b>HABIT<b className="accent">FLOW</b></b>
          <small>Growth OS</small>
        </div>
      )}
      <button className="collapse-btn" onClick={onToggleCollapse}
        aria-label={collapsed ? 'باز کردن منو' : 'جمع کردن منو'} title="Tab + B">
        <ChevronLeft size={15} />
      </button>
    </div>

    {levelNumber != null && !collapsed && (
      <div className="sidebar-level">
        <span>{levelEmoji}</span>
        <div><small>LEVEL</small><b>{levelNumber}</b></div>
      </div>
    )}

    <nav className="sidebar-nav" role="navigation" aria-label="ناوبری اصلی">
      {items.map(({ view: key, icon: Icon, label, shortcut }) => (
        <button
          key={key}
          className={`side-item ${view === key ? 'active' : ''}`}
          onClick={() => onNavigate(key)}
          data-tooltip={label}
          aria-current={view === key ? 'page' : undefined}
        >
          <Icon size={17} strokeWidth={1.7} />
          {!collapsed && <span>{label}</span>}
          {!collapsed && shortcut && <kbd>{shortcut}</kbd>}
        </button>
      ))}
    </nav>

    {!collapsed && (
      <div className="sidebar-foot">
        <BookOpen size={12} />
        <span>ساخته‌شده برای استمرار</span>
      </div>
    )}
  </aside>
}

export const MOBILE_NAV: { view: View; icon: LucideIcon; label: string }[] = [
  { view: 'dashboard', icon: LayoutDashboard, label: 'خانه' },
  { view: 'habits', icon: Flame, label: 'عادت‌ها' },
  { view: 'activity', icon: Activity, label: 'فعالیت' },
  { view: 'leaderboard', icon: Medal, label: 'لیدربرد' },
  { view: 'profile', icon: User, label: 'پروفایل' },
]

export { Sparkles, Link2 }
