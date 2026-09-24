import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import { Camera, Flame, Link2, LockKeyhole, Medal, Palette, ShieldCheck, SlidersHorizontal, Snowflake, Sparkles, Star, Trash2, Trophy, User } from 'lucide-react'
import { getAnalytics, getMe, removeAvatar, uploadAvatar, type AnalyticsResponse, type LevelInfo } from '../api'
import { Avatar } from '../components/Avatar'
import { getTelegramWebApp } from '../lib/telegram'
import SettingsPage from './SettingsPage'
import ConnectionsPage from './ConnectionsPage'
import './Profile.css'

type ProfileData = Awaited<ReturnType<typeof getMe>>

type TabKey = 'account' | 'connections' | 'appearance' | 'security' | 'preferences'

function ProgressLine({ value }: { value: number }) {
  return <div className="progress-line" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${value}%` }} /></div>
}

function XPRing({ level }: { level: LevelInfo }) {
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - level.progress / 100)
  return (
    <div className="xp-ring-wrap">
      <svg viewBox="0 0 130 130" width={130} height={130} role="img" aria-label={`سطح ${level.level}`}>
        <circle cx={65} cy={65} r={radius} className="xp-ring-bg" />
        <circle cx={65} cy={65} r={radius} className="xp-ring-fg" strokeDasharray={circumference} strokeDashoffset={offset} />
      </svg>
      <div className="xp-ring-center">
        <span className="xp-emoji" aria-hidden="true"><Sparkles size={16} /></span>
        <b>{'Lv.' + level.level}</b>
        <small>{level.title}</small>
      </div>
    </div>
  )
}

export function Heatmap({ days }: { days: { date: string; completed: number; total: number; perfect: boolean; submitted: boolean }[] }) {
  if (!days.length) return <div className="empty-state">داده‌ای برای نمایش نیست.</div>
  const first = new Date(days[0].date + 'T00:00:00')
  const lead = (first.getDay() + 1) % 7 // Persian week starts Saturday
  type Cell = { date: string; completed: number; total: number; perfect: boolean; submitted: boolean }
  const cells: (Cell | null)[] = [...Array(lead).fill(null), ...days]
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (Cell | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))

  function intensity(cell: Cell | null): number {
    if (!cell || cell.total === 0) return cell?.submitted ? 1 : 0
    if (cell.perfect) return 4
    return 1 + Math.round((cell.completed / cell.total) * 2)
  }

  return <div className="heatmap-scroll"><div className="heatmap" dir="ltr">
    {weeks.map((week, wi) => <div className="heatmap-col" key={wi}>
      {week.map((cell, di) => {
        const lvl = intensity(cell)
        const titleText = cell ? cell.date + ' — ' + cell.completed + '/' + cell.total : ''
        return <span key={di}
          className={'heat-cell l' + lvl + (cell?.perfect ? ' perfect' : '')}
          title={titleText}
        >{cell?.perfect ? '★' : ''}</span>
      })}
    </div>)}
  </div></div>
}

/** Account / identity / hero content. */
function AccountPanel({ profile, analytics, onAvatarChange, onAvatarRemove, avatarBusy }: { profile: ProfileData; analytics: AnalyticsResponse | null; onAvatarChange: (event: ChangeEvent<HTMLInputElement>) => void; onAvatarRemove: () => void; avatarBusy: boolean }) {
  const { level, checkin_streak, perfect_days, achievements } = profile
  const weekly = profile.weekly_challenge
  const season = profile.season
  const tgUser = getTelegramWebApp()?.initDataUnsafe?.user
  const displayName =
    profile.display_name ||
    [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ') ||
    'کاربر زنترا'
  const handle = profile.username || (tgUser?.username ? `@${tgUser.username}` : '') || ''

  return <div className="profile-view">
    <section className="profile-hero">
      <div className="profile-hero__avatar">
        <button className="avatar-edit-button" onClick={() => document.getElementById('zentra-avatar-input')?.click()} aria-label="تغییر تصویر پروفایل"><Avatar photoUrl={profile.photo_url} name={displayName} size={104} ring /><span><Camera size={14} /></span></button>
        <input id="zentra-avatar-input" className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => onAvatarChange(event)} />
      </div>
      {profile.photo_url && <button className="profile-remove-avatar" onClick={onAvatarRemove} disabled={avatarBusy}><Trash2 size={12} /> حذف تصویر</button>}
      <div className="profile-hero__id">
        <span className="section-label">PROFILE</span>
        <h1 className="profile-hero__name">{displayName}</h1>
        {handle && <p className="profile-hero__handle">@{handle}</p>}
      </div>
      <div className="profile-hero__xp"><XPRing level={level} /></div>
    </section>
    <ProgressLine value={level.progress} />
    <p className="profile-hero__sub">{level.xp_total.toLocaleString()} امتیاز رشد · تا سطح بعدی {level.xp_for_next} امتیاز ({level.next_title})</p>

    {checkin_streak.current > 0 && checkin_streak.current % 7 === 0 && (
      <div className="milestone-banner" role="status">
        {checkin_streak.current.toLocaleString()} روز استریک پیاپی! یک هفته کامل شکست‌ناپذیری — فردا هم ادامه بده تا رکوردت زنده بماند.
      </div>
    )}

    <div className="stat-tiles">
      <div className="stat-tile"><Flame size={17} /><b>{checkin_streak.current}</b><small>استریک چک‌این</small><span>رکورد: {checkin_streak.best}</span></div>
      <div className="stat-tile"><Star size={17} /><b>{perfect_days.total}</b><small>روز کامل</small><span>رکورد: {perfect_days.best}</span></div>
      <div className="stat-tile"><Medal size={17} /><b>{profile.achievements_unlocked}</b><small>دستاورد</small><span>از {achievements.length}</span></div>
      <div className="stat-tile freeze-tile"><Snowflake size={17} /><b>{profile.streak_freezes ?? 0}</b><small>یخ استریک</small><span>محافظ استریک</span></div>
    </div>

    <section className="account-card">
      <span className="section-label">ACCOUNT</span>
      <div className="account-row"><span>ارتباط</span><b>{profile.provider === 'email' ? 'ایمیل' : 'Telegram'}</b></div>
      {profile.habits_count != null && <div className="account-row"><span>عادت‌های فعال</span><b className="num">{profile.habits_count}</b></div>}
      {profile.joined_at && <div className="account-row"><span>عضو از</span><b className="num">{profile.joined_at}</b></div>}
    </section>

    {weekly && <section className={'challenge-card' + (weekly.done ? ' done' : '')}>
      <div className="challenge-head">
        <span className="section-label">WEEKLY CHALLENGE</span>
        {weekly.done && <i className="challenge-done">تکمیل شد ✓</i>}
      </div>
      <b>{weekly.title}</b>
      <p>{weekly.description}</p>
      <ProgressLine value={Math.round(weekly.progress / weekly.target * 100)} />
      <small>{weekly.progress} / {weekly.target}</small>
    </section>}

    {season && <section className="season-card">
      <div className="season-head">
        <span className="section-label">SEASON {season.number}</span>
        {season.rank && <b className="season-rank">رتبه #{season.rank}</b>}
      </div>
      <b>{season.title}</b>
      <p>{season.xp.toLocaleString()} امتیاز رشد در این فصل{season.ends_at ? ` · تا ${season.ends_at}` : ''}</p>
      {season.top && season.top.length > 0 && (
        <div className="season-top">
          {season.top.map((row) => (
            <span key={row.rank} className={row.rank <= 3 ? 'podium' : ''}>
              {`#${row.rank}`} {row.name} — {row.xp}
            </span>
          ))}
        </div>
      )}
    </section>}

    {profile.badges && profile.badges.length > 0 && <>
      <div className="section-head"><div><span className="section-label">BADGE COLLECTION</span><h2>نشان‌ها</h2></div></div>
      <div className="badge-strip">
        {profile.badges.map((badge, i) => <span key={i} className="badge-chip">{badge.title}</span>)}
      </div>
    </>}

    <div className="section-head"><div><span className="section-label">ACTIVITY CALENDAR / 180 DAYS</span><h2>نقشه فعالیت</h2></div></div>
    <Heatmap days={analytics?.days ?? []} />

    <div className="section-head"><div><span className="section-label">ACHIEVEMENT VAULT</span><h2>دستاوردها</h2></div></div>
    <div className="achievement-grid">
      {achievements.map((a) => (
        <div key={a.key} className={'achievement-card ' + (a.unlocked ? 'unlocked' : '')} title={a.description}>
          <span className="ach-emoji" aria-hidden="true">{a.unlocked ? <Trophy size={20} /> : <LockKeyhole size={18} />}</span>
          <b>{a.title}</b>
          <small>{a.description}</small>
          {a.unlocked && <i className="ach-check">✓</i>}
        </div>
      ))}
    </div>
  </div>
}

const TABS: { key: TabKey; label: string; icon: ReactNode }[] = [
  { key: 'account', label: 'حساب', icon: <User size={15} /> },
  { key: 'connections', label: 'اتصال‌ها', icon: <Link2 size={15} /> },
  { key: 'appearance', label: 'ظاهر', icon: <Palette size={15} /> },
  { key: 'preferences', label: 'ترجیحات', icon: <SlidersHorizontal size={15} /> },
  { key: 'security', label: 'امنیت', icon: <ShieldCheck size={15} /> },
]

export function ProfileView() {
  const [tab, setTab] = useState<TabKey>('account')
  const [collapsed, setCollapsed] = useState(false)
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null)
  const [error, setError] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || avatarBusy) return
    if (file.size > 2_000_000) {
      setError('حجم تصویر باید کمتر از ۲ مگابایت باشد.')
      return
    }
    setAvatarBusy(true)
    setError('')
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const dataUrl = typeof reader.result === 'string' ? reader.result : ''
        const result = await uploadAvatar(dataUrl)
        setProfile((current) => current ? { ...current, photo_url: result.photo_url } : current)
      } catch {
        setError('ذخیره تصویر انجام نشد.')
      } finally {
        setAvatarBusy(false)
      }
    }
    reader.onerror = () => { setAvatarBusy(false); setError('خواندن تصویر انجام نشد.') }
    reader.readAsDataURL(file)
  }

  async function handleAvatarRemove() {
    if (avatarBusy) return
    setAvatarBusy(true)
    try {
      await removeAvatar()
      setProfile((current) => current ? { ...current, photo_url: null } : current)
    } catch {
      setError('حذف تصویر انجام نشد.')
    } finally {
      setAvatarBusy(false)
    }
  }

  useEffect(() => {
    Promise.all([getMe(), getAnalytics(180)])
      .then(([me, a]) => { setProfile(me); setAnalytics(a) })
      .catch(() => setError('بارگذاری پروفایل انجام نشد.'))
  }, [])

  if (!profile) return <div className="loading-inline">در حال بارگذاری پروفایل…</div>

  const settingsProps = { collapsed, onCollapseChange: setCollapsed }

  return <div className="profile-center">
    {error && <div className="inline-toast err" role="alert">{error}</div>}
    <nav className="pc-tabs stagger" role="tablist" aria-label="بخش‌های پروفایل">
      {TABS.map((t) => (
        <button key={t.key} role="tab" aria-selected={tab === t.key}
          className={'pc-tab' + (tab === t.key ? ' active' : '')}
          onClick={() => setTab(t.key)}>
          <span className="pc-tab-ico">{t.icon}</span>
          {t.label}
        </button>
      ))}
    </nav>

    <div className="pc-panel" role="tabpanel" key={tab}>
      {tab === 'account' && <AccountPanel profile={profile} analytics={analytics} onAvatarChange={handleAvatarChange} onAvatarRemove={handleAvatarRemove} avatarBusy={avatarBusy} />}
      {tab === 'connections' && <ConnectionsPage />}
      {tab === 'appearance' && <SettingsPage section="appearance" {...settingsProps} />}
      {tab === 'preferences' && <SettingsPage section="preferences" {...settingsProps} />}
      {tab === 'security' && <SettingsPage section="security" {...settingsProps} />}
    </div>
  </div>
}

export default ProfileView
