import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithQuery as render } from './utils'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getFriends: vi.fn(),
    searchFriends: vi.fn(),
    createFriendInvite: vi.fn(),
    sendKudos: vi.fn(),
    removeFriend: vi.fn(),
  }
})

import FriendsPage from '../views/FriendsPage'
import { createFriendInvite, getFriends, searchFriends, sendKudos, type FriendUser } from '../api'

const FRIEND: FriendUser = {
  user_id: 'friend-1', name: 'Sara', username: 'sara', photo_url: null, level: 4, streak: 6,
}
const friendsResponse = (friends: FriendUser[]) => ({ friends, incoming: [], outgoing: [] })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getFriends).mockResolvedValue(friendsResponse([FRIEND]) as never)
  vi.mocked(searchFriends).mockResolvedValue({ users: [] })
  vi.mocked(createFriendInvite).mockResolvedValue({ code: 'kudos-code' })
  vi.mocked(sendKudos).mockResolvedValue({ status: 'sent' })
})

describe('kudos on the friends page', () => {
  it('sends a kudos from the friend row and flips to sent after refresh', async () => {
    const user = userEvent.setup()
    vi.mocked(getFriends)
      .mockResolvedValueOnce(friendsResponse([FRIEND]) as never)
      .mockResolvedValueOnce(friendsResponse([{ ...FRIEND, kudos_sent: true }]) as never)
    render(<FriendsPage />)

    await screen.findByText('Sara')
    const button = screen.getByRole('button', { name: 'آفرین' })
    expect(button).toBeEnabled()
    await user.click(button)

    expect(sendKudos).toHaveBeenCalledWith('friend-1')
    expect(await screen.findByText('آفرین فرستاده شد.')).toBeInTheDocument()
    await waitFor(() => expect(getFriends).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: 'آفرین گفتی' })).toBeDisabled()
  })

  it('shows a friend already cheered today as sent and disabled', async () => {
    vi.mocked(getFriends).mockResolvedValue(
      friendsResponse([{ ...FRIEND, kudos_sent: true }]) as never,
    )
    render(<FriendsPage />)

    const sent = await screen.findByRole('button', { name: 'آفرین گفتی' })
    expect(sent).toBeDisabled()
    expect(sendKudos).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'آفرین' })).not.toBeInTheDocument()
  })

  it('explains an already-sent kudos from the server without claiming a second send', async () => {
    const user = userEvent.setup()
    vi.mocked(sendKudos).mockResolvedValue({ status: 'already' })
    render(<FriendsPage />)

    await screen.findByText('Sara')
    await user.click(screen.getByRole('button', { name: 'آفرین' }))

    expect(await screen.findByText('امروز به این دوست آفرین گفته‌ای.')).toBeInTheDocument()
    expect(screen.queryByText('آفرین فرستاده شد.')).not.toBeInTheDocument()
  })

  it('surfaces a failed send with the fallback toast instead of a fake success', async () => {
    const user = userEvent.setup()
    vi.mocked(sendKudos).mockRejectedValue(new Error(''))
    render(<FriendsPage />)

    await screen.findByText('Sara')
    await user.click(screen.getByRole('button', { name: 'آفرین' }))

    expect(await screen.findByText('آفرین فرستاده نشد؛ دوباره تلاش کن.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'آفرین' })).toBeEnabled()
  })
})
