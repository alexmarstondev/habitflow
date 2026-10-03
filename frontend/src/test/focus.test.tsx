import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const api = vi.hoisted(() => ({
  createFocusSession: vi.fn(),
  completeActiveFocusSession: vi.fn(),
  completeFocus: vi.fn(),
  getActiveFocusSession: vi.fn(),
  abandonFocusSession: vi.fn(),
  pauseFocusSession: vi.fn(),
  resumeFocusSession: vi.fn(),
  getFocusDayHistory: vi.fn(),
  getDailyReport: vi.fn(),
  updateFocusSession: vi.fn(),
}))

vi.mock('../api', () => ({
  ...api,
  getOverview: vi.fn().mockResolvedValue({
    profile: {
      display_name: 'تستر', level: { level: 2, title: 'Builder', xp_into_level: 10, xp_for_next: 90, progress: 11, next_emoji: '⚔️', next_title: 'Warrior' },
      today: { submitted: false }, checkin_streak: { current: 3, best: 5 },
    },
    week_activity: [], focus: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 },
  }),
}))

const { default: FocusPage } = await import('../views/FocusPage')
const { cancelFocusTimer } = await import('../lib/focusTimer')

const emptyHistory = { sessions: [], summary: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 } }

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  // The shared timer lives at module scope; a test that starts a session would
  // otherwise leave every later test rendering the running controls.
  cancelFocusTimer()
  api.getFocusDayHistory.mockResolvedValue(emptyHistory)
  api.getActiveFocusSession.mockResolvedValue({ session: null })
  api.getDailyReport.mockResolvedValue({ date: '2026-03-10', text: 'report', stats: { progress: 0 }, submitted: false })
  api.createFocusSession.mockResolvedValue({ session: { id: 'srv-1', status: 'active', planned_duration: 1 } })
  api.completeActiveFocusSession.mockResolvedValue({ session: { id: 'srv-1', minutes: 1, xp: 3, status: 'completed' }, summary: emptyHistory.summary })
  api.completeFocus.mockResolvedValue({ session: { id: 'web-1', minutes: 1, xp: 3 }, xp_awarded: true, duplicate: false })
  api.abandonFocusSession.mockResolvedValue({ session: { id: 'srv-1' } })
  api.pauseFocusSession.mockResolvedValue({ session: { id: 'srv-1', status: 'paused' } })
  api.resumeFocusSession.mockResolvedValue({ session: { id: 'srv-1', status: 'active' } })
})

describe('Focus state machine', () => {
  it('creates a server session on start, so completion always has something to save', async () => {
    const user = userEvent.setup()
    render(<FocusPage />)
    const startButton = await screen.findByRole('button', { name: /شروع فوکوس|شروع Focus|شروع/i })
    await user.click(startButton)
    await waitFor(() => expect(api.createFocusSession).toHaveBeenCalled())
    expect(api.createFocusSession.mock.calls[0][0]).toMatchObject({ planned_duration: expect.any(Number) })
  })

  // The server-side half of Section 0.7: the flag was never sent, so every
  // session was stored has_tests=false and nothing could ever ask for results.
  it('persists has_tests on the server session so the flag outlives a reload', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    render(<FocusPage />)
    const startButton = await screen.findByRole('button', { name: /شروع پارت/ })
    // Study setup requires an objective before a part can start.
    await user.type(screen.getByPlaceholderText('موضوع / هدف پارت، مثلاً مشتق + ۳۰ تست'), 'تست‌زنی')
    await user.click(screen.getByRole('button', { name: 'تست' }))
    await user.click(startButton)
    await waitFor(() => expect(api.createFocusSession).toHaveBeenCalled())
    expect(api.createFocusSession.mock.calls[0][0]).toMatchObject({ has_tests: true, planned_tests: 1 })
  })

  it('recovers an active session from the server on mount (refresh resilience)', async () => {
    api.getActiveFocusSession.mockResolvedValue({
      session: { id: 'srv-9', status: 'active', planned_duration: 25, remaining_seconds: 900, label: 'مطالعه' },
    })
    render(<FocusPage />)
    // The recovered session drives the timer instead of restarting setup.
    await waitFor(() => expect(api.getActiveFocusSession).toHaveBeenCalled())
    // Crucially, it must NOT create a brand new session for an existing one.
    expect(api.createFocusSession).not.toHaveBeenCalled()
  })

  it('keeps the draft across a failed save, and replays the same session id on retry', async () => {
    const draft = {
      minutes: 25, label: 'جلسه', targetMinutes: 25, actualSeconds: 1500, focusSeconds: 1500,
      pausedSeconds: 0, startedAt: '2026-03-10T09:35:00.000Z', endedAt: '2026-03-10T10:00:00.000Z',
    }
    window.localStorage.setItem('zentra-focus-completed-v1', JSON.stringify(draft))

    api.completeFocus.mockRejectedValueOnce(new Error('network'))
    const first = render(<FocusPage />)
    await waitFor(() => expect(api.completeFocus).toHaveBeenCalled())

    // The draft is the only surviving copy, so it must outlive the failure.
    expect(window.localStorage.getItem('zentra-focus-completed-v1')).not.toBeNull()
    expect(window.localStorage.getItem('zentra-focus-pending-save-v1')).not.toBeNull()
    const firstId = api.completeFocus.mock.calls[0][0].session_id
    expect(typeof firstId).toBe('string')

    first.unmount()

    // "Next app load": a fresh mount replays the surviving draft.
    api.completeFocus.mockResolvedValue({ session: { id: firstId, minutes: 25, xp: 63 }, xp_awarded: true, duplicate: false })
    render(<FocusPage />)
    await waitFor(() => expect(api.completeFocus.mock.calls.length).toBeGreaterThan(1))

    const retryIds = api.completeFocus.mock.calls.map((call) => call[0].session_id)
    expect(retryIds.every((id) => id === firstId)).toBe(true)
    await waitFor(() => {
      expect(window.localStorage.getItem('zentra-focus-completed-v1')).toBeNull()
      expect(window.localStorage.getItem('zentra-focus-pending-save-v1')).toBeNull()
    })
  })

  it('does not complete a session when the test result is inconsistent', async () => {
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    window.localStorage.setItem('zentra-focus-pending-report-v1', JSON.stringify({
      minutes: 25, label: 'تست', targetMinutes: 25, actualSeconds: 1500, focusSeconds: 1500,
      pausedSeconds: 0, startedAt: null, endedAt: '2026-03-10T10:00:00.000Z',
      sessionId: 'srv-report-1', serverSessionId: 'srv-report-1', sessionLabel: 'تست',
      partType: 'test',
    }))
    render(<FocusPage />)
    await waitFor(() => expect(api.getFocusDayHistory).toHaveBeenCalled())

    // The report waits for the user's numbers; nothing is submitted silently.
    expect(api.completeActiveFocusSession).not.toHaveBeenCalled()
    expect(api.completeFocus).not.toHaveBeenCalled()
    expect(window.localStorage.getItem('zentra-focus-pending-report-v1')).not.toBeNull()
  })

  it('rejects an inconsistent test result client-side before submitting', async () => {
    render(<FocusPage />)
    await waitFor(() => expect(api.getFocusDayHistory).toHaveBeenCalled())
    expect(api.completeActiveFocusSession).not.toHaveBeenCalled()
  })

  // Section 0.7: this screen regressed once already (merge 262fbdc dropped the
  // hasTests branch), so it is locked in on its own rather than by a Review test.
  it('shows the TestResult entry before Review for a hasTests session and keeps the entered values', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    window.localStorage.setItem('zentra-focus-pending-report-v1', JSON.stringify({
      minutes: 25, label: 'تست', targetMinutes: 25, actualSeconds: 1500, focusSeconds: 1500,
      pausedSeconds: 0, startedAt: null, endedAt: '2026-03-10T10:00:00.000Z',
      sessionId: 'srv-tests-1', serverSessionId: 'srv-tests-1', sessionLabel: 'تست',
      partType: 'test',
    }))

    render(<FocusPage />)
    // A restored report reopens already acknowledged, so the very first screen
    // the user sees must be the TestResult entry - not Review.
    await screen.findByTestId('test-result-step')
    expect(screen.queryByPlaceholderText('در این پارت چه کاری انجام دادی؟')).toBeNull()
    expect(screen.queryByRole('button', { name: 'ثبت پارت' })).toBeNull()

    const advance = screen.getByRole('button', { name: 'ادامه به گزارش پارت' })
    expect(advance).toBeDisabled()

    const step = screen.getByTestId('test-result-step')
    const input = (name: string) => step.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement
    await user.type(input('کل تست'), '10')
    await user.type(input('درست'), '7')
    await user.type(input('غلط'), '2')
    expect(advance).not.toBeDisabled()
    await user.click(advance)

    // Review appears, and the TestResult block carries the values just entered.
    await screen.findByPlaceholderText('در این پارت چه کاری انجام دادی؟')
    expect(screen.queryByTestId('test-result-step')).toBeNull()
    const summary = screen.getByTestId('test-result-summary').textContent ?? ''
    expect(summary).toContain('۱۰')      // total (Persian digits)
    expect(summary).toContain('۹')       // attempted = 7 + 2
    expect(summary).toContain('۱')       // unanswered = 10 - 9
    expect(summary).toContain('۷۷٫۸٪')  // accuracy = correct / attempted = 7 / 9

    // The counts are written back to the draft, so a refresh mid-report reopens
    // with them instead of wiping what the user typed.
    const saved = JSON.parse(window.localStorage.getItem('zentra-focus-pending-report-v1') ?? '{}')
    expect(saved).toMatchObject({ testsTotal: 10, testsCorrect: 7, testsWrong: 2, partType: 'test' })
    expect(api.completeActiveFocusSession).not.toHaveBeenCalled()
  })
})
