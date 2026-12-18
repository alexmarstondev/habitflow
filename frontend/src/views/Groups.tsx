import { useEffect, useState } from 'react'
import { Clock, Crown, Flame, ListChecks, Swords, Users, Zap } from 'lucide-react'
import {
  getGroupDetail, getGroupLeaderboard, getMyGroups, removeGroupMember, setGroupMemberRole, updateGroup,
  type GroupSummary, type GroupLeaderboardRow, type UserGroupDetail,
} from '../api'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Input } from '../components/ui/Input'
import { ProgressBar } from '../components/ui/ProgressBar'
import { StatValue } from '../components/ui/StatValue'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { formatNumber, percentOf, toFaDigits } from '../lib/format'
import { SpaceRoom } from './SpaceRoom'

type GroupTab = 'overview' | 'members' | 'activity' | 'leaderboard' | 'challenges' | 'space' | 'settings'

const ROLE_LABELS: Record<string, string> = { owner: 'مالک', admin: 'ادمین', member: 'عضو' }

/** Section 9.12 — settings show a Persian zone name, not the raw IANA id. */
const TZ_LABELS: Record<string, string> = { 'Asia/Tehran': 'تهران' }
const tzLabel = (tz?: string | null) => (tz && TZ_LABELS[tz]) || tz || '—'

const periods = [
  ['today', 'امروز'],
  ['week', 'هفته'],
  ['month', 'ماه'],
  ['all', 'همیشه'],
] as const

export function GroupsView({ telegramName }: { telegramName?: string }) {
  const [groups, setGroups] = useState<GroupSummary[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState<GroupTab>('overview')
  const [detail, setDetail] = useState<UserGroupDetail | null>(null)
  const [period, setPeriod] = useState<string>('today')
  const [rows, setRows] = useState<GroupLeaderboardRow[]>([])
  const [title, setTitle] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadGroups() {
    try {
      const response = await getMyGroups()
      setGroups(response.groups)
      setSelected((current) => response.groups.some((group) => group.id === current) ? current : response.groups[0]?.id ?? null)
    } catch {
      setError('بارگذاری گروه‌ها انجام نشد.')
    } finally {
      setLoading(false)
    }
  }

  async function refreshGroups() {
    setLoading(true)
    setError('')
    await loadGroups()
  }

  useEffect(() => {
    let active = true
    getMyGroups()
      .then((response) => {
        if (!active) return
        setGroups(response.groups)
        setSelected(response.groups[0]?.id ?? null)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setError('بارگذاری گروه‌ها انجام نشد.')
        setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function loadDetail(chatId: string) {
    try {
      setDetail(await getGroupDetail(chatId))
    } catch {
      setError('جزئیات گروه در دسترس نیست.')
    }
  }

  useEffect(() => {
    if (!selected) return
    let active = true
    getGroupDetail(selected)
      .then((next) => { if (active) setDetail(next) })
      .catch(() => { if (active) setError('جزئیات گروه در دسترس نیست.') })
    return () => { active = false }
  }, [selected])

  useEffect(() => {
    if (!selected) return
    let active = true
    getGroupLeaderboard(selected, period)
      .then((data) => { if (active) { setRows(data.rows); setTitle(data.title) } })
      .catch(() => { if (active) setError('بارگذاری لیدربورد انجام نشد.') })
    return () => { active = false }
  }, [selected, period])

  if (loading) return <PageSkeleton title cards={3} />
  if (error && !rows.length) return <ErrorState message={error} />
  if (!groups.length) return (
    <div className="page-view groups-view">
      <div className="page-header"><div><span className="section-label">ACCOUNTABILITY ARENA</span><h1>گروه‌های <em>من</em></h1></div><button className="btn ghost" onClick={() => void refreshGroups()}>به‌روزرسانی</button></div>
      <EmptyState
        variant="groups"
        icon={<Swords size={24} />}
        title="هنوز در هیچ چالش گروهی نیستی"
        description="ربات را به یک گروه تلگرامی اضافه کن. اگر قبلاً با ربات کار کرده باشی، حضورت در گروه به‌صورت خودکار دنبال می‌شود — بدون نیاز به /join. هر روز با /checkin لیستت را تحویل بده."
        action={<Button variant="secondary" onClick={() => void refreshGroups()}>تلاش دوباره</Button>}
      >
        {telegramName && <small>شناسه تلگرام: {telegramName}</small>}
      </EmptyState>
    </div>
  )

  const group = groups.find((g) => g.id === selected)
  const hoursLeft = group ? Math.max(0, Math.round(group.minutes_left / 60)) : 0
  const submitted = group?.my_submitted
  // The role always comes from the server payload — never from a client flag.
  const currentRole = detail?.group.current_user_role ?? 'member'
  const canManage = currentRole === 'owner' || currentRole === 'admin'

  async function rename(title: string) {
    if (!selected || !title.trim() || title === group?.title) return
    setError('')
    try {
      await updateGroup(selected, { title: title.trim() })
      await refreshGroups()
      await loadDetail(selected)
    } catch { setError('تغییر نام گروه انجام نشد.') }
  }

  async function saveDescription(description: string) {
    if (!selected || description === (detail?.group.description ?? '')) return
    setError('')
    try {
      await updateGroup(selected, { description })
      await loadDetail(selected)
      await refreshGroups()
    } catch { setError('توضیح گروه ذخیره نشد.') }
  }

  async function removeMember(userId: string) {
    if (!selected) return
    setError('')
    try {
      await removeGroupMember(selected, userId)
      await loadDetail(selected)
      await refreshGroups()
    } catch { setError('حذف عضو انجام نشد.') }
  }

  async function toggleRole(userId: string, role: string) {
    if (!selected) return
    setError('')
    try {
      await setGroupMemberRole(selected, userId, { role: role === 'admin' ? 'member' : 'admin' })
      await loadDetail(selected)
    } catch { setError('تغییر نقش انجام نشد.') }
  }

  return <div className="page-view groups-view">
     <div className="page-header"><div><span className="section-label">ACCOUNTABILITY ARENA</span><h1>گروه‌های <em>من</em></h1></div><button className="btn ghost" onClick={() => void refreshGroups()}>به‌روزرسانی</button></div>

     <div className="group-tabs">
       {groups.map((g) => (
         <button key={g.id} className={'group-tab ' + (g.id === selected ? 'active' : '')} onClick={() => { setError(''); setSelected(g.id); setTab('overview') }}>
           <Users size={14} /> {g.title}
         </button>
       ))}
     </div>

    <nav className="group-section-tabs" aria-label="بخش‌های گروه">{([['overview', 'نمای کلی'], ['members', 'اعضا'], ['activity', 'فعالیت'], ['leaderboard', 'جدول'], ['challenges', 'چالش‌ها'], ['space', 'اتاق تمرکز'], ['settings', 'تنظیمات']] as [GroupTab, string][]).map(([value, label]) => <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>{label}</button>)}</nav>

    {group && tab === 'overview' && <section className={'group-status ' + (submitted ? 'done' : '')}>

      <div className="gs-main">
        <span className="section-label">{submitted ? 'CHECKED IN ✓' : 'PENDING CHECK-IN'}</span>
        <b>{submitted ? 'امروز ثبت کردی' : 'امروز هنوز ثبت نکردی'}</b>
        <p>{hoursLeft > 0 ? toFaDigits(hoursLeft) + ' ساعت تا ددلاین (' + toFaDigits(group.deadline ?? '') + ')' : 'ددلاین گذشته — گزارش شبانه در راه است'}</p>
        {group.description && <small className="gs-desc">{group.description}</small>}
      </div>
      <span className="gs-count">{toFaDigits(group.today.filter((m) => m.submitted).length)}/{toFaDigits(group.member_count)}</span>
    </section>}

    {tab === 'members' && group && <section className="participation-list">
      <span className="section-label">MEMBERS</span>
      {(detail?.members ?? []).map((member) => <div key={member.user_id} className={'participation-row' + (member.is_current_user ? ' me' : '')}>
        <b>{member.name}{member.is_current_user ? ' (شما)' : ''}</b>
        <span>{ROLE_LABELS[member.role] ?? member.role}</span>
        {canManage && !member.is_current_user && member.role !== 'owner' && <Button
          variant="ghost"
          onClick={() => void toggleRole(member.user_id, member.role)}
        >{member.role === 'admin' ? 'حذف ادمین' : 'ارتقا به ادمین'}</Button>}
        {canManage && !member.is_current_user && member.role !== 'owner' && <Button
          variant="ghost"
          onClick={() => void removeMember(member.user_id)}
        >حذف از گروه</Button>}
      </div>)}
      {!(detail?.members.length) && <EmptyState title="فهرست اعضا در دسترس نیست." />}
    </section>}

    {tab === 'activity' && <section className="participation-list"><span className="section-label">RECENT ACTIVITY</span>{detail?.activity.length ? detail.activity.map((day) => <div key={day.date} className="participation-row"><b>{toFaDigits(day.date)}</b><span>{toFaDigits(day.submitted)}/{toFaDigits(day.expected)} ثبت</span></div>) : <EmptyState title="هنوز فعالیتی ثبت نشده." />}</section>}

    {tab === 'leaderboard' && <><div className="section-head"><div><span className="section-label">LEADERBOARD / {title}</span><h2>جدول قهرمانان</h2></div></div>
      <SegmentedControl
        value={period}
        onChange={(key) => { setError(''); setPeriod(key) }}
        label="بازهٔ جدول امتیاز"
        options={periods.map(([key, label]) => ({ value: key, label }))}
      />
      <div className="leaderboard">{rows.length === 0 && <EmptyState title="هنوز امتیازی ثبت نشده." />}{rows.map((row) => <div key={row.rank} className={'lb-row r' + row.rank}><span className="lb-rank">{row.rank <= 3 ? '#' + toFaDigits(row.rank) : toFaDigits(row.rank)}</span><span className="lb-name">{row.rank === 1 && <Crown size={14} />} {row.name}</span><span className="lb-xp"><Zap size={14} /> {formatNumber(row.xp_gained)}</span><span className="lb-streak">{row.streak > 0 && <><Flame size={14} /> {toFaDigits(row.streak)}</>}</span></div>)}</div>
    </>}

    {tab === 'challenges' && <section className="challenge-card"><div className="challenge-head"><span className="section-label">GROUP CHALLENGE</span><ListChecks size={14} /></div>{detail?.challenges.map((challenge) => <div key={challenge.id}><h3>{challenge.title}</h3><p>{challenge.description}</p><ProgressBar value={percentOf(challenge.progress_value, challenge.goal_value)} /><small>{toFaDigits(challenge.progress_value)}/{toFaDigits(challenge.goal_value)} · {toFaDigits(challenge.participant_count)} عضو</small></div>)}</section>}

    {tab === 'space' && selected && <section className="space-panel"><SpaceRoom key={selected} chatId={selected} /></section>}

    {tab === 'settings' && <section className="settings-card">
      <b><Clock size={14} /> تنظیمات گروه</b>
      <ul className="settings-list">
        <li><span>منطقه زمانی</span><b>{tzLabel(detail?.settings.timezone ?? group?.timezone)}</b></li>
        <li><span>ددلاین</span><b><StatValue value={toFaDigits(detail?.settings.deadline ?? group?.deadline ?? '')} empty="بدون مهلت" /></b></li>
        <li><span>نقش شما</span><b>{ROLE_LABELS[detail?.group.current_user_role ?? 'member']}</b></li>
        <li><span>اتصال تلگرام</span><b>{detail?.group.telegram_linked ? 'متصل (تأییدشده)' : 'متصل نیست'}</b></li>
      </ul>
      {canManage ? <div className="group-admin-form">
        <Input label="نام گروه" defaultValue={detail?.group.title ?? group?.title ?? ''} onBlur={(event) => void rename(event.target.value)} />
        <Input label="توضیح گروه" defaultValue={detail?.group.description ?? ''} onBlur={(event) => void saveDescription(event.target.value)} />
        <small>تغییرات مدیریتی فقط از مسیرهای دارای بررسی نقش انجام می‌شود و دسترسی در سرور دوباره بررسی می‌شود.</small>
      </div> : <small>برای تغییر تنظیمات گروه باید ادمین یا مالک آن باشی.</small>}
    </section>}
  </div>
}
