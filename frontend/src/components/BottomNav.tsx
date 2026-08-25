import { Activity, BarChart3, CalendarDays, FileText, Trophy } from 'lucide-react'

export type View = 'today' | 'calendar' | 'stats' | 'notes' | 'profile' | 'groups'
type BottomNavProps = { view: View; onChange: (view: View) => void }

export function BottomNav({ view, onChange }: BottomNavProps) {
  const items: [View, typeof Activity, string][] = [
    ['today', Activity, 'امروز'],
    ['calendar', CalendarDays, 'تقویم'],
    ['groups', Trophy, 'گروه'],
    ['profile', BarChart3, 'پروفایل'],
    ['notes', FileText, 'یادداشت'],
  ]
  return <nav className="bottom-nav">{items.map(([key, Icon, label]) => <button className={view === key ? 'active' : ''} key={key} onClick={() => onChange(key)} aria-current={view === key ? 'page' : undefined}><Icon size={18} strokeWidth={1.5} /><span>{label}</span></button>)}</nav>
}
