import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithQuery as render } from './utils'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getFriends: vi.fn(),
    searchFriends: vi.fn(),
    createFriendInvite: vi.fn(),
    getFriendInvite: vi.fn(),
    acceptFriendInvite: vi.fn(),
  }
})

import FriendsPage from '../views/FriendsPage'
import FriendInvitePage from '../views/FriendInvitePage'
import {
  acceptFriendInvite, createFriendInvite, getFriendInvite, getFriends, searchFriends,
} from '../api'

const HOST = {
  user_id: 'host-1', name: 'Ali', username: null, photo_url: null,
  level: 3, streak: 5, relation: 'none' as const,
}
const FRIENDS = { friends: [], incoming: [], outgoing: [] }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getFriends).mockResolvedValue(FRIENDS as never)
  vi.mocked(searchFriends).mockResolvedValue({ users: [] } as never)
  vi.mocked(createFriendInvite).mockResolvedValue({ code: 'abc123' })
  vi.mocked(getFriendInvite).mockResolvedValue(HOST as never)
  vi.mocked(acceptFriendInvite).mockResolvedValue({ status: 'accepted' })
})

describe('invite link card (FriendsPage)', () => {
  it('mints the link once on mount and shows the full URL', async () => {
    render(<FriendsPage />)
    const input = await screen.findByDisplayValue(`${window.location.origin}/friend/abc123`)
    expect(createFriendInvite).toHaveBeenCalledTimes(1)
    expect(createFriendInvite).toHaveBeenCalledWith()
    expect((input as HTMLInputElement).readOnly).toBe(true)
  })

  it('copies the link to the clipboard and confirms', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<FriendsPage />)
    await screen.findByDisplayValue(`${window.location.origin}/friend/abc123`)

    await user.click(screen.getByRole('button', { name: 'کپی لینک' }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/friend/abc123`)
    expect(await screen.findByText('کپی شد ✓')).toBeInTheDocument()
  })

  it('falls back to a manual-copy hint when the clipboard is denied', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    render(<FriendsPage />)
    await screen.findByDisplayValue(`${window.location.origin}/friend/abc123`)

    await user.click(screen.getByRole('button', { name: 'کپی لینک' }))
    expect(await screen.findByText(
      'کپی خودکار در دسترس نیست؛ لینک را از کادر انتخاب و کپی کن.',
    )).toBeInTheDocument()
  })

  it('rotates the link: asks the server for a new code and warns the old one dies', async () => {
    const user = userEvent.setup()
    vi.mocked(createFriendInvite).mockResolvedValueOnce({ code: 'abc123' })
      .mockResolvedValueOnce({ code: 'xyz789' })
    render(<FriendsPage />)
    await screen.findByDisplayValue(`${window.location.origin}/friend/abc123`)

    await user.click(screen.getByRole('button', { name: 'تازه‌سازی' }))
    expect(createFriendInvite).toHaveBeenCalledWith(true)
    await screen.findByDisplayValue(`${window.location.origin}/friend/xyz789`)
    expect(await screen.findByText(
      'لینک تازه‌سازی شد؛ لینک قبلی دیگر کار نمی‌کند.',
    )).toBeInTheDocument()
  })

  it('says the link could not be created instead of showing a dead field', async () => {
    vi.mocked(createFriendInvite).mockRejectedValue(new Error('offline'))
    render(<FriendsPage />)
    expect(await screen.findByText(
      'لینک دعوت ساخته نشد؛ بعداً دوباره تلاش کن.',
    )).toBeInTheDocument()
    expect(screen.queryByLabelText('لینک دعوت')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'کپی لینک' })).not.toBeInTheDocument()
  })
})

describe('invite screen (FriendInvitePage)', () => {
  const openAt = (path: string) => window.history.pushState({}, '', path)

  beforeEach(() => openAt('/friend/abc123'))

  it('previews who shared the link and accepts it into a done state', async () => {
    const user = userEvent.setup()
    const navigate = vi.fn()
    render(<FriendInvitePage onNavigate={navigate} />)

    expect(await screen.findByText('Ali')).toBeInTheDocument()
    expect(getFriendInvite).toHaveBeenCalledWith('abc123')

    await user.click(screen.getByRole('button', { name: 'افزودن به دوستان' }))
    expect(acceptFriendInvite).toHaveBeenCalledWith('abc123')
    expect(await screen.findByText('دوستی پذیرفته شد.')).toBeInTheDocument()
    expect(navigate).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'دیدن دوستان' }))
    expect(navigate).toHaveBeenCalledWith('friends')
  })

  it('skips the accept step when the pair is already friends', async () => {
    const user = userEvent.setup()
    const navigate = vi.fn()
    vi.mocked(getFriendInvite).mockResolvedValue({ ...HOST, relation: 'friend' } as never)
    render(<FriendInvitePage onNavigate={navigate} />)

    expect(await screen.findByText('Ali')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'افزودن به دوستان' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'دیدن دوستان' }))
    expect(navigate).toHaveBeenCalledWith('friends')
    expect(acceptFriendInvite).not.toHaveBeenCalled()
  })

  it('shows the invalid state for an unknown or rotated-away code', async () => {
    vi.mocked(getFriendInvite).mockRejectedValue(new Error('404'))
    render(<FriendInvitePage onNavigate={vi.fn()} />)
    expect(await screen.findByText('این لینک دعوت معتبر نیست.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'افزودن به دوستان' })).not.toBeInTheDocument()
  })

  it('refuses your own link with a toast, never a fake success', async () => {
    const user = userEvent.setup()
    vi.mocked(acceptFriendInvite).mockResolvedValue({ status: 'self' })
    render(<FriendInvitePage onNavigate={vi.fn()} />)

    await screen.findByText('Ali')
    await user.click(screen.getByRole('button', { name: 'افزودن به دوستان' }))
    expect(await screen.findByText('این لینک دعوت خودت است.')).toBeInTheDocument()
    expect(screen.queryByText('دوستی پذیرفته شد.')).not.toBeInTheDocument()
  })

  it('treats a bare /friend path as an invalid link without calling the API', async () => {
    openAt('/friend/')
    render(<FriendInvitePage onNavigate={vi.fn()} />)
    expect(await screen.findByText('این لینک دعوت معتبر نیست.')).toBeInTheDocument()
    expect(getFriendInvite).not.toHaveBeenCalled()
  })
})
