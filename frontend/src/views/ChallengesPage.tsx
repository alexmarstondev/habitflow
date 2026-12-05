import { useEffect, useRef, useState } from 'react'
import { Award, CalendarDays, Clock, Crown, Globe, Medal, Star, Swords, Trophy, Users } from 'lucide-react'
import { getChallenges, type ChallengeItem } from '../api'
import { qk, useApiQuery } from '../queries'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Button } from '../components/ui/Button'
import { ProgressBar } from '../components/ui/ProgressBar'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Avatar } from '../components/ui/Avatar'
import { formatNumber, percentOf, toFaDigits } from '../lib/format'
import { animateSuccess, useCountThrough } from '../lib/motion/anime'

const CATEGORY_LABELS: Record<string, string> = {
  focus: 'تمرکز',
  study: 'مطالعه',
  habits: 'عادت‌ها',
  consistency: 'استمرار',
  health: 'سلامت',
  community: 'اجتماع',
}

export default function ChallengesPage() {
  const [status, setStatus] = useState<'all' | 'upcoming' | 'active' | 'completed'>('all')
  const { data, isError, isFetching, refetch } = useApiQuery(qk.challenges, getChallenges)
  // A refetch keeps `isError` set until it resolves, so treat "failing right
  // now" as distinct from "failed" to keep the retry spinner the old nonce
  // counter used to produce.
  const failed = isError && !isFetching

  // The featured card's count ticks through when a refetch moves its progress;
  // the bar width below it stays CSS-owned.
  const featuredItem = data?.official.find((c) => c.status === 'active' && c.id.startsWith('weekly:'))
    ?? data?.official.find((c) => c.status === 'active')
  useCountThrough(featuredItem && (featuredItem.target ?? 0) > 0 ? featuredItem.progress ?? 0 : null,
    '.challenge-card.featured .progressbar-head span',
    (v) => `${toFaDigits(String(Math.round(v)))} / ${toFaDigits(String(featuredItem?.target ?? 0))}${featuredItem?.unit ? ` ${featuredItem.unit}` : ''}`)

  // Completion feedback: a challenge that flips to completed between refetches
  // pops its «تکمیل شد» chip (bootstrap pass is skipped).
  const prevCompleted = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!data) return
    const now = new Set([...data.official, ...data.groups]
      .filter((c) => c.status === 'completed').map((c) => c.id))
    const prev = prevCompleted.current
    prevCompleted.current = now
    if (!prev) return
    for (const id of now) {
      if (!prev.has(id)) animateSuccess(`[data-challenge="${id}"] .challenge-done`)
    }
  }, [data])

  if (!data && !failed) return <PageSkeleton />
  if (failed) return <ErrorState title="چالش‌ها در دسترس نیستند" message="بارگذاری چالش‌ها انجام نشد." icon={<Swords size={24} />}
    action={<Button variant="secondary" onClick={() => void refetch()}>تلاش دوباره</Button>} />
  if (!data) return null

  const official = data.official.filter((item) => status === 'all' || (status === 'completed' ? item.status === 'completed' || item.status === 'ended' : item.status === status))
  const groups = data.groups.filter((item) => status === 'all' || (status === 'completed' ? item.status === 'completed' || item.status === 'ended' : item.status === status))

  // featured = the first active official challenge (weekly), else season
  const featured = official.find((c) => c.status === 'active' && c.id.startsWith('weekly:'))
    ?? official.find((c) => c.status === 'active')
  const restOfficial = featured ? official.filter((c) => c.id !== featured.id) : official
  const activeGroups = groups.filter((g) => g.status === 'active')
  const endedGroups = groups.filter((g) => g.status !== 'active')

  // Panel of the merged challenges/achievements destination: no page header
  // here, CompetitionPage owns the one header and the tab bar.
  return <div className="page-panel">
    <SegmentedControl label="وضعیت چالش‌ها" value={status} onChange={setStatus} options={([['all', 'همه'], ['upcoming', 'آینده'], ['active', 'فعال'], ['completed', 'تکمیل‌شده']] as const).map(([value, label]) => ({ value, label }))} />

    {/* ---- Featured challenge ---- */}
    {featured && <ChallengeCard challenge={featured} featured />}

    {!featured && restOfficial.length === 0 && activeGroups.length === 0 && (
      <EmptyState
        icon={<Swords size={24} />}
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
  // "3 / 0" is not a ratio — hide the count whenever the goal itself is empty
  // or zero, and let percentOf decide what the bar shows instead.
  const hasTarget = (c.target ?? 0) > 0
  return <section data-challenge={c.id} className={`challenge-card big ${featured ? 'featured glass' : ''} ${c.status === 'completed' ? 'done' : ''}`}>
    <div className="challenge-head">
      <span className="challenge-source">{c.source === 'official' ? <><Swords size={14} /> رسمی</> : <><Users size={14} /> گروهی</>}</span>
      {c.category && CATEGORY_LABELS[c.category] && <i className="challenge-cat">{CATEGORY_LABELS[c.category]}</i>}
      {c.status === 'completed' && <i className="challenge-done"><Award size={14} /> تکمیل شد</i>}
      {c.status === 'ended' && <i className="chip-off">پایان‌یافته</i>}
      {featured && c.status !== 'completed' && <i className="chip-on">چالش این هفته</i>}
    </div>
    {/* The featured card sits ABOVE the first section heading, so it carries the
        h2 level: an h3 here made the page read h1 → h3 → h2 (Lighthouse
        heading-order). Every other card stays an h3 under its section's h2. */}
    {featured ? <h2>{c.title}</h2> : <h3>{c.title}</h3>}
    <p>{c.description}</p>
    {/* The goal is part of the card, not hidden in a tooltip (Section 9.10). */}
    {c.goal && <small className="challenge-goal">هدف: {c.goal}</small>}

    {c.target != null && (
      <ProgressBar
        value={percentOf(c.progress ?? 0, c.target ?? 0)}
        label={hasTarget ? `${toFaDigits(String(c.progress ?? 0))} / ${toFaDigits(String(c.target))}${c.unit ? ` ${c.unit}` : ''}` : undefined}
        showValue
      />
    )}

    <div className="challenge-meta">
      {c.duration_days != null && (
        <span><CalendarDays size={14} /> {toFaDigits(String(c.duration_days))} روزه</span>
      )}
      {(c.start_date || c.end_date) && (
        <span>{toFaDigits(c.start_date ?? '')}{c.end_date ? ` → ${toFaDigits(c.end_date)}` : ''}</span>
      )}
      {c.deadline && <span><Clock size={14} /> ددلاین {toFaDigits(c.deadline)}</span>}
      {c.member_count != null && <span><Users size={14} /> {toFaDigits(String(c.member_count))} عضو</span>}
      {c.participant_count != null && c.member_count == null && <span><Users size={14} /> {toFaDigits(String(c.participant_count))} شرکت‌کننده</span>}
      {c.my_submitted != null && (c.my_submitted
        ? <span className="ok">✓ امروز تحویل دادی</span>
        : <span>امروز هنوز تحویل نشده است</span>)}
      {!!c.xp_reward && <span className="reward">پاداش: <Star size={14} /> +{toFaDigits(String(c.xp_reward))} امتیاز</span>}
      {c.rank != null && <span><Crown size={14} /> رتبه #{toFaDigits(String(c.rank))}</span>}
    </div>

    {!!c.participant_avatars?.length && (
      <div className="challenge-avatars">
        {c.participant_avatars.slice(0, 4).map((person, index) => (
          <Avatar key={`${person.name}-${index}`} photoUrl={person.photo_url} name={person.name} size={26} />
        ))}
      </div>
    )}

    {c.top && c.top.length > 0 && (
      <ol className="season-top-listed">
        {c.top.slice(0, 5).map((row) => (
          <li key={row.rank}>
            <span>{[<Medal size={14} key="1" />, <Medal size={14} key="2" />, <Medal size={14} key="3" />][row.rank - 1] ?? `#${toFaDigits(String(row.rank))}`}</span>
            {row.name}
            <i>{formatNumber(row.xp)} امتیاز</i>
          </li>
        ))}
      </ol>
    )}

    {c.source === 'official' && !featured && c.id.startsWith('season:') && (
      <small className="season-note"><Trophy size={14} /> پایان فصل فقط رتبه‌بندی را ریست می‌کند؛ امتیاز رشد اصلی و نشان‌ها می‌مانند.</small>
    )}
  </section>
}