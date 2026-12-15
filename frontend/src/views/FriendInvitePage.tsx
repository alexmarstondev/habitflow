import { useState } from 'react'
import { Link2, UserPlus, Users } from 'lucide-react'
import {
  acceptFriendInvite, apiErrorMessage, getFriendInvite,
} from '../api'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ListRow } from '../components/ui/ListRow'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Toast } from '../components/ui/Toast'
import { useToast } from '../components/ui/useToast'
import type { View } from '../lib/nav'
import { toFaDigits } from '../lib/format'
import { qk, useApiQuery, useRefresh } from '../queries'

/**
 * The screen behind a shared /friend/<code> link. It exists only while an
 * invite is being opened — never a sidebar door — and does exactly one thing:
 * show who shared the link, then let the visitor accept it. Accepting is
 * immediate by design: sharing the link was consent on one side, tapping
 * accept is consent on the other (see backend `accept_invite`).
 */
export default function FriendInvitePage({ onNavigate }: { onNavigate: (view: View) => void }) {
  // Frozen on mount: the code is the whole reason this page exists, and the
  // shell's path sync must never be able to re-derive it mid-flight.
  const [code] = useState(() => window.location.pathname.match(/^\/friend\/([^/]+)\/?$/)?.[1] ?? '')
  const invite = useApiQuery(qk.friendInvite(code), () => getFriendInvite(code), { enabled: code.length > 0 })
  const refreshFriends = useRefresh(qk.friends)
  const refreshBoards = useRefresh(['leaderboard'])
  const { message: toast, tone, showToast, dismiss } = useToast()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const host = invite.data

  async function accept() {
    setBusy(true)
    try {
      const result = await acceptFriendInvite(code)
      if (result.status === 'self') {
        showToast('این لینک دعوت خودت است.', 4000, 'error')
        return
      }
      await Promise.all([refreshFriends(), refreshBoards()])
      setDone(true)
    } catch (error) {
      showToast(apiErrorMessage(error, 'دعوت پذیرفته نشد؛ دوباره تلاش کن.'), 4500, 'error')
    } finally {
      setBusy(false)
    }
  }

  const invalid = <EmptyState
    variant="compact"
    title="این لینک دعوت معتبر نیست."
    description="ممکن است لینک قدیمی یا تازه‌سازی‌شده باشد."
    action={<Button onClick={() => onNavigate('friends')}>رفتن به دوستان</Button>}
  />

  return <div className="page-view friend-invite-view">
    <header className="page-header">
      <div><span className="section-label">INVITE</span><h1>دعوت <em>دوستی</em></h1></div>
    </header>

    {toast && <Toast tone={tone} className="inline-toast" message={toast} onDismiss={dismiss} />}

    {!code
      ? invalid
      : invite.isLoading
        ? <PageSkeleton cards={1} />
        : invite.isError || !host
          ? invalid
          : done
            ? <section className="conn-card">
              <div className="conn-head"><Users size={16} /><b>دوستی پذیرفته شد.</b></div>
              <p className="conn-note">به فهرست دوست‌هایت اضافه شد.</p>
              <div><Button variant="primary" icon={<Users size={15} />}
                onClick={() => onNavigate('friends')}>دیدن دوستان</Button></div>
            </section>
            : <section className="conn-card">
              <div className="conn-head"><Link2 size={16} /><b>دعوت دوستی</b></div>
              <ListRow
                className="friend-row"
                icon={<Avatar name={host.name} photoUrl={host.photo_url} size={34} decorative />}
                title={host.name}
                subtitle={host.username ? `@${host.username}` : `سطح ${toFaDigits(host.level)}`}
              />
              <p className="conn-note">این دعوت را بپذیر تا دوستی بین شما دو نفر ساخته شود.</p>
              {host.relation === 'friend'
                ? <div><Button icon={<Users size={15} />} onClick={() => onNavigate('friends')}>دیدن دوستان</Button></div>
                : <div><Button variant="primary" loading={busy} icon={<UserPlus size={15} />}
                  onClick={() => void accept()}>افزودن به دوستان</Button></div>}
            </section>}
  </div>
}
