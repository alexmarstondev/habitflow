import { useEffect, useState } from 'react'
import { Crown, Flame, Medal, Sparkles, Trophy, Users } from 'lucide-react'
import {
  getLeaderboard, getMe,
  type LeaderboardResponse,
  type LeaderboardScope,
  type LeaderboardRow,
} from '../api'
import { Avatar } from '../components/Avatar'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/EmptyState'
import { Badge } from '../components/ui/Badge'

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
  return n.toLocaleString('fa-IR')
}

function Row({ row, me }: { row: LeaderboardRow; me: boolean }) {
  return (
    <div className={`lb-row ${me ? 'lb-row--me' : ''}`} aria-current={me ? 'true' : undefined}>
      <span className={`lb-rank lb-rank--${row.rank <= 3 ? row.rank : 'n'}`}>{row.rank}</span>
      <Avatar photoUrl={row.photo_url} name={row.name} size={42} />
      <div className="lb-id">
        <b>{row.name} {me && <Badge tone="accent">شما</Badge>}</b>
        {row.username && <small>@{row.username}</small>}
      </div>
      <span className="lb-badge" title={`سطح ${row.level}`}><Sparkles size={12} /> {row.level}</span>
      <span className="lb-streak" title="استریک"><Flame size={13} /> {row.streak}</span>
      <b className="lb-xp">{xp(row.xp)} امتیاز</b>
    </div>
  )
}

export function LeaderboardPage() {
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'all'>('all')
  const [scope, setScope] = useState<LeaderboardScope>('global')
  const [data, setData] = useState<LeaderboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)
  const [meId, setMeId] = useState('')

  useEffect(() => {
    getMe().then((profile) => setMeId(String(profile.user_id))).catch(() => undefined)
  }, [])

  useEffect(() => {
    let active = true
    getLeaderboard(period, scope)
      .then((d) => { if (active) setData(d) })
      .catch(() => { if (active) setError('بارگذاری جدول امتیازات ناموفق بود.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [period, scope, nonce])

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
          <SegmentedControl label="دامنه" value={scope} onChange={(next) => { setLoading(true); setError(''); setScope(next) }}
            options={SCOPES.map((item) => ({ value: item.key, label: item.label }))} />
          <SegmentedControl label="بازه" value={period} onChange={(next) => { setLoading(true); setError(''); setPeriod(next) }}
            options={PERIODS.map((item) => ({ value: item.key, label: item.label }))} />
        </div>
      </header>

      {scope !== 'global' && <p className="lb-scope-note"><Users size={13} /> این جدول فقط اعضای گروه‌هایی را نشان می‌دهد که در آن‌ها عضو فعال هستی.</p>}

      {error && (
        <div className="error-state">
          <Trophy size={34} />
          <p>{error}</p>
          <Button variant="ghost" onClick={() => { setLoading(true); setError(''); setNonce((n) => n + 1) }}>تلاش دوباره</Button>
        </div>
      )}

      {loading && (
        <div className="skeleton-view">
          <Skeleton height="64px" />
          <Skeleton height="180px" />
          <Skeleton height="120px" />
        </div>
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
                  <div key={row.user_id} className={`lb-podium__col lb-podium__col--${row.rank}`}>
                    <Avatar photoUrl={row.photo_url} name={row.name} size={row.rank === 1 ? 72 : 58} ring />
                    <span className="lb-podium__crown">
                      {row.rank === 1 ? <Crown size={20} /> : <Medal size={18} />}
                    </span>
                    <b className="lb-podium__name">{row.name}</b>
                    <small className="lb-podium__xp">{xp(row.xp)} امتیاز</small>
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
            <p className="lb-window-note">نمایش {listRows.length + top3.length} ردیف از {data.total_ranked.toLocaleString('fa-IR')} نفر</p>
          )}
        </>
      )}
    </div>
  )
}
