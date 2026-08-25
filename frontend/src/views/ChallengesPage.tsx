import { useEffect, useState } from 'react'
import { Swords, Trophy } from 'lucide-react'
import { getMe, type ProfileResponse } from '../api'

export default function ChallengesPage() {
  const [profile, setProfile] = useState<ProfileResponse | null>(null)

  useEffect(() => { getMe().then(setProfile).catch(() => undefined) }, [])

  if (!profile) return <div className="skeleton-view"><div className="skel skel-card" /></div>
  const weekly = profile.weekly_challenge
  const season = profile.season

  return <div className="page-view">
    <header className="page-header">
      <div><span className="section-label">COMPETE & WIN</span><h1>چالش‌ها <em>و رقابت</em></h1></div>
    </header>

    {weekly && <section className={`challenge-card big glass ${weekly.done ? 'done' : ''}`}>
      <div className="challenge-head">
        <span className="section-label">⚔️ WEEKLY CHALLENGE</span>
        {weekly.done && <i className="challenge-done">تکمیل شد 🎉</i>}
      </div>
      <h3>{weekly.title}</h3>
      <p>{weekly.description}</p>
      <div className="goal-progress-line big"><i style={{ width: `${Math.min(100, weekly.progress / weekly.target * 100)}%` }} /></div>
      <div className="challenge-meta">
        <span>{weekly.progress} / {weekly.target}</span>
        <span className="reward">Reward: ⭐ +100 XP</span>
      </div>
    </section>}

    {season && <section className="season-card big">
      <div className="season-head">
        <span className="section-label">🏆 SEASON {season.number}</span>
        {season.rank != null && <b className="season-rank">رتبه #{season.rank}</b>}
      </div>
      <b>{season.title}</b>
      <p>{season.xp.toLocaleString()} XP این سیزن{season.ends_at ? ` · پایان: ${season.ends_at}` : ''}</p>
      {season.top?.length ? (
        <ol className="season-top-listed">
          {season.top.map((row) => (
            <li key={row.rank}>
              <span>{['🥇', '🥈', '🥉'][row.rank - 1] ?? `#${row.rank}`}</span>
              {row.name}
              <i>{row.xp.toLocaleString()} XP</i>
            </li>
          ))}
        </ol>
      ) : <small>هنوز کسی امتیاز نگرفته — اولین نفر باش!</small>}
      <small className="season-note">پایان هر Season فقط رتبه‌بندی را ریست می‌کند؛ XP lifetime و Badgeها برای همیشه می‌مانند.</small>
    </section>}

    {!weekly && !season && <div className="empty-state"><Swords size={24} /><b>چالش فعالی وجود ندارد</b></div>}

    <div className="section-head"><div><span className="section-label">GROUP BATTLES</span><h2>رقابت گروهی</h2></div></div>
    <p className="page-sub">لیدربورد روزانه/هفتگی/ماهانه گروه‌هایت در صفحه «گروه‌ها» در دسترس است.</p>
    <Trophy className="decor" />
  </div>
}
