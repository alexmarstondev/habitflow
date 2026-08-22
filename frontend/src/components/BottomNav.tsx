import { Activity, CalendarDays, FileText, LayoutGrid } from 'lucide-react'

type View = 'today' | 'calendar' | 'stats' | 'notes'
type BottomNavProps = { view: View; onChange: (view: View) => void }

export function BottomNav({ view, onChange }: BottomNavProps) {
  const items: [View, typeof Activity, string][] = [['today', Activity, 'امروز'], ['calendar', CalendarDays, 'تقویم'], ['stats', LayoutGrid, 'آمار'], ['notes', FileText, 'یادداشت']]
  return <nav className="bottom-nav">{items.map(([key, Icon, label]) => <button className={view === key ? 'active' : ''} key={key} onClick={() => onChange(key)} aria-current={view === key ? 'page' : undefined}><Icon size={18} strokeWidth={1.5} /><span>{label}</span></button>)}</nav>
}
