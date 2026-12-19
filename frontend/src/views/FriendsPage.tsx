import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, Heart, Link2, RefreshCw, Search, UserPlus, Users, X } from 'lucide-react'
import {
  apiErrorMessage, createFriendInvite, getFriends, removeFriend, respondFriendRequest, searchFriends, sendFriendRequest, sendKudos,
  type FriendUser,
} from '../api'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Input } from '../components/ui/Input'
import { ListRow } from '../components/ui/ListRow'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import { toFaDigits } from '../lib/format'
import { qk, useApiQuery, useRefresh } from '../queries'

/** One message per server status — the API answers in codes, users read sentences. */
const STATUS_TEXT: Record<string, string> = {
  sent: 'درخواست دوستی فرستاده شد.',
  mutual: 'درخواست دوطرفه بود — دوست شدید!',
  pending: 'این درخواست قبلاً فرستاده شده است.',
  already_friends: 'این کاربر از قبل دوست توست.',
  rate_limited: 'درخواست‌های در انتظار زیاد است؛ کمی بعد تلاش کن.',
  accepted: 'دوستی پذیرفته شد.',
  declined: 'درخواست رد شد.',
  removed: 'دوستی حذف شد.',
  dropped: 'درخواست حذف شد.',
  not_found: 'این درخواست دیگر وجود ندارد.',
}

function userRow(user: FriendUser, trailing?: ReactNode) {
  return <ListRow
    key={user.user_id}
    className="friend-row"
    icon={<Avatar name={user.name} photoUrl={user.photo_url} size={34} decorative />}
    title={user.name}
    subtitle={user.username ? `@${user.username}` : `سطح ${toFaDigits(user.level)}`}
    trailing={trailing}
  />
}

export default function FriendsPage() {
  const friends = useApiQuery(qk.friends, getFriends)
  // Two targeted invalidations: the friend lists (and cached searches, which
  // share the `friends` prefix) plus every leaderboard board that reads them.
  const refreshFriends = useRefresh(qk.friends)
  const refreshBoards = useRefresh(['leaderboard'])
  const { message: toast, tone, showToast, dismiss } = useToast()
  const [busy, setBusy] = useState<string | null>(null)

  // Search runs off a debounced term so typing doesn't fire a request per key.
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const id = window.setTimeout(() => setTerm(query.trim().replace(/^@/, '')), 300)
    return () => window.clearTimeout(id)
  }, [query])
  const found = useApiQuery(qk.friendSearch(term), () => searchFriends(term), { enabled: term.length >= 2 })

  // The invite link is minted once per account (get-or-create on the server),
  // so mounting the page never invalidates a link someone already shared.
  const [invite, setInvite] = useState<string | null>(null)
  const [inviteFailed, setInviteFailed] = useState(false)
  const [rotating, setRotating] = useState(false)
  useEffect(() => {
    let alive = true
    createFriendInvite()
      .then((result) => { if (alive) setInvite(result.code) })
      .catch(() => { if (alive) setInviteFailed(true) })
    return () => { alive = false }
  }, [])
  const inviteLink = invite ? `${window.location.origin}/friend/${invite}` : ''

  async function copyInvite() {
    if (!inviteLink) return
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(inviteLink)
      showToast('کپی شد ✓', 3000, 'ok')
    } catch {
      // Denied clipboard is common outside secure contexts — the field stays
      // selectable, so say that instead of failing silently.
      showToast('کپی خودکار در دسترس نیست؛ لینک را از کادر انتخاب و کپی کن.', 5000, 'error')
    }
  }

  async function rotateInvite() {
    setRotating(true)
    try {
      const result = await createFriendInvite(true)
      setInvite(result.code)
      showToast('لینک تازه‌سازی شد؛ لینک قبلی دیگر کار نمی‌کند.', 5000, 'ok')
    } catch (error) {
      showToast(apiErrorMessage(error, 'تازه‌سازی انجام نشد؛ دوباره تلاش کن.'), 4500, 'error')
    } finally {
      setRotating(false)
    }
  }

  /** Every mutation ends the same way: one toast + both affected boards refetched. */
  async function act(label: string, run: () => Promise<{ status: string }>, done: string) {
    setBusy(label)
    try {
      const result = await run()
      showToast(STATUS_TEXT[result.status] ?? done, 4000, 'ok')
      await Promise.all([refreshFriends(), refreshBoards()])
    } catch (error) {
      showToast(apiErrorMessage(error, 'انجام نشد؛ دوباره تلاش کن.'), 4500, 'error')
    } finally {
      setBusy(null)
    }
  }

  /** Send a friend one kudos for today; the server limits it to once per day. */
  async function giveKudos(user: FriendUser) {
    setBusy(`kudos:${user.user_id}`)
    try {
      const result = await sendKudos(user.user_id)
      showToast(
        result.status === 'already' ? 'امروز به این دوست آفرین گفته‌ای.' : 'آفرین فرستاده شد.',
        4000,
        'ok',
      )
      await refreshFriends()
    } catch (error) {
      showToast(apiErrorMessage(error, 'آفرین فرستاده نشد؛ دوباره تلاش کن.'), 4500, 'error')
    } finally {
      setBusy(null)
    }
  }

  const data = friends.data
  return <div className="page-view friends-view">
    <header className="page-header">
      <div><span className="section-label">FRIENDS</span><h1>دوستان <em>من</em></h1></div>
    </header>
    <p className="page-sub">دوستی‌ها بین دو حساب مستقیم ساخته می‌شود؛ فقط خودت می‌توانی درخواست بفرستی و هر وقت خواستی حذفش کنی.</p>

    {toast && <Toast tone={tone} className="inline-toast" message={toast} onDismiss={dismiss} />}

    <div className="conn-list">
      <section className="conn-card">
        <div className="conn-head"><Search size={16} /><b>پیدا کردن دوست</b></div>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          icon={<Search size={15} />}
          placeholder="نام یا @نام کاربری"
          aria-label="جست‌وجوی کاربر"
          dir="auto"
          autoComplete="off"
          maxLength={80}
        />
        {term.length >= 2 && (found.isError
          ? <p className="conn-note">جست‌وجو در دسترس نیست؛ بعداً دوباره تلاش کن.</p>
          : found.data
            ? (found.data.users.length
              ? <div className="friend-list">{found.data.users.map((user) => userRow(user,
                user.relation === 'friend' ? <i className="chip-on"><Check size={14} /> دوست</i>
                  : user.relation === 'outgoing'
                    ? <Button variant="ghost" loading={busy === `cancel:${user.user_id}`}
                      onClick={() => void act(`cancel:${user.user_id}`, () => removeFriend(user.user_id), 'درخواست حذف شد.')}>لغو درخواست</Button>
                    : user.relation === 'incoming'
                      ? <>
                        <Button variant="ghost" loading={busy === `accept:${user.user_id}`}
                          onClick={() => void act(`accept:${user.user_id}`, () => respondFriendRequest(user.user_id, true), 'دوستی پذیرفته شد.')}>پذیرش</Button>
                        <Button variant="ghost" loading={busy === `decline:${user.user_id}`}
                          onClick={() => void act(`decline:${user.user_id}`, () => respondFriendRequest(user.user_id, false), 'درخواست رد شد.')}>رد</Button>
                      </>
                      : <Button variant="ghost" loading={busy === `add:${user.user_id}`}
                        icon={<UserPlus size={14} />}
                        onClick={() => void act(`add:${user.user_id}`, () => sendFriendRequest(user.user_id), 'درخواست دوستی فرستاده شد.')}>افزودن</Button>,
              ))}</div>
              : <p className="conn-note">کاربری با این نام پیدا نشد. نام کامل یا نام کاربری را امتحان کن.</p>)
            : <p className="conn-note">برای جست‌وجو دست‌کم دو حرف وارد کن.</p>)}
      </section>

      <section className="conn-card">
        <div className="conn-head"><Link2 size={16} /><b>دعوت با لینک</b></div>
        <p className="conn-note">هر کس این لینک را باز کند، مستقیم دوست تو می‌شود.</p>
        {inviteFailed
          ? <p className="conn-note">لینک دعوت ساخته نشد؛ بعداً دوباره تلاش کن.</p>
          : <>
            <Input
              readOnly
              dir="ltr"
              value={inviteLink}
              placeholder={invite ? undefined : 'در حال ساخت لینک…'}
              aria-label="لینک دعوت"
              onFocus={(e) => e.currentTarget.select()}
            />
            <div className="conn-actions">
              <Button icon={<Copy size={14} />} disabled={!invite} onClick={() => void copyInvite()}>کپی لینک</Button>
              <Button variant="ghost" loading={rotating} disabled={!invite}
                icon={<RefreshCw size={14} />} onClick={() => void rotateInvite()}>تازه‌سازی</Button>
            </div>
          </>}
      </section>

      <section className="conn-card">
        <div className="conn-head"><Check size={16} /><b>درخواست‌های ورودی</b></div>
        {friends.isLoading ? <PageSkeleton cards={1} />
          : !data?.incoming.length ? <p className="conn-note">درخواست در انتظاری نداری.</p>
            : <div className="friend-list">{data.incoming.map((user) => userRow(user, <>
              <Button variant="ghost" loading={busy === `accept:${user.user_id}`}
                onClick={() => void act(`accept:${user.user_id}`, () => respondFriendRequest(user.user_id, true), 'دوستی پذیرفته شد.')}>پذیرش</Button>
              <Button variant="ghost" loading={busy === `decline:${user.user_id}`}
                onClick={() => void act(`decline:${user.user_id}`, () => respondFriendRequest(user.user_id, false), 'درخواست رد شد.')}>رد</Button>
            </>))}</div>}
      </section>

      <section className="conn-card">
        <div className="conn-head"><Users size={16} /><b>دوستان من</b></div>
        {friends.isLoading ? <PageSkeleton cards={1} />
          : friends.isError
            ? <ErrorState message="فهرست دوستان بارگیری نشد." action={<Button onClick={() => void friends.refetch()}>تلاش دوباره</Button>} />
            : !data?.friends.length
              ? <EmptyState variant="compact" title="هنوز دوستی نداری."
                description="با جست‌وجوی نام یا @نام کاربری، اولین دوستت را پیدا کن." />
              : <div className="friend-list">{data.friends.map((user) => userRow(user,
                <span className="friend-actions">
                  <Button variant="ghost" className="friend-kudos" loading={busy === `kudos:${user.user_id}`}
                    disabled={user.kudos_sent}
                    icon={user.kudos_sent ? <Check size={14} /> : <Heart size={14} />}
                    onClick={() => void giveKudos(user)}>
                    {user.kudos_sent ? 'آفرین گفتی' : 'آفرین'}
                  </Button>
                  <Button variant="ghost" loading={busy === `remove:${user.user_id}`}
                    onClick={() => void act(`remove:${user.user_id}`, () => removeFriend(user.user_id), 'دوستی حذف شد.')}>حذف دوستی</Button>
                </span>,
              ))}</div>}
      </section>

      <section className="conn-card">
        <div className="conn-head"><X size={16} /><b>درخواست‌های فرستاده‌شده</b></div>
        {friends.isLoading ? <PageSkeleton cards={1} />
          : !data?.outgoing.length ? <p className="conn-note">درخواست در انتظاری نفرستاده‌ای.</p>
            : <div className="friend-list">{data.outgoing.map((user) => userRow(user,
              <Button variant="ghost" loading={busy === `cancel:${user.user_id}`}
                onClick={() => void act(`cancel:${user.user_id}`, () => removeFriend(user.user_id), 'درخواست حذف شد.')}>لغو</Button>,
            ))}</div>}
      </section>
    </div>
  </div>
}
