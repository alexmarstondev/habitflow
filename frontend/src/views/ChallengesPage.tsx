import { useEffect, useState } from 'react'
import { Award, CalendarDays, Clock, Crown, Globe, Medal, Star, Swords, Trophy, Users } from 'lucide-react'
import { getChallenges, type ChallengeItem } from '../api'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { formatNumber } from '../lib/format'

export default function ChallengesPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getChallenges>> | null>(null)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)
  const [status, setStatus] = useState<'all' | 'upcoming' | 'active' | 'completed'>('all')

  useEffect(() => {
    getChallenges().then(setData).catch(() => setError('بارگذاری چالش‌ها انجام نشد.'))
  }, [nonce])

  if (!data && !error) return <PageSkeleton />
  if (error) return <ErrorState title="چالش‌ها در دسترس نیستند" message={error} icon={<Swords size={26} />}
    action={<Button variant="secondary" onClick={() => { setError(''); setNonce((value) => value + 1) }}>تلاش دوباره</Button>} />
  if (!data) return null

  const official = data.official.filter((item) => status === 'all' || (status === 'completed' ? item.status === 'completed' || item.status === 'ended' : item.status === status))
  const groups = data.groups.filter((item) => status === 'all' || (status === 'completed' ? item.status === 'completed' || item.status === 'ended' : item.status === status))

  // featured = the first active official challenge (weekly), else season
  const featured = official.find((c) => c.status === 'active' && c.id.startsWith('weekly:'))
    ?? official.find((c) => c.status === 'active')
  const restOfficial = featured ? official.filter((c) => c.id !== featured.id) : official
  const activeGroups = groups.filter((g) => g.status === 'active')
  const endedGroups = groups.filter((g) => g.status !== 'active')

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">COMPETE & WIN</span><h1>چالش‌ها <em>و رقابت</em></h1></div>
    </header>
    <p className="page-sub">چالش‌های رسمی زنترا و رقابت گروه‌های واقعی خودت — همه از یک منبع مشخص.</p>
    <div className="range-tabs challenge-status-tabs"><SegmentedControl label="وضعیت چالش‌ها" value={status} onChange={setStatus} options={([['all', 'همه'], ['upcoming', 'آینده'], ['active', 'فعال'], ['completed', 'تکمیل‌شده']] as const).map(([value, label]) => ({ value, label }))} /></div>

    {/* ---- Featured challenge ---- */}
    {featured && <ChallengeCard challenge={featured} featured />}

    {!featured && restOfficial.length === 0 && activeGroups.length === 0 && (
      <EmptyState
        icon={<Swords size={26} />}
        title="چالش فعالی وجود ندارد"
        description="چالش هفته به‌صورت خودکار هر شنبه شروع می‌شود؛ یا ربات را به یک گروه اضافه کن تا چالش گروهی بسازی."
      />
    )}

    {/* ---- Official challenges ---- */}
    {restOfficial.length > 0 && <>
      <div className="section-head"><div><span className="section-label">OFFICIAL</span><h2><Globe size={14} /> چالش‌های رسمی زنترا</h2></div></div>
      <div className="challenge-grid">
        {restOfficial.map((c) => <ChallengeCard key={c.id} challenge={c} />)}
      </div>
    </>}

    {/* ---- Group challenges ---- */}
    {activeGroups.length > 0 && <>
      <div className="section-head"><div><span className="section-label">GROUP BATTLES</span><h2><Users size={14} /> چالش گروهی</h2></div></div>
      <div className="challenge-grid">
        {activeGroups.map((c) => <ChallengeCard key={c.id} challenge={c} />)}
      </div>
    </>}

    {endedGroups.length > 0 && <>
      <div className="section-head"><div><span className="section-label">ENDED</span><h2>پایان‌یافته</h2></div></div>
      <div className="challenge-grid muted">
        {endedGroups.map((c) => <ChallengeCard key={c.id} challenge={c} />)}
      </div>
    </>}
  </div>
}

function ChallengeCard({ challenge: c, featured = false }: { challenge: ChallengeItem; featured?: boolean }) {
  const pct = c.target
    ? Math.min(100, Math.round((c.progress ?? 0) / c.target * 100))
    : null
  return <section className={`challenge-card big ${featured ? 'featured glass' : ''} ${c.status === 'completed' ? 'done' : ''}`}>
    <div className="challenge-head">
      <span className="challenge-source">{c.source === 'official' ? <><Swords size={12} /> رسمی</> : <><Users size={12} /> گروهی</>}</span>
      {c.status === 'completed' && <i className="challenge-done"><Award size={12} /> تکمیل شد</i>}
      {c.status === 'ended' && <i className="chip-off">پایان‌یافته</i>}
      {featured && c.status !== 'completed' && <i className="chip-on">چالش این هفته</i>}
    </div>
    <h3>{c.title}</h3>
    <p>{c.description}</p>
    {/* The goal is part of the card, not hidden in a tooltip (Section 9.10). */}
    {c.goal && <small className="challenge-goal">هدف: {c.goal}</small>}

    {pct != null && (
      <div className="goal-progress-line big" aria-label={`${pct}%`}>
        <i style={{ width: `${pct}%` }} />
      </div>
    )}

    <div className="challenge-meta">
      {c.target != null && <span>{c.progress ?? 0} / {c.target}</span>}
      {c.duration_days != null && (
        <span><CalendarDays size={12} /> {c.duration_days} روزه</span>
      )}
      {(c.start_date || c.end_date) && (
        <span>{c.start_date ?? ''}{c.end_date ? ` → ${c.end_date}` : ''}</span>
      )}
      {c.deadline && <span><Clock size={12} /> ددلاین {c.deadline}</span>}
      {c.member_count != null && <span><Users size={12} /> {c.member_count} عضو</span>}
      {c.participant_count != null && c.member_count == null && <span><Users size={12} /> {c.participant_count} شرکت‌کننده</span>}
      {c.my_submitted != null && (c.my_submitted
        ? <span className="ok">✓ امروز تحویل دادی</span>
        : <span>امروز هنوز تحویل نشده است</span>)}
      {!!c.xp_reward && <span className="reward">پاداش: <Star size={12} /> +{c.xp_reward} امتیاز</span>}
      {c.rank != null && <span><Crown size={12} /> رتبه #{c.rank}</span>}
    </div>

    {c.top && c.top.length > 0 && (
      <ol className="season-top-listed">
        {c.top.slice(0, 5).map((row) => (
          <li key={row.rank}>
            <span>{[<Medal size={14} key="1" />, <Medal size={14} key="2" />, <Medal size={14} key="3" />][row.rank - 1] ?? `#${row.rank}`}</span>
            {row.name}
            <i>{formatNumber(row.xp)} امتیاز</i>
          </li>
        ))}
      </ol>
    )}

    {c.source === 'official' && !featured && c.id.startsWith('season:') && (
      <small className="season-note"><Trophy size={11} /> پایان فصل فقط رتبه‌بندی را ریست می‌کند؛ امتیاز رشد lifetime و نشان‌ها می‌مانند.</small>
    )}
  </section>
}