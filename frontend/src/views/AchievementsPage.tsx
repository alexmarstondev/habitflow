import { useEffect, useMemo, useRef, useState } from 'react'
import { Trophy, Zap } from 'lucide-react'
import { getAchievements, type AchievementView } from '../api'
import { qk, useApiQuery } from '../queries'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Badge } from '../components/ui/Badge'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { ProgressRing } from '../components/ui/ProgressRing'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Toast } from '../components/ui/Toast'
import { formatNumber, percentOf, toFaDigits } from '../lib/format'
import { animateSuccess, useCountThrough } from '../lib/motion/anime'

export default function AchievementsPage() {
  const [filter, setFilter] = useState('all')
  const [justUnlocked, setJustUnlocked] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState('')
  const prevUnlocked = useRef<Set<string> | null>(null)
  const { data, isError, isFetching, refetch } = useApiQuery(qk.achievements, getAchievements)
  const failed = isError && !isFetching

  // A live unlock is a state change between refetches: reveal the card for
  // <=1.5s (stylesheet honours prefers-reduced-motion) and always toast.
  useEffect(() => {
    if (!data) return
    const now = new Set(data.achievements.filter((a) => a.unlocked).map((a) => a.key))
    const prev = prevUnlocked.current
    prevUnlocked.current = now
    if (!prev) return
    const fresh = [...now].filter((key) => !prev.has(key))
    if (fresh.length === 0) return
    const first = data.achievements.find((a) => a.key === fresh[0])
    setJustUnlocked(new Set(fresh))
    setToast(`دستاورد باز شد: ${first?.emoji ?? ''} ${first?.title ?? ''}`.trim())
    const clearAnim = window.setTimeout(() => setJustUnlocked(new Set()), 1600)
    const clearToast = window.setTimeout(() => setToast(''), 4000)
    return () => {
      window.clearTimeout(clearAnim)
      window.clearTimeout(clearToast)
    }
  }, [data])

  // The unlocked count ticks through the summary line on a live unlock.
  useCountThrough(data ? data.unlocked_count : null, '.ach-summary b .num',
    (v) => toFaDigits(String(Math.round(v))))
  // The XP chip pops on the freshly revealed card (runs after the render that
  // applied .just-unlocked; the card's own scale is stylesheet-owned).
  useEffect(() => {
    if (justUnlocked.size > 0) animateSuccess('.achievement-card.just-unlocked .ach-xp-chip')
  }, [justUnlocked])

  const items = useMemo(() => {
    if (!data) return []
    return data.achievements.filter((a) =>
      filter === 'all' || (a.category ?? 'consistency') === filter)
  }, [data, filter])

  if (!data && !failed) return <PageSkeleton stats />
  if (failed) return <ErrorState title="دستاوردها در دسترس نیستند" message="بارگذاری دستاوردها انجام نشد." icon={<Trophy size={26} />}
    action={<Button variant="secondary" onClick={() => void refetch()}>تلاش دوباره</Button>} />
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
        <b><span className="num">{toFaDigits(unlockedCount)}</span> از {toFaDigits(total)} دستاورد باز شده</b>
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
      {items.map((a, index) => <AchievementCard key={a.key} a={a} index={index} revealing={justUnlocked.has(a.key)} />)}
    </div>

    {items.length === 0 && (
      <EmptyState icon={<Trophy size={26} />} title="در این دسته هنوز دستاوردی نیست" />
    )}

    {toast && <Toast tone="ok" className="inline-toast" message={toast} />}
  </div>
}

type AchievementState = 'locked' | 'in-progress' | 'unlocked'

function stateOf(a: AchievementView): AchievementState {
  if (a.state === 'unlocked' || a.unlocked) return 'unlocked'
  if (a.state === 'in_progress') return 'in-progress'
  const percent = a.progress?.percent ?? 0
  return percent > 0 ? 'in-progress' : 'locked'
}

const STATE_LABELS: Record<AchievementState, string> = {
  unlocked: 'باز شده',
  'in-progress': 'در حال پیشرفت',
  locked: 'قفل',
}

function AchievementCard({ a, index, revealing = false }: { a: AchievementView; index: number; revealing?: boolean }) {
  const state = stateOf(a)
  const progress = a.progress
  return <div
    className={`achievement-card premium ${state}${revealing ? ' just-unlocked' : ''}`}
    data-index={index}
  >
    {/* The achievement's own glyph is its identity (Section 9.11 iconId):
        grey while locked, full colour once unlocked. */}
    <span className={`ach-emoji ${state}`} aria-hidden="true">{a.emoji}</span>
    <b>{a.title}</b>
    <small>{a.unlock_condition ?? a.description}</small>

    {state !== 'unlocked' && progress && progress.target > 1 && (
      <ProgressBar
        label={`${toFaDigits(progress.current)} / ${toFaDigits(progress.target)}`}
        value={progress.percent}
        showValue
      />
    )}

    <div className="ach-foot">
      <span className="ach-xp-chip"><Zap size={12} /> +{toFaDigits(a.xp ?? 25)} امتیاز</span>
      {state === 'unlocked'
        ? <time>{a.unlocked_at ? new Date(a.unlocked_at).toLocaleDateString('fa-IR') : ''}</time>
        : <Badge tone={state === 'in-progress' ? 'accent' : 'neutral'}>{STATE_LABELS[state]}</Badge>}
    </div>
  </div>
}
