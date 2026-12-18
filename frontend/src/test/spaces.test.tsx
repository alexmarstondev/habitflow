/**
 * Spaces v1 room UI — live presence, shared server-authoritative timer and
 * ephemeral chat over the WebSocket stream with a polling fallback.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

const api = vi.hoisted(() => ({
  heartbeatSpaceRoom: vi.fn(),
  leaveSpaceRoom: vi.fn(),
  sendSpaceMessage: vi.fn(),
  startSpaceTimer: vi.fn(),
  stopSpaceTimer: vi.fn(),
  spaceSocketUrl: vi.fn((chatId: string) => `ws://test/api/spaces/ws/${chatId}`),
}))
vi.mock('../api', () => api)

class FakeWebSocket {
  static instances: FakeWebSocket[] = []
  url: string
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }
  send() { /* not used: room actions go through the REST client */ }
  close() { /* disposed sockets stay inert */ }
  open() { this.onopen?.(new Event('open')) }
  emit(payload: unknown) { this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) })) }
  drop() { this.onclose?.(new CloseEvent('close')) }
}

const { SpaceRoom } = await import('../views/SpaceRoom')

const presenceIdle = [
  { user_id: 'me', name: 'سارا', since: 1, state: 'idle' as const, is_me: true },
  { user_id: 'u2', name: '@ali', since: 1, state: 'idle' as const, is_me: false },
]

const baseSnapshot = {
  chat_id: '-100',
  title: 'تیم الف',
  version: 1,
  server_now: 1_000_000,
  lengths: [25, 50],
  timer: null as null | { length_min: number; started_at: number; ends_at: number; started_by: string; started_by_name: string },
  presence: presenceIdle,
  messages: [] as { id: string; user_id: string; name: string; text: string; at: number; is_me: boolean }[],
}

function renderRoom() {
  return render(<SpaceRoom chatId="-100" />)
}

beforeEach(() => {
  vi.clearAllMocks()
  FakeWebSocket.instances = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
  api.heartbeatSpaceRoom.mockResolvedValue(baseSnapshot)
  api.leaveSpaceRoom.mockResolvedValue({ ...baseSnapshot, presence: [] })
  api.startSpaceTimer.mockResolvedValue({ ...baseSnapshot, version: 2 })
  api.stopSpaceTimer.mockResolvedValue({ ...baseSnapshot, version: 3 })
  api.sendSpaceMessage.mockResolvedValue(baseSnapshot)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('SpaceRoom', () => {
  it('joins the room, shows the roster and a live badge once the socket opens', async () => {
    renderRoom()
    await screen.findByText('اتاق تمرکز «تیم الف»')
    expect(api.heartbeatSpaceRoom).toHaveBeenCalledWith('-100')
    expect(screen.getByText('2 نفر در اتاق')).toBeInTheDocument()
    expect(screen.getByText('سارا (شما)')).toBeInTheDocument()
    expect(screen.getByText('@ali')).toBeInTheDocument()
    expect(screen.getAllByText('در اتاق')).toHaveLength(2)
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(FakeWebSocket.instances[0].url).toBe('ws://test/api/spaces/ws/-100')

    act(() => FakeWebSocket.instances[0].open())
    expect(screen.getByText('اتصال زنده')).toBeInTheDocument()
  })

  it('renders pushed snapshots and starts the shared timer for the chosen length', async () => {
    renderRoom()
    await screen.findByText('شروع جلسهٔ 25 دقیقه‌ای')
    const ws = FakeWebSocket.instances[0]
    act(() => ws.open())
    // let the on-open refresh settle before pushing the live frame
    await act(async () => { await Promise.resolve() })
    // another member's message arrives over the live socket
    act(() => ws.emit({
      ...baseSnapshot,
      type: 'snapshot',
      version: 4,
      messages: [{ id: 'm1', user_id: 'u2', name: '@ali', text: 'منم هستم', at: 2, is_me: false }],
    }))
    expect(screen.getByText('منم هستم')).toBeInTheDocument()

    const running = {
      ...baseSnapshot,
      version: 5,
      timer: { length_min: 25, started_at: 1_000_000, ends_at: 2_500_000, started_by: 'me', started_by_name: 'سارا' },
      presence: presenceIdle.map((p) => ({ ...p, state: 'focusing' as const })),
    }
    api.startSpaceTimer.mockResolvedValue(running)
    fireEvent.click(screen.getByRole('button', { name: /شروع جلسهٔ 25 دقیقه‌ای/ }))
    await waitFor(() => expect(api.startSpaceTimer).toHaveBeenCalledWith('-100', 25))
    expect(await screen.findByText('جلسهٔ 25 دقیقه‌ای · شروع‌شده توسط سارا')).toBeInTheDocument()
    expect(screen.getAllByText('در حال تمرکز')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /پایان جلسه/ })).toBeInTheDocument()
    // the countdown is rendered from server state (LTR clock)
    expect(document.querySelector('.space-clock')?.textContent).toMatch(/^2[45]:\d\d$/)

    api.stopSpaceTimer.mockResolvedValue({ ...baseSnapshot, version: 6 })
    fireEvent.click(screen.getByRole('button', { name: /پایان جلسه/ }))
    await waitFor(() => expect(api.stopSpaceTimer).toHaveBeenCalledWith('-100'))
    expect(await screen.findByText('یک جلسهٔ مشترک شروع کن تا همهٔ حاضرین در اتاق با هم تمرکز کنند.')).toBeInTheDocument()
  })

  it('sends a chat message, clears the draft, and surfaces a server refusal', async () => {
    renderRoom()
    const input = await screen.findByLabelText('پیام اتاق')
    fireEvent.change(input, { target: { value: '  امروز کد می‌زنم  ' } })
    api.sendSpaceMessage.mockResolvedValueOnce({
      ...baseSnapshot,
      version: 2,
      messages: [{ id: 'm1', user_id: 'me', name: 'سارا', text: 'امروز کد می‌زنم', at: 2, is_me: true }],
    })
    fireEvent.click(screen.getByRole('button', { name: /ارسال$/ }))
    await waitFor(() => expect(api.sendSpaceMessage).toHaveBeenCalledWith('-100', 'امروز کد می‌زنم'))
    expect(await screen.findByText('امروز کد می‌زنم')).toBeInTheDocument()
    expect((screen.getByLabelText('پیام اتاق') as HTMLInputElement).value).toBe('')

    api.sendSpaceMessage.mockRejectedValueOnce(new Error('API error 429: کمی آرام‌تر؛ پیام‌ها پشت سر هم زیاد شد.'))
    fireEvent.change(screen.getByLabelText('پیام اتاق'), { target: { value: 'باز' } })
    fireEvent.click(screen.getByRole('button', { name: /ارسال$/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('کمی آرام‌تر؛ پیام‌ها پشت سر هم زیاد شد.')
    // the refused draft stays in the box
    expect((screen.getByLabelText('پیام اتاق') as HTMLInputElement).value).toBe('باز')
  })

  it('falls back to periodic heartbeats when the socket cannot stay open, and leaves on unmount', async () => {
    vi.useFakeTimers()
    const view = renderRoom()
    await act(async () => { await Promise.resolve() })
    expect(api.heartbeatSpaceRoom).toHaveBeenCalledTimes(1)
    const first = FakeWebSocket.instances[0]
    act(() => first.drop())
    expect(screen.getByText(/حالت پشتیبان — هر 15 ثانیه به‌روزرسانی/)).toBeInTheDocument()
    // the close handler refreshes immediately and starts the 15s poll
    await act(async () => { await Promise.resolve() })
    expect(api.heartbeatSpaceRoom).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
    expect(api.heartbeatSpaceRoom.mock.calls.length).toBeGreaterThanOrEqual(3)
    // the socket reconnect was scheduled and attempted
    expect(FakeWebSocket.instances.length).toBeGreaterThanOrEqual(2)

    view.unmount()
    expect(api.leaveSpaceRoom).toHaveBeenCalledWith('-100')
  })

  it('shows a connection notice when the first heartbeat fails, yet a socket snapshot still opens the room', async () => {
    api.heartbeatSpaceRoom.mockRejectedValueOnce(new Error('Network request failed.'))
    renderRoom()
    expect(await screen.findByRole('alert')).toHaveTextContent('اتصال به اتاق برقرار نشد.')
    const ws = FakeWebSocket.instances[0]
    act(() => ws.emit({ ...baseSnapshot, type: 'snapshot', version: 9 }))
    expect(await screen.findByText('اتاق تمرکز «تیم الف»')).toBeInTheDocument()
  })
})
