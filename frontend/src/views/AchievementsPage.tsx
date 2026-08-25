import { useEffect, useState } from 'react'
import { Trophy } from 'lucide-react'
import { getMe, type AchievementView, type ProfileResponse } from '../api'

const CATEGORY_OF: Record<string, string> = {
  first_step: 'activity', on_fire: 'streak', unstoppable: 'streak',
  consistent: 'activity', checkin_7: 'streak', perfectionist: 'activity',
  night_owl: 'challenges', early_bird: 'challenges', champion: 'challenges',
  champion_5: 'challenges', level_5: 'xp', level_10: 'xp', comeback: 'activity',
}
const CATEGORIES: [string, string][] = [
  ['all', 'همه'], ['streak', '🔥 استریک'], ['xp', '⭐ XP'], ['challenges', '⚔️ چالش'], ['activity', '📅 فعالیت'],
]

export default function AchievementsPage() {
  const [profile, setProfile] = useState<ProfileResponse | null>(null)
  const [filter, setFilter] = useState('all')

  useEffect(() => { getMe().then(setProfile).catch(() => undefined) }, [])

  if (!profile) return <div className="skeleton-view"><div className="skel skel-card" /></div>

  const items = profile.achievements.filter((a) =>
    filter === 'all' || CATEGORY_OF[a.key] === filter || a.unlocked,
  )
  const unlockedCount = profile.achievements.filter((a) => a.unlocked).length

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">ACHIEVEMENT VAULT · {unlockedCount}/{profile.achievements.length}</span><h1>دستاوردها</h1></div>
      <Trophy className="decor" />
    </header>

    <div className="range-tabs">
      {CATEGORIES.map(([key, label]) => (
        <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>
      ))}
    </div>

    <div className="ach-grid">
      {items.map((a) => <AchievementCard key={a.key} a={a} />)}
    </div>

    {profile.badges && profile.badges.length > 0 && <>
      <div className="section-head"><div><span className="section-label">SPECIAL BADGES</span><h2>نشان‌های ویژه</h2></div></div>
      <div className="badge-strip">
        {profile.badges.map((badge, i) => <span key={i} className="badge-chip">{badge.title}</span>)}
      </div>
    </>}
  </div>
}

function AchievementCard({ a }: { a: AchievementView }) {
  return <div className={`achievement-card premium ${a.unlocked ? 'unlocked' : ''}`}>
    <span className="ach-emoji">{a.emoji}</span>
    <b>{a.title}</b>
    <small>{a.description}</small>
    <div className="ach-foot">
      {a.unlocked
        ? <time>{a.unlocked_at ? new Date(a.unlocked_at).toLocaleDateString('fa-IR') : ''}</time>
        : <i className="locked-tag">قفل</i>}
      {!a.unlocked && <div className="ach-progress"><i /></div>}
    </div>
  </div>
}
