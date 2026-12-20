import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithQuery as render } from './utils'
import SettingsPage from '../views/SettingsPage'
import {
  disconnectGoogleHealth,
  getGoogleHealthStatus,
  startGoogleHealthConnect,
  syncGoogleHealth,
  type GoogleHealthStatus,
} from '../api'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getMe: vi.fn().mockResolvedValue({ display_name: '', user_id: '1' }),
    getLinkStatus: vi.fn().mockResolvedValue({
      telegram: { connected: false, account_id: '' },
      email: { connected: false },
    }),
    getTwoFactorStatus: vi.fn().mockResolvedValue({ enabled: false, pending: false, email_ready: false }),
    getGoogleHealthStatus: vi.fn(),
    startGoogleHealthConnect: vi.fn(),
    syncGoogleHealth: vi.fn(),
    disconnectGoogleHealth: vi.fn(),
  }
})

/**
 * The Google Health row (the Google Fit successor) must obey the same honesty
 * rules as every other connection in Settings:
 *
 *  1. unconfigured deployment → no row, no button, no promise (the backend
 *     answers 404 there, so a rendered button would be a dead one);
 *  2. connected → only what was actually stored is shown — the sync result is
 *     rendered verbatim, a failed sync keeps the previous window instead of
 *     replacing it with zeros;
 *  3. disconnect forgets tokens *and* data, behind a confirmation;
 *  4. the OAuth return flag (?health=…) becomes one toast and is scrubbed so a
 *     reload never replays it.
 */

const noop = () => undefined

const OFF: GoogleHealthStatus = { configured: false, connected: false, synced_at: null, steps: [], weight: [] }
const UNCONFIGURED = OFF
const DISCONNECTED: GoogleHealthStatus = { ...OFF, configured: true }
const CONNECTED: GoogleHealthStatus = {
  configured: true,
  connected: true,
  synced_at: '2026-12-20T08:00:00+00:00',
  steps: [{ date: '2026-12-20', steps: 8432 }],
  weight: [{ date: '2026-12-20', kg: 70.5 }],
}

function renderSettings() {
  return render(<SettingsPage collapsed={false} onCollapseChange={noop} />)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Google Health row', () => {
  it('renders nothing at all when the deployment has no client', async () => {
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(UNCONFIGURED)
    renderSettings()
    // The status call must have happened (the row is decided by data, not
    // compile-time), but nothing Google Health-shaped may appear.
    await waitFor(() => expect(getGoogleHealthStatus).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Google Health')).toBeNull()
    expect(screen.queryByRole('button', { name: 'اتصال Google Health' })).toBeNull()
  })

  it('offers the consent hop when configured but not connected', async () => {
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(DISCONNECTED)
    vi.mocked(startGoogleHealthConnect).mockResolvedValue({
      url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x',
    })
    renderSettings()
    const button = await screen.findByRole('button', { name: 'اتصال Google Health' })
    fireEvent.click(button)
    await waitFor(() => expect(startGoogleHealthConnect).toHaveBeenCalledTimes(1))
    // The read-only promise sits next to the button — no write claim anywhere.
    expect(screen.getByText(/فقط خواندنی است/)).toBeInTheDocument()
  })

  it('shows exactly what was stored for a connected account', async () => {
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(CONNECTED)
    renderSettings()
    expect(await screen.findByText(/8432/)).toBeInTheDocument()
    expect(screen.getByText(/70\.5/)).toBeInTheDocument()
    expect(screen.getByText(/^آخرین همگام‌سازی:/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'همگام‌سازی' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'قطع اتصال' })).toBeInTheDocument()
  })

  it('replaces the summary with what a successful sync returned', async () => {
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(CONNECTED)
    vi.mocked(syncGoogleHealth).mockResolvedValue({
      ...CONNECTED,
      steps: [{ date: '2026-12-20', steps: 9001 }],
      synced_at: '2026-12-20T09:30:00+00:00',
    })
    renderSettings()
    fireEvent.click(await screen.findByRole('button', { name: 'همگام‌سازی' }))
    expect(await screen.findByText(/9001/)).toBeInTheDocument()
    expect(await screen.findByText('همگام‌سازی انجام شد.')).toBeInTheDocument()
    expect(screen.queryByText(/8432/)).toBeNull()
  })

  it('keeps the previous window when a sync fails — no zeros for an error', async () => {
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(CONNECTED)
    vi.mocked(syncGoogleHealth).mockRejectedValue(
      new Error('API error 502: ارتباط با Google Health برقرار نشد.'),
    )
    renderSettings()
    fireEvent.click(await screen.findByRole('button', { name: 'همگام‌سازی' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ارتباط با Google Health برقرار نشد.')
    // The old numbers are still on screen: a failure never reads as "0 steps".
    expect(screen.getByText(/8432/)).toBeInTheDocument()
    expect(screen.getByText(/70\.5/)).toBeInTheDocument()
  })

  it('asks before disconnecting and can be cancelled', async () => {
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(CONNECTED)
    renderSettings()
    fireEvent.click(await screen.findByRole('button', { name: 'قطع اتصال' }))
    expect(await screen.findByText(/اتصال قطع شود/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'لغو' }))
    expect(screen.queryByText(/اتصال قطع شود/)).toBeNull()
    expect(disconnectGoogleHealth).not.toHaveBeenCalled()
    expect(screen.getByText(/8432/)).toBeInTheDocument()
  })

  it('forget tokens and data behind the confirmation', async () => {
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(CONNECTED)
    vi.mocked(disconnectGoogleHealth).mockResolvedValue({ ok: true })
    renderSettings()
    fireEvent.click(await screen.findByRole('button', { name: 'قطع اتصال' }))
    fireEvent.click(await screen.findByRole('button', { name: 'قطع شود' }))
    expect(await screen.findByRole('button', { name: 'اتصال Google Health' })).toBeInTheDocument()
    expect(disconnectGoogleHealth).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/8432/)).toBeNull()
    expect(screen.queryByText(/70\.5/)).toBeNull()
    expect(await screen.findByText('اتصال Google Health قطع شد.')).toBeInTheDocument()
  })
})

describe('the OAuth return flag', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('turns success into one toast and scrubs the address bar', async () => {
    window.history.replaceState(null, '', '/settings?health=ok')
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(DISCONNECTED)
    renderSettings()
    expect(await screen.findByText('Google Health متصل شد.')).toBeInTheDocument()
    expect(window.location.search).toBe('')
  })

  it('treats denied consent as a choice, not a crash', async () => {
    window.history.replaceState(null, '', '/settings?health=denied')
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(DISCONNECTED)
    renderSettings()
    expect(await screen.findByText('اتصال Google Health لغو شد.')).toBeInTheDocument()
    expect(window.location.search).toBe('')
  })

  it('surfaces a failed exchange instead of hiding it', async () => {
    window.history.replaceState(null, '', '/settings?health=failed')
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(DISCONNECTED)
    renderSettings()
    expect(await screen.findByRole('alert')).toHaveTextContent('اتصال Google Health انجام نشد.')
    expect(window.location.search).toBe('')
  })

  it('stays silent when there is no flag', async () => {
    window.history.replaceState(null, '', '/settings')
    vi.mocked(getGoogleHealthStatus).mockResolvedValue(CONNECTED)
    renderSettings()
    await screen.findByRole('button', { name: 'همگام‌سازی' })
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
