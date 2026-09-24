import { useEffect, useMemo, useState } from 'react'
import { LockKeyhole, Trophy, Zap } from 'lucide-react'
import { getAchievements, type AchievementView } from '../api'

export default function AchievementsPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getAchievements>> | null>(null)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    getAchievements().then(setData).catch(() => setError('بارگذاری دستاوردها انجام نشد.'))
  }, [nonce])

  const items = useMemo(() => {
    if (!data) return []
    return data.achievements.filter((a) =>
      filter === 'all' || (a.category ?? 'consistency') === filter)
  }, [data, filter])

  if (!data && !error) return <div className="skeleton-view"><div className="skel skel-card" /></div>
  if (error) return <div className="error-state"><Trophy size={26} /><b>دستاوردها در دسترس نیستند</b><p>{error}</p><button className="btn secondary" onClick={() => { setError(''); setNonce((value) => value + 1) }}>تلاش دوباره</button></div>
  if (!data) return null

  const unlockedCount = data.unlocked_count
  const total = data.achievements.length
  const pct = total ? Math.round(unlockedCount / total * 100) : 0

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">ACHIEVEMENT VAULT · {unlockedCount}/{total}</span><h1>دستاوردها</h1></div>
      <Trophy className="decor" />
    </header>

    {/* summary first */}
    <section className="ach-summary glass">
      <div className="ach-summary-ring" role="img" aria-label={`${pct}%`}>
        <svg viewBox="0 0 84 84" width={84} height={84}>
          <circle cx="42" cy="42" r="36" className="ring-bg" />
          <circle cx="42" cy="42" r="36" className="ring-fg"
            strokeDasharray={2 * Math.PI * 36}
            strokeDashoffset={2 * Math.PI * 36 * (1 - pct / 100)} />
        </svg>
        <b>{pct}%</b>
      </div>
      <div>
        <b>{unlockedCount} از {total} دستاورد باز شده</b>
        <p><Zap size={12} /> مجموع پاداش قابل کسب: {data.total_xp_available.toLocaleString('fa-IR')} امتیاز — هر دستاورد فقط یک‌بار پاداش می‌دهد.</p>
      </div>
    </section>

    <div className="range-tabs">
      <button key="all" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>همه</button>
      {Object.entries(data.categories).filter(([key]) => key !== 'all').map(([key, label]) => (
        <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>
      ))}
    </div>

    <div className="ach-grid">
      {items.map((a) => <AchievementCard key={a.key} a={a} />)}
    </div>

    {items.length === 0 && (
      <div className="empty-state"><Trophy size={26} /><b>در این دسته هنوز دستاوردی نیست</b></div>
    )}
  </div>
}

function AchievementCard({ a }: { a: AchievementView }) {
  const progress = a.progress
  return <div className={`achievement-card premium ${a.unlocked ? 'unlocked' : ''}`}>
    <span className="ach-emoji" aria-hidden="true">{a.unlocked ? <Trophy size={20} /> : <LockKeyhole size={18} />}</span>
    <b>{a.title}</b>
    <small>{a.description}</small>

    {!a.unlocked && progress && progress.target > 1 && (
      <div className="ach-progress-track" aria-label={`پیشرفت ${progress.percent}%`}>
        <i style={{ width: `${progress.percent}%` }} />
        <small>{progress.current}/{progress.target}</small>
      </div>
    )}

    <div className="ach-foot">
      <span className="ach-xp-chip"><Zap size={12} /> +{a.xp ?? 25} امتیاز</span>
      {a.unlocked
        ? <time>{a.unlocked_at ? new Date(a.unlocked_at).toLocaleDateString('fa-IR') : ''}</time>
        : <i className="locked-tag"><LockKeyhole size={10} /> قفل</i>}
    </div>
  </div>
}