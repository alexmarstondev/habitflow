import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithQuery as renderPage } from './utils'

/**
 * Focus environments (brief section C), asserted from the outside: the default
 * the reference shows, every scene offered by the picker, the chosen one
 * persisted, and «بدون صحنه» actually clearing the layer.
 */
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
  getFocusHistory: vi.fn(),
  getDailyReport: vi.fn(),
  updateFocusSession: vi.fn(),
  getFocusSession: vi.fn(),
}))

vi.mock('../api', () => ({
  ...api,
  getOverview: vi.fn().mockResolvedValue({
    profile: {
      display_name: 'تستر',
      level: { level: 3, title: 'Builder', xp_into_level: 10, xp_for_next: 90, progress: 11, next_emoji: '⚔️', next_title: 'Warrior' },
      today: { submitted: false },
      checkin_streak: { current: 3, best: 5 },
    },
    week_activity: [],
    focus: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 },
  }),
}))

const { default: FocusPage } = await import('../views/FocusPage')
const { cancelFocusTimer } = await import('../lib/focusTimer')

const EMPTY_HISTORY = {
  sessions: [],
  summary: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 },
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  cancelFocusTimer()
  api.getFocusDayHistory.mockResolvedValue(EMPTY_HISTORY)
  api.getFocusHistory.mockResolvedValue(EMPTY_HISTORY)
  api.getActiveFocusSession.mockResolvedValue({ session: null })
  api.getDailyReport.mockResolvedValue({ date: '2026-12-18', text: '', stats: { progress: 0 }, submitted: false })
})

afterEach(() => {
  window.localStorage.clear()
})

/** The page is up once its idle CTA exists. */
async function renderReady() {
  renderPage(<FocusPage />)
  await screen.findByRole('button', { name: /شروع پارت/ })
}

describe('Focus scenes', () => {
  it('defaults to the rainy library inside the timer card', async () => {
    await renderReady()
    expect(document.querySelector('.focus-timer-card .focus-scene .fsc-rain')).toBeTruthy()
    expect(document.querySelector('.focus-timer-card')?.classList.contains('has-scene')).toBe(true)
  })

  it('offers all seven environments and swaps the scene on pick', async () => {
    const user = userEvent.setup()
    await renderReady()
    expect(document.querySelectorAll('.scene-thumb')).toHaveLength(7)

    await user.click(screen.getByRole('radio', { name: 'کلبهٔ جنگل' }))
    expect(document.querySelector('.focus-scene .fsc-forest')).toBeTruthy()
    expect(document.querySelector('.focus-scene .fsc-rain')).toBeNull()
    expect(window.localStorage.getItem('zentra-focus-scene-v1')).toBe('forest')
  })

  it('honours a stored choice and «بدون صحنه» clears the layer', async () => {
    window.localStorage.setItem('zentra-focus-scene-v1', 'none')
    const user = userEvent.setup()
    await renderReady()
    expect(document.querySelector('.focus-scene')).toBeNull()
    expect(document.querySelector('.focus-timer-card')?.classList.contains('has-scene')).toBe(false)

    await user.click(screen.getByRole('radio', { name: 'میز کار شبانه' }))
    expect(document.querySelector('.focus-scene .fsc-night')).toBeTruthy()
    expect(window.localStorage.getItem('zentra-focus-scene-v1')).toBe('night')
  })
})
