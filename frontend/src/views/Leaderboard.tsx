import { useEffect, useRef, useState } from 'react'
import { Crown, Flame, Medal, Sparkles, Trophy, Users } from 'lucide-react'
import {
  getLeaderboard, getMe,
  type LeaderboardScope,
  type LeaderboardRow,
} from '../api'
import { qk, useApiQuery } from '../queries'
import { Avatar } from '../components/ui/Avatar'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Badge } from '../components/ui/Badge'
import { formatNumber, toFaDigits } from '../lib/format'
import { animateNumber, animateSuccess } from '../lib/motion/anime'

const PERIODS: { key: 'today' | 'week' | 'month' | 'all'; label: string }[] = [
  { key: 'today', label: 'امروز' },
  { key: 'week', label: 'هفته' },
  { key: 'month', label: 'ماه' },
  { key: 'all', label: 'کل' },
]

const SCOPES: { key: LeaderboardScope; label: string }[] = [
  { key: 'global', label: 'همه' },
  { key: 'friends', label: 'دوستان' },
  { key: 'group', label: 'گروه' },
]

function xp(n: number) {
  return formatNumber(n)
}

function Row({ row, me }: { row: LeaderboardRow; me: boolean }) {
  return (
    <div className={`lb-row ${me ? 'lb-row--me' : ''}`} data-lb={row.user_id} aria-current={me ? 'true' : undefined}>
      <span className={`lb-rank lb-rank--${row.rank <= 3 ? row.rank : 'n'}`}>{toFaDigits(String(row.rank))}</span>
      <Avatar photoUrl={row.photo_url} name={row.name} size={42} />
      <div className="lb-id">
        <b>{row.name} {me && <Badge tone="accent">شما</Badge>}</b>
        {row.username && <small>@{row.username}</small>}
      </div>
      <span className="lb-badge" title={`سطح ${toFaDigits(String(row.level))}`}><Sparkles size={14} /> {toFaDigits(String(row.level))}</span>
      <span className="lb-streak" title="استریک"><Flame size={14} /> {toFaDigits(String(row.streak))}</span>
      <b className="lb-xp">{xp(row.xp)} امتیاز</b>
    </div>
  )
}

export function LeaderboardPage() {
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'all'>('all')
  const [scope, setScope] = useState<LeaderboardScope>('global')

  const { data: me } = useApiQuery(qk.me, getMe)
  const meId = me ? String(me.user_id) : ''

  const { data, isError, isFetching, refetch } = useApiQuery(
    qk.leaderboard(period, scope), () => getLeaderboard(period, scope))

  // The query owns loading/error now: a new period or scope is a new key, so it
  // starts blank and error-free without the manual setLoading/setError resets.
  const failed = isError && !isFetching
  const loading = isFetching || (!data && !failed)
  const error = failed ? 'بارگذاری جدول امتیازات ناموفق بود.' : ''

  // Only rows the refetch actually moved animate: their XP ticks through and
  // a changed rank pops its badge — the rest of the list stays still.
  const prevRows = useRef<Map<string, { xp: number; rank: number }> | null>(null)
  useEffect(() => {
    if (!data) return
    const rows = [...(data.top3 ?? []), ...(data.window ?? [])]
    const prev = prevRows.current
    prevRows.current = new Map(rows.map((row) => [String(row.user_id), { xp: row.xp, rank: row.rank }]))
    if (!prev) return
    for (const row of rows) {
      const before = prev.get(String(row.user_id))
      if (!before || (before.xp === row.xp && before.rank === row.rank)) continue
      const cell = document.querySelector(`[data-lb="${row.user_id}"]`)
      if (before.xp !== row.xp) {
        animateNumber(before.xp, row.xp,
          cell?.querySelector('.lb-xp') ?? cell?.querySelector('.lb-podium__xp') ?? null,
          { format: (v) => `${formatNumber(Math.round(v))} امتیاز` })
      }
      if (before.rank !== row.rank) animateSuccess(`[data-lb="${row.user_id}"] .lb-rank`)
    }
  }, [data])

  const contextRows = data?.window ?? []
  const top3 = data?.top3 ?? []
  const showPodium = top3.length === 3
  const listRows = showPodium ? contextRows.filter((row) => row.rank > 3) : contextRows

  return (
    <div className="page-view leaderboard-view">
      <header className="page-header">
        <div>
          <span className="section-label">RANKING</span>
          <h1>جدول <em>امتیازات</em></h1>
        </div>
        <div className="lb-controls">
          <SegmentedControl label="دامنه" value={scope} onChange={setScope}
            options={SCOPES.map((item) => ({ value: item.key, label: item.label }))} />
          <SegmentedControl label="بازه" value={period} onChange={setPeriod}
            options={PERIODS.map((item) => ({ value: item.key, label: item.label }))} />
        </div>
      </header>

      {scope === 'friends' && <p className="lb-scope-note"><Users size={14} /> این جدول دوستان مستقیم و اعضای گروه‌های مشترکت را نشان می‌دهد.</p>}
      {scope === 'group' && <p className="lb-scope-note"><Users size={14} /> این جدول فقط اعضای گروه‌هایی را نشان می‌دهد که در آن‌ها عضو فعال هستی.</p>}

      {error && (
        <ErrorState message={error} icon={<Trophy size={24} />}
          action={<Button variant="ghost" onClick={() => void refetch()}>تلاش دوباره</Button>} />
      )}

      {loading && (
        <PageSkeleton stats title />
      )}

      {!loading && !error && contextRows.length === 0 && (
        <EmptyState title="هنوز کسی امتیازی کسب نکرده" description="با ثبت اولین جلسه فوکوس یا انجام عادت‌ها، جدول امتیازات ساخته می‌شود." />
      )}

      {!loading && !error && contextRows.length > 0 && (
        <>
          {showPodium && (
            <div className="lb-podium">
              {[1, 0, 2].map((idx) => {
                const row = top3[idx]
                if (!row) return null
                return (
                  <div key={row.user_id} data-lb={row.user_id} className={`lb-podium__col lb-podium__col--${row.rank}`}>
                    <span className="lb-podium__crown">
                      {row.rank === 1 ? <Crown size={20} /> : <Medal size={18} />}
                    </span>
                    <Avatar photoUrl={row.photo_url} name={row.name} size={row.rank === 1 ? 72 : 58} ring />
                    <b className="lb-podium__name">{row.name}</b>
                    <small className="lb-podium__xp">{xp(row.xp)} امتیاز</small>
                    <span className="lb-podium__base" aria-hidden="true">{toFaDigits(String(row.rank))}</span>
                  </div>
                )
              })}
            </div>
          )}

          <div className="lb-list">
            {listRows.map((row) => (
              <Row key={row.user_id} row={row} me={String(row.user_id) === meId} />
            ))}
          </div>
          {typeof data?.total_ranked === 'number' && data.total_ranked > listRows.length + top3.length && (
            <p className="lb-window-note">نمایش {formatNumber(listRows.length + top3.length)} ردیف از {formatNumber(data.total_ranked)} نفر</p>
          )}
        </>
      )}
    </div>
  )
}
