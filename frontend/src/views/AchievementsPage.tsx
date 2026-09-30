import { useEffect, useMemo, useState } from 'react'
import { LockKeyhole, Trophy, Zap } from 'lucide-react'
import { getAchievements, type AchievementView } from '../api'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Badge } from '../components/ui/Badge'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { ProgressRing } from '../components/ProgressRing'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { formatNumber, percentOf } from '../lib/format'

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

  if (!data && !error) return <PageSkeleton stats />
  if (error) return <ErrorState title="دستاوردها در دسترس نیستند" message={error} icon={<Trophy size={26} />}
    action={<Button variant="secondary" onClick={() => { setError(''); setNonce((value) => value + 1) }}>تلاش دوباره</Button>} />
  if (!data) return null

  const unlockedCount = data.unlocked_count
  const total = data.achievements.length
  const pct = percentOf(unlockedCount, total)

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">ACHIEVEMENT VAULT · {unlockedCount}/{total}</span><h1>دستاوردها</h1></div>
      <Trophy className="decor" />
    </header>

    {/* summary first */}
    <section className="ach-summary glass">
      <ProgressRing value={pct} size={84} className="ach-summary-ring" />
      <div>
        <b>{unlockedCount} از {total} دستاورد باز شده</b>
        <p><Zap size={12} /> مجموع پاداش قابل کسب: {formatNumber(data.total_xp_available)} امتیاز — هر دستاورد فقط یک‌بار پاداش می‌دهد.</p>
      </div>
    </section>

    <div className="range-tabs">
      <SegmentedControl label="دسته" value={filter} onChange={setFilter} options={[
        { value: 'all', label: 'همه' },
        ...Object.entries(data.categories).filter(([key]) => key !== 'all').map(([value, label]) => ({ value, label })),
      ]} />
    </div>

    <div className="ach-grid">
      {items.map((a, index) => <AchievementCard key={a.key} a={a} index={index} />)}
    </div>

    {items.length === 0 && (
      <EmptyState icon={<Trophy size={26} />} title="در این دسته هنوز دستاوردی نیست" />
    )}
  </div>
}

type AchievementState = 'locked' | 'in-progress' | 'unlocked'

function stateOf(a: AchievementView): AchievementState {
  if (a.unlocked) return 'unlocked'
  const percent = a.progress?.percent ?? 0
  return percent > 0 ? 'in-progress' : 'locked'
}

const STATE_LABELS: Record<AchievementState, string> = {
  unlocked: 'باز شده',
  'in-progress': 'در حال پیشرفت',
  locked: 'قفل',
}

function AchievementCard({ a, index }: { a: AchievementView; index: number }) {
  const state = stateOf(a)
  const progress = a.progress
  return <div
    className={`achievement-card premium ${state}`}
    // A brief settle-and-reveal on mount, staggered and <=1.2s (Appendix A.3).
    // The stylesheet disables it entirely under prefers-reduced-motion.
    style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
  >
    <span className="ach-emoji" aria-hidden="true">{state === 'unlocked' ? <Trophy size={20} /> : state === 'in-progress' ? <Zap size={18} /> : <LockKeyhole size={18} />}</span>
    <b>{a.title}</b>
    <small>{a.description}</small>

    {state !== 'unlocked' && progress && progress.target > 1 && (
      <ProgressBar label={`پیشرفت`} value={progress.percent} showValue />
    )}

    <div className="ach-foot">
      <span className="ach-xp-chip"><Zap size={12} /> +{a.xp ?? 25} امتیاز</span>
      {state === 'unlocked'
        ? <time>{a.unlocked_at ? new Date(a.unlocked_at).toLocaleDateString('fa-IR') : ''}</time>
        : <Badge tone={state === 'in-progress' ? 'accent' : 'neutral'}>{STATE_LABELS[state]}</Badge>}
    </div>
  </div>
}