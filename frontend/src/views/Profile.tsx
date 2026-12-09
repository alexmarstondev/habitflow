import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Camera, Flame, GraduationCap, Star, Target, Timer, Trash2, Trophy } from 'lucide-react'
import { apiErrorMessage, getActivity, getFocusHistory, getGoals, getAnalytics, getMe, removeAvatar, updateMe, uploadAvatar, type ActivityEvent, type AnalyticsResponse, type FocusSession, type Goal, type LevelInfo } from '../api'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { StatValue } from '../components/ui/StatValue'
import { ErrorState } from '../components/ui/ErrorState'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { ProgressBar } from '../components/ui/ProgressBar'
import { ActivityEventRow } from '../components/activity/ActivityEventRow'
import { getTelegramWebApp } from '../lib/telegram'
import { clampPercent, formatNumber, isoDay, parseDay, percentOf, toFaDigits } from '../lib/format'
import { animateSuccess, useCountThrough } from '../lib/motion/anime'
import type { View } from '../lib/nav'
import './Profile.css'
import { Slider } from '../components/ui/Slider'

type ProfileData = Awaited<ReturnType<typeof getMe>>

const faDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' })
function formatFaDate(value: string) {
  return faDate.format(value.length <= 10 ? parseDay(value) : new Date(value))
}
const GOAL_UNITS: Record<string, string> = {
  km: 'کیلومتر', m: 'متر', cm: 'سانتی‌متر', book: 'کتاب', books: 'کتاب', pages: 'صفحه',
  minute: 'دقیقه', minutes: 'دقیقه', hour: 'ساعت', hours: 'ساعت', day: 'روز', days: 'روز',
  time: 'بار', times: 'بار', kg: 'کیلوگرم', step: 'قدم', steps: 'قدم', percent: 'درصد',
}
const unitFa = (unit: string) => GOAL_UNITS[unit] ?? unit

// Emoji here are the user's own chosen avatar, not UI chrome: the picker
// offers content to store on the profile, so the icon system does not apply.
const AVATAR_ICON_CHOICES = ['🌱', '⭐', '🔥', '🌙', '🦊', '🐼', '🪴', '🎯', '🧠', '💎']


// Documented exception to §1.5: the hero ring shows level identity
// (emoji + سطح + title) in its centre, not a percentage, and carries the
// Profile theme's xp-ring-bg/fg strokes. ProgressRing's centre is fixed to
// percent+label, so this stays bespoke; Achievement/Dashboard/Focus rings
// all use the canonical primitive.
function XPRing({ level }: { level: LevelInfo }) {
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - clampPercent(level.progress) / 100)
  return (
    <div className="xp-ring-wrap">
      <svg viewBox="0 0 130 130" width={130} height={130} role="img" aria-label={`سطح ${level.level}`}>
        <circle cx={65} cy={65} r={radius} className="xp-ring-bg" />
        <circle cx={65} cy={65} r={radius} className="xp-ring-fg" strokeDasharray={circumference} strokeDashoffset={offset} />
      </svg>
      <div className="xp-ring-center">
        <span className="xp-emoji">{level.emoji}</span>
        <b>سطح {toFaDigits(level.level)}</b>
        <small>{level.title}</small>
      </div>
    </div>
  )
}

export function Heatmap({ days }: { days: { date: string; completed: number; total: number; perfect: boolean; submitted: boolean }[] }) {
  if (!days.length) return <EmptyState title="داده‌ای برای نمایش نیست." />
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

type FocusPayload = { sessions: FocusSession[]; summary: { today_minutes: number; week_minutes: number; total_minutes: number; sessions_count: number } }

/** Account / identity / hero content. */
function AccountPanel({ profile, analytics, refresh, focus, goals, events, onNavigate }: {
  profile: ProfileData; analytics: AnalyticsResponse | null; refresh: () => void
  focus: FocusPayload | null; goals: Goal[]; events: ActivityEvent[]
  onNavigate?: (view: View) => void
}) {
  const { level, checkin_streak, perfect_days, achievements } = profile
  // Recent achievements only; the full list is the achievements tab of the
  // merged "رقابت و افتخار" destination.
  const recentAchievements = achievements
    .filter((a) => a.unlocked)
    .sort((a, b) => String(b.unlocked_at ?? '').localeCompare(String(a.unlocked_at ?? '')))
    .slice(0, 3)
  // Spec 9.14 stat row: focus totals, habit completion, study accuracy.
  const habitCompletion = analytics && analytics.days.length
    ? percentOf(
        analytics.days.reduce((sum, day) => sum + day.completed, 0),
        analytics.days.reduce((sum, day) => sum + day.total, 0),
      )
    : null
  const studySessions = (focus?.sessions ?? []).filter((session) => (session.tests_total ?? 0) > 0)
  const testsTotal = studySessions.reduce((sum, session) => sum + (session.tests_total ?? 0), 0)
  const testsCorrect = studySessions.reduce((sum, session) => sum + (session.tests_correct ?? 0), 0)
  const studyAccuracy = testsTotal > 0 ? Math.round((testsCorrect / testsTotal) * 100) : null
  const activeGoals = goals.filter((goal) => !goal.done)
  // Relative times for the recent-activity rows (static per mount is fine here).
  const [nowMs] = useState(() => Date.now())
  // Spec 9.14 — small weekly focus chart: minutes per day, Saturday-first.
  const weekdayNames = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
  const focusWeek = (() => {
    const todayIso = profile.today.date
    return Array.from({ length: 7 }, (_, index) => {
      const date = parseDay(todayIso)
      date.setDate(date.getDate() - (6 - index))
      const iso = isoDay(date)
      const minutes = (focus?.sessions ?? [])
        .filter((session) => String(session.date ?? '').slice(0, 10) === iso && session.status !== 'active' && session.status !== 'paused')
        .reduce((sum, session) => sum + (Number(session.minutes) || 0), 0)
      return { iso, minutes, weekday: weekdayNames[(date.getDay() + 1) % 7] }
    })
  })()
  const focusWeekMax = Math.max(1, ...focusWeek.map((day) => day.minutes))
  const weekly = profile.weekly_challenge
  const season = profile.season
  // "Who am I?" is this page's question, and a grid of tiles does not answer it.
  // This is the record of what has actually been built: tenure, perfect days,
  // the longest run and the achievements unlocked. Every clause needs a real
  // number behind it, so nothing is claimed when the record is empty.
  const identity = useMemo(() => {
    const parts: string[] = []

    if (profile.joined_at) {
      const joined = parseDay(profile.joined_at.slice(0, 10))
      const tenureDays = Math.max(0, Math.round((parseDay(profile.today.date).getTime() - joined.getTime()) / 86400000))
      if (tenureDays >= 1) parts.push(`${toFaDigits(tenureDays)} روز از مسیرت`)
    }
    if (perfect_days.total > 0) parts.push(`${toFaDigits(perfect_days.total)} روز کامل`)
    if (checkin_streak.best > 0) parts.push(`بهترین رشته ${toFaDigits(checkin_streak.best)} روز`)
    const unlocked = achievements.filter((a) => a.unlocked).length
    if (unlocked > 0) parts.push(`${toFaDigits(unlocked)} دستاورد باز شده`)

    if (parts.length === 0) return ''
    return `${parts.join(' · ')}.`
  }, [profile.joined_at, profile.today.date, perfect_days.total, checkin_streak.best, achievements])
  const tgUser = getTelegramWebApp()?.initDataUnsafe?.user
  const displayName =
    profile.display_name ||
    [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ') ||
    'کاربر زنترا'
  const handle = (profile.username || tgUser?.username || '').replace(/^@/, '')
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(profile.display_name || '')
  // The server returns an uploaded photo as a data: URL and a Telegram photo as
  // its own /api/avatar/{id} proxy — only a real https URL belongs in the
  // editable field. The proxy echo must round-trip (the backend now recognises
  // it as "unchanged"); blanking it would send "" and wipe the Telegram photo.
  const [photoUrl, setPhotoUrl] = useState(() => profile.photo_url?.startsWith('data:') ? '' : profile.photo_url || '')
  const [avatarIcon, setAvatarIcon] = useState(profile.avatar_icon || '')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  // Preview + square crop step before the upload (Section 9.14).
  const [cropSource, setCropSource] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const avatarInput = useRef<HTMLInputElement>(null)
  // `capture` is only offered where a camera actually exists (mobile).
  const [isTouch] = useState(() => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches)

  // Stat numbers count through when their data changes (null keeps the dash).
  useCountThrough(checkin_streak.current, '.stat-tiles .stat-tile:nth-child(1) b',
    (v) => toFaDigits(String(Math.round(v))))
  useCountThrough(perfect_days.total, '.stat-tiles .stat-tile:nth-child(2) b',
    (v) => toFaDigits(String(Math.round(v))))
  useCountThrough(focus ? focus.summary.total_minutes : null, '.stat-tiles .stat-tile:nth-child(3) b',
    (v) => formatNumber(Math.round(v)))
  useCountThrough(habitCompletion, '.stat-tiles .stat-tile:nth-child(4) b',
    (v) => `${toFaDigits(String(Math.round(v)))}%`)
  useCountThrough(studyAccuracy, '.stat-tiles .stat-tile:nth-child(5) b',
    (v) => `${toFaDigits(String(Math.round(v)))}%`)
  useCountThrough(level.xp_total, '.profile-hero__sub .num', (v) => formatNumber(Math.round(v)))

  /** Draws a centred square crop to a 512×512 canvas and returns a data URL. */
  function squareCrop(source: string, scale: number, shift: { x: number; y: number }): Promise<string> {
    return new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => {
        const size = 512
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const context = canvas.getContext('2d')
        if (!context) { reject(new Error('مرورگر از برش تصویر پشتیبانی نمی‌کند.')); return }
        const base = Math.min(image.width, image.height)
        const draw = base / scale
        const originX = (image.width - draw) / 2 + shift.x
        const originY = (image.height - draw) / 2 + shift.y
        context.drawImage(image, originX, originY, draw, draw, 0, 0, size, size)
        resolve(canvas.toDataURL('image/png'))
      }
      image.onerror = () => reject(new Error('خواندن تصویر انجام نشد.'))
      image.src = source
    })
  }

  async function handleAvatarUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || avatarBusy) return
    if (file.size > 2_000_000) { setSaveError('حجم تصویر باید کمتر از 2 مگابایت باشد.'); return }
    setSaveError('')
    const reader = new FileReader()
    reader.onload = () => {
      setCropSource(String(reader.result || ''))
      setZoom(1)
      setOffset({ x: 0, y: 0 })
    }
    reader.onerror = () => setSaveError('خواندن تصویر انجام نشد.')
    reader.readAsDataURL(file)
  }

  async function confirmCrop() {
    if (!cropSource || avatarBusy) return
    setAvatarBusy(true)
    setSaveError('')
    try {
      const cropped = await squareCrop(cropSource, zoom, offset)
      await uploadAvatar(cropped)
      setCropSource(null)
      animateSuccess('.profile-hero__avatar .avatar')
      void refresh()
      // The topbar/identity snapshot in App is fetched once per session —
      // reload after a successful upload (same pattern as saveProfile).
      window.setTimeout(() => window.location.reload(), 350)
    } catch (error) {
      setSaveError(apiErrorMessage(error, 'ذخیره تصویر انجام نشد.'))
    } finally { setAvatarBusy(false) }
  }

  async function handleAvatarRemove() {
    setAvatarBusy(true)
    try {
      await removeAvatar(); setCropSource(null); void refresh()
      window.setTimeout(() => window.location.reload(), 350)
    } catch (error) { setSaveError(error instanceof Error ? error.message : 'حذف تصویر انجام نشد.') } finally { setAvatarBusy(false) }
  }

  async function saveProfile() {
    setSaving(true); setSaveError('')
    try {
      await updateMe({ display_name: name, photo_url: photoUrl, avatar_icon: avatarIcon })
      // The card closes and the page reloads so the topbar identity (fetched
      // once per session) picks the new name up — that IS the feedback.
      setEditing(false)
      window.setTimeout(() => window.location.reload(), 350)
    } catch (error) {
      setSaveError(apiErrorMessage(error, 'ذخیره پروفایل انجام نشد.'))
    } finally { setSaving(false) }
  }

  return <div className="profile-view">
    <section className="profile-hero">
      <div className="profile-hero__avatar">
        <Avatar photoUrl={profile.photo_url} icon={profile.avatar_icon} name={displayName} size={104} ring />
      </div>
      <div className="profile-hero__id">
        <span className="section-label">PROFILE</span>
        <h1 className="profile-hero__name">{displayName}</h1>
        {handle && <p className="profile-hero__handle">@{handle}</p>}
      </div>
      <div className="profile-hero__xp"><XPRing level={level} /></div>
      <button className="profile-edit-trigger" onClick={() => setEditing((value) => !value)}>{editing ? 'بستن' : 'ویرایش پروفایل'}</button>
    </section>
    {editing && <section className="account-card profile-edit-card">
      <span className="section-label">EDIT PROFILE</span>
      <label>نام نمایشی<input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="نامی که دیگران می‌بینند" /></label>
      <label>آدرس تصویر پروفایل<input value={photoUrl} onChange={(event) => setPhotoUrl(event.target.value)} placeholder="https://..." dir="ltr" /></label>
      <div className="profile-avatar-actions"><input ref={avatarInput} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" aria-label="انتخاب تصویر پروفایل" {...(isTouch ? { capture: 'environment' as const } : {})} onChange={(event) => void handleAvatarUpload(event)} /><Button variant="secondary" onClick={() => avatarInput.current?.click()} loading={avatarBusy} icon={<Camera size={14} />}>انتخاب از دستگاه</Button>{profile.photo_url && <Button variant="ghost" onClick={() => void handleAvatarRemove()} disabled={avatarBusy} icon={<Trash2 size={14} />}>حذف تصویر</Button>}</div>
      {cropSource && <div className="avatar-crop">
        <span className="section-label">CROP</span>
        <img src={cropSource} alt="پیش‌نمایش برش تصویر" style={{ transform: `scale(${zoom}) translate(${offset.x}px, ${offset.y}px)` }} />
        <Slider label="بزرگ‌نمایی" value={zoom} min={1} max={2.4} step={0.05} onChange={setZoom} />
        <Slider label="جابه‌جایی افقی" value={offset.x} min={-160} max={160} step={4} onChange={(x) => setOffset({ ...offset, x })} />
        <Slider label="جابه‌جایی عمودی" value={offset.y} min={-160} max={160} step={4} onChange={(y) => setOffset({ ...offset, y })} />
        <div className="avatar-crop-actions">
          <Button variant="ghost" onClick={() => setCropSource(null)}>انصراف</Button>
          <Button variant="primary" loading={avatarBusy} onClick={() => void confirmCrop()}>ثبت تصویر</Button>
        </div>
      </div>}
      <div className="avatar-picker" aria-label="انتخاب آیکون پروفایل">
        <span>یا یک آیکون انتخاب کن</span>
        <div className="avatar-picker-options">
          {AVATAR_ICON_CHOICES.map((icon) => (
            <button type="button" key={icon} className={avatarIcon === icon ? 'selected' : ''} onClick={() => { setAvatarIcon(icon); setPhotoUrl('') }} aria-label={`انتخاب ${icon}`}>{icon}</button>
          ))}
        </div>
      </div>
      {saveError && <p className="inline-error">{saveError}</p>}
      <button className="btn primary" disabled={saving} onClick={() => void saveProfile()}>{saving ? 'در حال ذخیره…' : 'ذخیره تغییرات'}</button>
    </section>}
    {identity && <p className="profile-identity">{identity}</p>}
    <ProgressBar className="progress-line" value={level.progress} />
    {/* The streak lives in the stat tiles below, as its own surface — restating
        it here said the same number twice on one screen. */}
    <p className="profile-hero__sub"><span className="num">{formatNumber(level.xp_total)}</span> امتیاز رشد · تا سطح بعدی {toFaDigits(level.xp_for_next)} امتیاز ({level.next_emoji} {level.next_title})</p>

    {checkin_streak.current > 0 && checkin_streak.current % 7 === 0 && (
      <div className="milestone-banner" role="status">
        {toFaDigits(checkin_streak.current)} روز استریک پیاپی! یک هفته کامل شکست‌ناپذیری — فردا هم ادامه بده تا رکوردت زنده بماند.
      </div>
    )}

    <div className="stat-tiles">
      <div className="stat-tile"><Flame size={16} /><b>{toFaDigits(checkin_streak.current)}</b><small>استریک چک‌این</small><span>رکورد: {toFaDigits(checkin_streak.best)} · یخ: {toFaDigits(profile.streak_freezes ?? 0)}</span></div>
      <div className="stat-tile"><Star size={16} /><b>{toFaDigits(perfect_days.total)}</b><small>روز کامل</small><span>رکورد: {toFaDigits(perfect_days.best)}</span></div>
      <div className="stat-tile"><Timer size={16} /><b className="stat-tile__value"><StatValue value={focus ? formatNumber(focus.summary.total_minutes) : null} /></b><small>دقیقه تمرکز</small><span><StatValue value={focus ? toFaDigits(focus.summary.week_minutes) : null} empty="ثبت نشده" /> این هفته</span></div>
      <div className="stat-tile"><Target size={16} /><b className="stat-tile__value"><StatValue value={habitCompletion != null ? `${toFaDigits(habitCompletion)}%` : null} /></b><small>تکمیل عادت‌ها</small><span>در {toFaDigits(analytics?.days.length ?? 0)} روز اخیر</span></div>
      <div className="stat-tile"><GraduationCap size={16} /><b className="stat-tile__value"><StatValue value={studyAccuracy != null ? `${toFaDigits(studyAccuracy)}%` : null} /></b><small>دقت مطالعه</small><span>{testsTotal > 0 ? `${toFaDigits(testsTotal)} تست` : 'داده‌ای ثبت نشده'}</span></div>
    </div>

    {focus && <section className="account-card profile-focus-week">
      <div className="section-head"><div><span className="section-label">FOCUS THIS WEEK</span><h2>تمرکز این هفته</h2></div><small className="pfw-total">{toFaDigits(focus.summary.week_minutes)} دقیقه از {formatNumber(focus.summary.total_minutes)} دقیقه کل</small></div>
      <div className="pfw-bars">
        {focusWeek.map((day) => <div key={day.iso} className="pfw-day" title={`${day.weekday}: ${toFaDigits(day.minutes)} دقیقه`}>
          <i style={{ height: `${Math.max(6, Math.round((day.minutes / focusWeekMax) * 100))}%` }} className={day.minutes > 0 ? 'on' : ''} />
          <b>{toFaDigits(day.minutes)}</b>
          <small>{day.weekday.slice(0, 1)}</small>
        </div>)}
      </div>
    </section>}

    <section className="account-card">
      <span className="section-label">ACCOUNT</span>
      <div className="account-row"><span>ارتباط</span><b>{profile.provider === 'email' ? 'ایمیل' : 'تلگرام'}</b></div>
      {profile.habits_count != null && <div className="account-row"><span>عادت‌های فعال</span><b>{toFaDigits(profile.habits_count)}</b></div>}
      {profile.joined_at && <div className="account-row"><span>عضو از</span><b>{formatFaDate(profile.joined_at)}</b></div>}
    </section>

    {weekly && <section className={'challenge-card' + (weekly.done ? ' done' : '')}>
      <div className="challenge-head">
        <span className="section-label">WEEKLY CHALLENGE</span>
        {weekly.done && <i className="challenge-done">تکمیل شد ✓</i>}
      </div>
      <b>{weekly.title}</b>
      <p>{weekly.description}</p>
          <ProgressBar className="progress-line" value={percentOf(weekly.progress, weekly.target)} />
      <small><bdi dir="ltr">{toFaDigits(weekly.progress)} / {toFaDigits(weekly.target)}</bdi></small>
    </section>}

    {season && <section className="season-card">
      <div className="season-head">
        <span className="section-label">SEASON {season.number}</span>
        {season.rank && <b className="season-rank">رتبه #{toFaDigits(season.rank)}</b>}
      </div>
      <b>{season.title}</b>
      <p>{formatNumber(season.xp)} امتیاز رشد در این فصل{season.ends_at ? ` · تا ${formatFaDate(season.ends_at)}` : ''}</p>
      {season.top && season.top.length > 0 && (
        <div className="season-top">
          {season.top.map((row) => (
            <span key={row.rank} className={row.rank <= 3 ? 'podium' : ''}>
              {`#${toFaDigits(row.rank)}`} {row.name} — {toFaDigits(row.xp)}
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

    {activeGoals.length > 0 && <section className="account-card profile-goals">
      <div className="section-head"><div><span className="section-label">ACTIVE GOALS</span><h2>اهداف فعال</h2></div></div>
      {activeGoals.map((goal) => <div className="profile-goal" key={goal.id}>
        <div className="profile-goal-head"><b>{goal.icon ? `${goal.icon} ` : ''}{goal.title}</b><small>{toFaDigits(Math.round(goal.progress_pct))}%</small></div>
        <ProgressBar className="progress-line" value={clampPercent(goal.progress_pct)} />
        <small className="profile-goal-num">{toFaDigits(goal.current_value)} از {toFaDigits(goal.target_value)} {unitFa(goal.unit)}</small>
      </div>)}
    </section>}

    <div className="section-head"><div><span className="section-label">ACTIVITY CALENDAR / 180 DAYS</span><h2>نقشه فعالیت</h2></div></div>
    <Heatmap days={analytics?.days ?? []} />

    <div className="section-head"><div><span className="section-label">ACHIEVEMENT VAULT</span><h2>دستاوردها</h2></div><button type="button" className="dash-link" onClick={() => onNavigate?.('achievements')}>همهٔ دستاوردها ←</button></div>
    <div className="achievement-grid">
      {recentAchievements.map((a) => (
        <div key={a.key} className={'achievement-card ' + (a.unlocked ? 'unlocked' : '')} title={a.description}>
          <span className="ach-emoji">{a.emoji}</span>
          <b>{a.title}</b>
          <small>{a.description}</small>
          {a.unlocked && <i className="ach-check">✓</i>}
        </div>
      ))}
    </div>
    {/* No unlocked achievements used to leave two section headers and their
        "see all" buttons facing an empty grid. */}
    {recentAchievements.length === 0 && (
      <EmptyState
        icon={<Trophy size={22} />}
        title="هنوز دستاوردی باز نشده"
        description="با ادامه‌دادن عادت‌ها و تمرکز، اولین نشان‌هایت باز می‌شوند."
        action={<Button variant="secondary" onClick={() => onNavigate?.('achievements')}>دیدن همهٔ دستاوردها</Button>}
      />
    )}
    <div className="section-head"><div><span className="section-label">RECENT ACTIVITY</span><h2>فعالیت اخیر</h2></div><button type="button" className="dash-link" onClick={() => onNavigate?.('activity')}>همهٔ فعالیت‌ها ←</button></div>
    {events.length ? <ul className="activity-event-list">{events.map((event) => <li key={event.id}><ActivityEventRow event={event} nowMs={nowMs} /></li>)}</ul>
      : <p className="profile-empty-note">هنوز فعالیتی برای نمایش ثبت نشده است.</p>}
  </div>
}

export function ProfileView({ onNavigate }: { onNavigate?: (view: View) => void } = {}) {
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null)
  const [focus, setFocus] = useState<FocusPayload | null>(null)
  const [goals, setGoals] = useState<Goal[]>([])
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [error, setError] = useState('')

  const refresh = useCallback(() => {
    getMe().then(setProfile).catch(() => setError('بارگذاری پروفایل انجام نشد.'))
  }, [])

  useEffect(() => {
    refresh()
    getAnalytics(180).then(setAnalytics).catch(() => setAnalytics(null))
    getFocusHistory(100).then(setFocus).catch(() => setFocus(null))
    getGoals().then((payload) => setGoals(payload.goals)).catch(() => setGoals([]))
    getActivity(30, { event_limit: 5 }).then((payload) => setEvents(payload.events)).catch(() => setEvents([]))
  }, [refresh])

  if (error) return <ErrorState message={error} />
  if (!profile) return <div className="profile-center"><PageSkeleton title cards={3} /></div>

  return <div className="profile-center"><div className="pc-panel"><AccountPanel profile={profile} analytics={analytics} refresh={refresh} focus={focus} goals={goals} events={events} onNavigate={onNavigate} /></div></div>
}

export default ProfileView
