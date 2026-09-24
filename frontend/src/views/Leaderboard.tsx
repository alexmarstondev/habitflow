import { useEffect, useState } from 'react'
import { Crown, Flame, Medal, Sparkles, Trophy } from 'lucide-react'
import {
  getLeaderboard, getMe,
  type LeaderboardResponse,
  type GlobalLeaderboardRow,
} from '../api'
import { Avatar } from '../components/Avatar'

const PERIODS: { key: 'today' | 'week' | 'month' | 'all'; label: string }[] = [
  { key: 'today', label: 'امروز' },
  { key: 'week', label: 'هفته' },
  { key: 'month', label: 'ماه' },
  { key: 'all', label: 'کل' },
]

function xp(n: number) {
  return n.toLocaleString('fa-IR')
}

function Row({ row, me }: { row: GlobalLeaderboardRow; me: boolean }) {
  return (
    <div className={`lb-row ${me ? 'lb-row--me' : ''}`}>
      <span className={`lb-rank lb-rank--${row.rank <= 3 ? row.rank : 'n'}`}>{row.rank}</span>
      <Avatar photoUrl={row.photo_url} name={row.name} size={42} />
      <div className="lb-id">
        <b>{row.name}</b>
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
    getLeaderboard(period)
      .then((d) => { if (active) setData(d) })
      .catch(() => { if (active) setError('بارگذاری جدول امتیازات ناموفق بود.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [period, nonce])

  const rows = data?.leaderboard ?? []
  const showPodium = rows.length >= 3
  const top3 = showPodium ? rows.slice(0, 3) : []
  const meIndex = rows.findIndex((row) => String(row.user_id) === meId)
  const listRows = showPodium
    ? (meIndex >= 3 ? rows.slice(Math.max(3, meIndex - 2), meIndex + 3) : rows.slice(3, 6))
    : rows

  function choosePeriod(next: typeof period) {
    setLoading(true)
    setError('')
    setPeriod(next)
  }

  return (
    <div className="page-view leaderboard-view">
      <header className="page-header">
        <div>
          <span className="section-label">GLOBAL RANKING</span>
          <h1>جدول <em>امتیازات</em></h1>
        </div>
        <div className="lb-tabs">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              className={period === p.key ? 'active' : ''}
               onClick={() => choosePeriod(p.key)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div className="error-state">
          <Trophy size={34} />
          <p>{error}</p>
          <button className="btn3d btn3d--ghost" onClick={() => { setLoading(true); setError(''); setNonce((n) => n + 1) }}>تلاش دوباره</button>
        </div>
      )}

      {loading && (
        <div className="skeleton-view">
          <div className="skel skel-card" />
          <div className="skel-row">
            <div className="skel skel-tile" /><div className="skel skel-tile" /><div className="skel skel-tile" />
          </div>
          <div className="skel skel-card tall" />
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="empty-state">
          <Trophy size={34} />
          <p>هنوز کسی امتیازی کسب نکرده. اولین نفری باش که استریک می‌سازه!</p>
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <>
          {top3.length === 3 && (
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
        </>
      )}
    </div>
  )
}
