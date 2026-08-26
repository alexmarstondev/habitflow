import { useEffect, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { createHabit, getDashboard, toggleHabit, type DashboardResponse } from '../api'
import Illustration from '../components/Illustration'

export default function HabitsPage() {
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [name, setName] = useState('')
  const [toast, setToast] = useState('')

  function load() { getDashboard().then(setDashboard).catch(() => undefined) }
  useEffect(() => { load() }, [])

  async function toggle(id: string) {
    if (!dashboard || busy || dashboard.selected_date !== dashboard.today) return
    setBusy(id)
    try {
      const result = await toggleHabit(id, dashboard.today)
      if (result.completed) {
        const habit = dashboard.habits.find((h) => h.id === id)
        setToast(`🔥 «${habit?.name ?? 'عادت'}» انجام شد!`)
        spawnXpFloat()
        window.setTimeout(() => setToast(''), 2500)
      }
      await load()
    } finally { setBusy(null) }
  }

  async function add() {
    if (!name.trim()) return
    await createHabit(name.trim())
    setName(''); setAddOpen(false); load()
  }

  const stats = dashboard?.stats
  const isToday = dashboard?.selected_date === dashboard?.today

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">DAILY COMMANDS</span><h1>عادت‌های <em>امروز</em></h1></div>
      <button className="quick-action" onClick={() => setAddOpen(true)}><Plus size={15} /> عادت جدید</button>
    </header>

    {stats && <div className="today-progress-line">
      <i style={{ width: `${stats.progress}%` }} />
      <span>{stats.completed_habits}/{stats.total_habits}</span>
    </div>}

    {!dashboard && <div className="skeleton-view"><div className="skel skel-card" /><div className="skel skel-card" /></div>}
    {dashboard && dashboard.habits.length === 0 && <div className="empty-state illustrated">
      <Illustration kind="growth" />
      <b>هنوز عادتی نساخته‌ای</b>
      <p>اولین عادتت را اضافه کن؛ زنجیره از همین امروز شروع می‌شود.</p>
    </div>}

    <div className="habit-list modern">
      {dashboard?.habits.map((habit, index) => (
        <button key={habit.id} className={`habit-row premium ${habit.completed ? 'done' : ''}`}
          disabled={!isToday || busy === habit.id}
          onClick={() => void toggle(habit.id)}>
          <span className="habit-number">{String(index + 1).padStart(2, '0')}</span>
          <span className="habit-copy"><b>{habit.name}</b>
            <small>{habit.completed ? '✓ انجام شد' : 'در انتظار اجرا'}
              {habit.streak ? ` · 🔥 ${habit.streak.current}/${habit.streak.best}` : ''}</small>
          </span>
          <span className="habit-check">{busy === habit.id
            ? <RefreshSpinner />
            : habit.completed && <Check size={16} strokeWidth={3} />}</span>
        </button>
      ))}
    </div>

    {addOpen && <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <span className="section-label">NEW HABIT</span><h2>عادت جدید</h2>
        <input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void add() }} placeholder="مثلاً مطالعهٔ ۱۰ دقیقه‌ای" />
        <button onClick={() => void add()} disabled={!name.trim()}><Plus size={15} /> افزودن</button>
      </div>
    </div>}

    {toast && <div className="xp-toast">{toast}</div>}
  </div>
}

function RefreshSpinner() {
  return <span className="mini-spinner" aria-label="…" />
}

/* +XP floating feedback anchored to the click position */
function spawnXpFloat() {
  if (document.documentElement.dataset.motion === 'reduced') return
  const float = document.createElement('span')
  float.className = 'xp-float'
  float.textContent = `+${20 + Math.floor(Math.random() * 3) * 5} XP`
  float.style.left = `${window.innerWidth / 2 - 20}px`
  float.style.top = `${window.innerHeight - 180}px`
  document.body.appendChild(float)
  window.setTimeout(() => float.remove(), 1100)
}
