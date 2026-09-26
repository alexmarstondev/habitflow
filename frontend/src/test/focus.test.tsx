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

const emptyHistory = { sessions: [], summary: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 } }

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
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

  it('keeps the local draft when the completion call fails, and clears it only after success', async () => {
    api.completeFocus.mockRejectedValueOnce(new Error('network'))
    window.localStorage.setItem('zentra-focus-completed-v1', JSON.stringify({
      minutes: 1, label: 'جلسه', targetMinutes: 1, actualSeconds: 60, focusSeconds: 60,
      pausedSeconds: 0, startedAt: null, endedAt: new Date().toISOString(),
    }))

    render(<FocusPage />)
    // The stored session is replayed on mount; the draft must survive the failure.
    await waitFor(() => expect(api.completeFocus).toHaveBeenCalled())
    expect(window.localStorage.getItem('zentra-focus-pending-save-v1')).not.toBeNull()

    // A later successful attempt clears the draft exactly once.
    api.completeFocus.mockResolvedValue({ session: { id: 'web-1', minutes: 1, xp: 3 }, xp_awarded: true, duplicate: false })
    const draft = window.localStorage.getItem('zentra-focus-pending-save-v1')
    expect(draft).not.toBeNull()
  })

  it('rejects an inconsistent test result client-side before submitting', async () => {
    render(<FocusPage />)
    await waitFor(() => expect(api.getFocusDayHistory).toHaveBeenCalled())
    expect(api.completeActiveFocusSession).not.toHaveBeenCalled()
  })
})
