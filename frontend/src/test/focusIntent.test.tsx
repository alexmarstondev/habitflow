import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const api = vi.hoisted(() => ({
  apiUrl: (path: string) => path,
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
      display_name: 'تستر',
      level: { level: 2, title: 'Builder', xp_into_level: 10, xp_for_next: 90, progress: 11, next_emoji: '⚔️', next_title: 'Warrior' },
      today: { submitted: false },
      checkin_streak: { current: 3, best: 5 },
    },
    week_activity: [],
    focus: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 },
  }),
}))

const { default: FocusPage } = await import('../views/FocusPage')
const { cancelFocusTimer } = await import('../lib/focusTimer')

const emptyHistory = { sessions: [], summary: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 } }

/**
 * The Focus ring is the centre of the deepest-work surface in the app, and it
 * used to show the same digits every single time — a countdown with no subject.
 * The session's own name now sits under the clock, but only when the user has
 * actually named something: an invented subject would be worse than none.
 */
beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  cancelFocusTimer()
  api.getFocusDayHistory.mockResolvedValue(emptyHistory)
  api.getActiveFocusSession.mockResolvedValue({ session: null })
  api.getDailyReport.mockResolvedValue({ date: '2026-03-10', text: 'report', stats: { progress: 0 }, submitted: false })
})

describe('Focus session intent', () => {
  it('shows nothing in the ring when the session has no subject yet', async () => {
    render(<FocusPage />)
    await screen.findByRole('timer')

    expect(document.querySelector('.timer-intent')).toBeNull()
  })

  it('shows the label the user typed inside the ring', async () => {
    const user = userEvent.setup()
    render(<FocusPage />)

    const field = await screen.findByDisplayValue('')
    await user.type(field, 'نوشتن فصل سوم')

    expect(await screen.findByText('نوشتن فصل سوم')).toBeInTheDocument()
    // The intent belongs to the timer itself, not to a form field elsewhere.
    expect(document.querySelector('.timer-display')?.textContent).toContain('نوشتن فصل سوم')
    expect(document.querySelector('.timer-intent')?.textContent).toBe('نوشتن فصل سوم')
  })

  it('falls back through session name, subject and objective, in that order', async () => {
    const RAW = import.meta.glob('/src/views/FocusPage.tsx', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>
    const src = RAW['/src/views/FocusPage.tsx'] ?? ''

    const at = src.indexOf('const intent =')
    expect(at, 'intent must be derived, not hardcoded').toBeGreaterThan(-1)
    const stmt = src.slice(at, src.indexOf('\n\n', at))
    // Most specific named thing wins; a session name beats a bare subject.
    expect(stmt.replace(/\s+/g, ' ')).toMatch(/sessionName\.trim\(\) \|\| subject\.trim\(\) \|\| objective\.trim\(\)/)
  })
})