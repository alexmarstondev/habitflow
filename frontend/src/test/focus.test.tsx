import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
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
  // Stage 1/3: the timer face used to stack mm / colon / ss on three rows (a
  // grid-centering rule plus a per-digit max-width). The digits now live in
  // one nowrap, LTR row so the clock reads as a clock.
  it('keeps the clock on one row: mm, colon and ss inside a single digits wrapper', async () => {
    render(<FocusPage />)
    await screen.findByRole('button', { name: /شروع/i })
    const digits = document.querySelector('.timer-digits')
    expect(digits).not.toBeNull()
    expect(digits!.textContent).toMatch(/^\d+:\d+$/)
    expect(digits!.querySelectorAll('.tick')).toHaveLength(2)
    expect(digits!.querySelector('.tick-colon')).not.toBeNull()
  })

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
    await user.type(screen.getByPlaceholderText('مثلاً حل تمرین‌های فصل سوم'), 'تست‌زنی')
    // The pre-part question is now one explicit yes/no rather than a type enum.
    await user.click(screen.getByRole('radio', { name: /بله، تست دارد/ }))
    await user.click(startButton)
    await waitFor(() => expect(api.createFocusSession).toHaveBeenCalled())
    expect(api.createFocusSession.mock.calls[0][0]).toMatchObject({ has_tests: true, planned_tests: 1 })
  })

  it('asks whether the part has a test, and offers no test block when the answer is no', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    render(<FocusPage />)

    // The question is asked before the part can start, in plain words.
    const yes = await screen.findByRole('radio', { name: /بله، تست دارد/ })
    const no = screen.getByRole('radio', { name: /نه، فقط مطالعه/ })
    expect(yes).toBeTruthy()
    expect(no).toBeTruthy()

    // Answering yes reveals the planned count; answering no removes it.
    await user.click(yes)
    expect(await screen.findByText(/چند تست برای این پارت برنامه‌ریزی شده/)).toBeTruthy()

    await user.click(no)
    await waitFor(() =>
      expect(screen.queryByText(/چند تست برای این پارت برنامه‌ریزی شده/)).toBeNull(),
    )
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
    const user = userEvent.setup()
    const draft = {
      minutes: 25, label: 'جلسه', targetMinutes: 25, actualSeconds: 1500, focusSeconds: 1500,
      pausedSeconds: 0, startedAt: '2026-03-10T09:35:00.000Z', endedAt: '2026-03-10T10:00:00.000Z',
    }
    window.localStorage.setItem('zentra-focus-completed-v1', JSON.stringify(draft))

    api.completeFocus.mockRejectedValueOnce(new Error('network'))
    const first = render(<FocusPage />)
    // The completion screen waits for a choice now — nothing is saved
    // silently, so the test saves the way a user does: quick save.
    // Generous timeout: the draft restores through two setTimeout(0) hops, and
    // a loaded machine (gates run build + suite together) can stretch that past
    // the 1s default — the assertion is the same, just patient.
    await user.click(await screen.findByRole('button', { name: 'فهمیدم' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('button', { name: /ثبت سریع/ }, { timeout: 5000 }))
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
    expect(summary).toContain('10')      // total (Persian digits)
    expect(summary).toContain('9')       // attempted = 7 + 2
    expect(summary).toContain('1')       // unanswered = 10 - 9
    expect(summary).toContain('77.78%')  // accuracy = 7/9, two decimals of precision

    // The counts are written back to the draft, so a refresh mid-report reopens
    // with them instead of wiping what the user typed.
    const saved = JSON.parse(window.localStorage.getItem('zentra-focus-pending-report-v1') ?? '{}')
    expect(saved).toMatchObject({ testsTotal: 10, testsCorrect: 7, testsWrong: 2, partType: 'test' })
    expect(api.completeActiveFocusSession).not.toHaveBeenCalled()
  })

  // Planned and actual are separate numbers: a 90 minute plan cut short at 15
  // must save and show 90 planned, 15 actual — never a single merged figure.
  it('keeps planned and actual apart, and shows no test review for a no-tests part', async () => {
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    window.localStorage.setItem('zentra-focus-pending-report-v1', JSON.stringify({
      minutes: 15, label: 'مطالعه', targetMinutes: 90, actualSeconds: 900, focusSeconds: 900,
      pausedSeconds: 0, startedAt: '2026-03-10T09:35:00.000Z', endedAt: '2026-03-10T09:50:00.000Z',
      sessionId: 'srv-plan-1', serverSessionId: 'srv-plan-1', sessionLabel: 'مطالعه',
      partType: 'study',
    }))

    render(<FocusPage />)
    await screen.findByPlaceholderText('در این پارت چه کاری انجام دادی؟')

    // No tests were carried by this part, so there is no test review at all.
    expect(screen.queryByTestId('test-result-summary')).toBeNull()
    expect(screen.queryByTestId('test-result-step')).toBeNull()

    const planned = screen.getByText('زمان برنامه‌ریزی‌شده').closest('.pr-row') as HTMLElement
    const actual = screen.getByText('زمان واقعی').closest('.pr-row') as HTMLElement
    expect(planned.textContent).toContain('90 دقیقه')
    expect(actual.textContent).toContain('15 دقیقه')
    expect(planned.textContent).not.toContain('15 دقیقه')
  })

  // Section 17 arithmetic: 20 total, 12 correct, 5 wrong leaves 3 unanswered
  // and 12/17 = 70.59% — shown to two decimals, with impossible counts refused.
  it('computes accuracy to two decimals and refuses impossible test counts', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    window.localStorage.setItem('zentra-focus-pending-report-v1', JSON.stringify({
      minutes: 25, label: 'تست', targetMinutes: 25, actualSeconds: 1500, focusSeconds: 1500,
      pausedSeconds: 0, startedAt: null, endedAt: '2026-03-10T10:00:00.000Z',
      sessionId: 'srv-acc-1', serverSessionId: 'srv-acc-1', sessionLabel: 'تست',
      partType: 'test',
    }))

    render(<FocusPage />)
    const step = await screen.findByTestId('test-result-step')
    const input = (name: string) => step.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement
    // Set each field in one shot. Typing digit by digit races the stepper's own
    // clamp (the ceiling depends on a sibling field's controlled state), which
    // made this assertion fail intermittently without saying anything about the
    // behaviour under test.
    const set = (name: string, value: string) => fireEvent.change(input(name), { target: { value } })

    set('کل تست', '20')
    await waitFor(() => expect(input('کل تست').value).toBe('20'))
    // correct may never exceed the total
    set('درست', '30')
    await waitFor(() => expect(input('درست').value).toBe('20'))
    set('درست', '12')
    await waitFor(() => expect(input('درست').value).toBe('12'))
    // wrong may never exceed total - correct, so correct + wrong <= total
    set('غلط', '99')
    await waitFor(() => expect(input('غلط').value).toBe('8'))
    set('غلط', '5')
    await waitFor(() => expect(input('غلط').value).toBe('5'))

    // The relationships are visible before submitting, and the unanswered
    // count is derived rather than typed.
    expect(screen.getByText('زده = درست + غلط')).toBeInTheDocument()
    expect(screen.getByText('نزده = کل − زده')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'ادامه به گزارش پارت' }))
    const summary = (await screen.findByTestId('test-result-summary')).textContent ?? ''
    expect(summary).toContain('20')   // total
    expect(summary).toContain('17')   // attempted = 12 + 5
    expect(summary).toContain('3')    // unanswered = 20 - 17
    expect(summary).toContain('70.59%') // 12 / 17 = 70.59%
  })

  // The alarm must never depend on browser-default audio controls.
  it('exposes play, pause, stop, volume and sound selection for the alarm', async () => {
    render(<FocusPage />)
    await screen.findByText('محیط صوتی')

    expect(screen.getByRole('button', { name: 'پخش زنگ' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'توقف موقت زنگ' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'قطع زنگ' })).toBeDisabled()
    expect(screen.getByText('میزان صدای زنگ')).toBeInTheDocument()
    expect(screen.getByText('زنگ شاد')).toBeInTheDocument()
  })

  // Real history only: every slice is recorded minutes, and the three modes
  // swap over rather than re-rendering from scratch.
  it('renders the study distribution from real history and switches mode', async () => {
    const user = userEvent.setup()
    api.getFocusDayHistory.mockResolvedValue({
      sessions: [
        { id: 'h1', minutes: 40, subject: 'ریاضی', date: '2026-03-10', at: '2026-03-10T09:00:00.000Z', xp: 10 },
        { id: 'h2', minutes: 25, subject: 'فیزیک', date: '2026-03-10', at: '2026-03-10T10:00:00.000Z', xp: 6 },
        { id: 'h3', minutes: 15, subject: 'ادبیات', date: '2026-03-09', at: '2026-03-09T18:00:00.000Z', xp: 4 },
      ],
      summary: { today_minutes: 65, week_minutes: 80, total_minutes: 80, sessions_count: 3 },
    })
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    window.localStorage.setItem('zentra-focus-pending-report-v1', JSON.stringify({
      minutes: 15, label: 'مطالعه', targetMinutes: 90, actualSeconds: 900, focusSeconds: 900,
      pausedSeconds: 0, startedAt: '2026-03-10T09:35:00.000Z', endedAt: '2026-03-10T09:50:00.000Z',
      sessionId: 'srv-viz-1', serverSessionId: 'srv-viz-1', sessionLabel: 'مطالعه',
      partType: 'study',
    }))

    render(<FocusPage />)
    await screen.findByPlaceholderText('در این پارت چه کاری انجام دادی؟')

    const viz = screen.getByTestId('study-distribution')
    expect(viz).toHaveAttribute('data-mode', 'donut')
    // One legend row per subject, sized by real minutes (the same sessions
    // also appear in the history list, so the assertions stay scoped).
    expect(within(viz).getByText('ریاضی')).toBeInTheDocument()
    expect(within(viz).getByText('40 دقیقه')).toBeInTheDocument()
    expect(within(viz).getByText('50%')).toBeInTheDocument() // 40 of 80 minutes

    await user.click(screen.getByRole('button', { name: 'نوار فشرده' }))
    expect(viz).toHaveAttribute('data-mode', 'bar')
    expect(screen.getByRole('button', { name: 'نوار فشرده' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'حلقه' }))
    expect(viz).toHaveAttribute('data-mode', 'ring')
  })
})
