import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithQuery as renderPage } from './utils'

/**
 * The Focus redesign brief, asserted from the outside.
 *
 * These are the rules a user can observe: the plan and the reality are two
 * numbers, the test question is asked before the part starts, the review only
 * appears for a part that has tests, quality is a judgement rather than a
 * number to be counted up to, and the alarm can be silenced before any form.
 */
const api = vi.hoisted(() => ({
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
  setFocusTestResult: vi.fn(),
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

/**
 * Finish a part the way a user does, so the report opens the way it opens in
 * the product — unacknowledged, with the alarm still live.
 *
 * A draft restored from localStorage deliberately opens already-acknowledged
 * (the alarm rang before the refresh and must not ring again), so the
 * completion screen can only be observed from a live finish.
 */
async function finishALivePart(user: ReturnType<typeof userEvent.setup>) {
  window.localStorage.setItem('zentra-focus-mode-v1', 'study')
  renderPage(<FocusPage />)

  await user.type(
    await screen.findByPlaceholderText('مثلاً حل تمرین‌های فصل سوم'),
    'حل تمرین',
  )
  await user.click(screen.getByRole('button', { name: /شروع پارت/ }))

  await user.click(await screen.findByRole('button', { name: /پایان پارت/ }))
  await user.click(await screen.findByRole('button', { name: /تایید/ }))
  return screen.findByText('PART COMPLETE')
}

/** A finished part, restored from the draft the page writes mid-report. */
function pendingReport(overrides: Record<string, unknown> = {}) {
  return {
    minutes: 15,
    label: 'مطالعه',
    targetMinutes: 90,
    actualSeconds: 900,
    focusSeconds: 900,
    pausedSeconds: 0,
    startedAt: '2026-03-10T09:35:00.000Z',
    endedAt: '2026-03-10T09:50:00.000Z',
    sessionId: 'srv-redesign-1',
    serverSessionId: 'srv-redesign-1',
    sessionLabel: 'مطالعه',
    ...overrides,
  }
}

function restoreReport(report: Record<string, unknown>) {
  window.localStorage.setItem('zentra-focus-mode-v1', 'study')
  window.localStorage.setItem('zentra-focus-pending-report-v1', JSON.stringify(report))
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  cancelFocusTimer()
  api.getFocusDayHistory.mockResolvedValue(EMPTY_HISTORY)
  api.getFocusHistory.mockResolvedValue(EMPTY_HISTORY)
  api.getActiveFocusSession.mockResolvedValue({ session: null })
  api.getDailyReport.mockResolvedValue({ date: '2026-03-10', text: '', stats: { progress: 0 }, submitted: false })
  api.createFocusSession.mockResolvedValue({ session: { id: 'srv-new', status: 'active', planned_duration: 25 }, duplicate: false })
  api.completeActiveFocusSession.mockResolvedValue({ session: { id: 'srv-redesign-1', minutes: 15, xp: 30 }, summary: EMPTY_HISTORY.summary })
})

afterEach(() => {
  window.localStorage.clear()
})

describe('Focus redesign — planned and actual stay apart', () => {
  it('shows the plan and the reality as two separate numbers', async () => {
    restoreReport(pendingReport())
    renderPage(<FocusPage />)

    // A 90 minute plan finished at 15 must never read as a finished 90.
    await screen.findByText('PART COMPLETE')
    const summary = document.querySelector('.completion-summary')!
    expect(summary.textContent).toContain('۹۰ دقیقه')
    expect(summary.textContent).toContain('۱۵ دقیقه')
    expect(summary.textContent).toMatch(/۷۵ دقیقه کمتر از برنامه/)
  })

  it('names an overrun rather than silently clamping it', async () => {
    restoreReport(pendingReport({ targetMinutes: 25, actualSeconds: 2400, focusSeconds: 2400, minutes: 40 }))
    renderPage(<FocusPage />)

    await screen.findByText('PART COMPLETE')
    const summary = document.querySelector('.completion-summary')!
    expect(summary.textContent).toMatch(/۱۵ دقیقه بیشتر از برنامه/)
    expect(summary.textContent).toContain('۴۰ دقیقه')
  })

  it('reports hitting the plan exactly', async () => {
    restoreReport(pendingReport({ targetMinutes: 15, actualSeconds: 900, focusSeconds: 900 }))
    renderPage(<FocusPage />)

    await screen.findByText('PART COMPLETE')
    const summary = document.querySelector('.completion-summary')!
    expect(summary.textContent).toMatch(/طبق برنامه/)
  })

  it('sends quality as 1..5 and never as the old 1..10 rating', async () => {
    const user = userEvent.setup()
    restoreReport(pendingReport({ partType: 'test' }))
    renderPage(<FocusPage />)

    const step = await screen.findByTestId('test-result-step')
    const input = (name: string) => step.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement
    await user.type(input('کل تست'), '5')
    await user.type(input('درست'), '3')
    await user.type(input('غلط'), '1')
    await user.click(screen.getByRole('button', { name: 'ادامه به گزارش پارت' }))

    await screen.findByPlaceholderText('در این پارت چه کاری انجام دادی؟')
    const scale = screen.getByRole('radiogroup', { name: 'کیفیت این پارت' })
    await user.click(within(scale).getByRole('radio', { name: /^خوب/ }))
    await user.click(screen.getByRole('button', { name: 'ثبت پارت' }))

    await waitFor(() => expect(api.completeActiveFocusSession).toHaveBeenCalled())
    const payload = api.completeActiveFocusSession.mock.calls[0][1]
    expect(payload.quality).toBe(4)
    expect(payload.quality).toBeLessThanOrEqual(5)
    // And the review travels with it, derived rather than invented.
    expect(payload.tests_total).toBe(5)
    expect(payload.tests_correct).toBe(3)
    expect(payload.tests_wrong).toBe(1)
    expect(payload.tests_unanswered).toBe(1)
  })
})

describe('Focus redesign — the test question comes first', () => {
  it('asks plainly whether the part has a test, before it can start', async () => {
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    renderPage(<FocusPage />)

    expect(await screen.findByRole('radio', { name: /بله، تست دارد/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /نه، فقط مطالعه/ })).toBeInTheDocument()
    // And it says what each answer means, so it is not a guess.
    expect(screen.getByText(/بخش آمار تست اصلاً نمایش داده نمی‌شود/)).toBeInTheDocument()
  })

  it('reveals the planned test count only when the answer is yes', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('zentra-focus-mode-v1', 'study')
    renderPage(<FocusPage />)

    const yes = await screen.findByRole('radio', { name: /بله، تست دارد/ })
    await user.click(yes)
    expect(await screen.findByText(/چند تست برای این پارت برنامه‌ریزی شده/)).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /نه، فقط مطالعه/ }))
    await waitFor(() =>
      expect(screen.queryByText(/چند تست برای این پارت برنامه‌ریزی شده/)).toBeNull(),
    )
  })
})

describe('Focus redesign — the test review', () => {
  it('never appears for a part that was declared to have no tests', async () => {
    restoreReport(pendingReport({ partType: 'study' }))
    renderPage(<FocusPage />)

    await screen.findByText('PART COMPLETE')
    // The whole block is absent, not merely empty.
    expect(screen.queryByTestId('test-result-step')).toBeNull()
    expect(screen.queryByTestId('test-result-summary')).toBeNull()
    expect(screen.queryByText('نتیجه تست‌های این پارت')).toBeNull()
  })

  it('shows every required figure for a part that has tests', async () => {
    restoreReport(pendingReport({ partType: 'test' }))
    renderPage(<FocusPage />)

    await screen.findByTestId('test-result-step')
    expect(screen.getByText('کل تست')).toBeInTheDocument()
    expect(screen.getByText('درست')).toBeInTheDocument()
    expect(screen.getByText('غلط')).toBeInTheDocument()
    expect(screen.getByText('نزده')).toBeInTheDocument()
  })

  it('computes the review exactly: 5 total, 3 right, 1 wrong, 1 unanswered', async () => {
    const user = userEvent.setup()
    restoreReport(pendingReport({ partType: 'test' }))
    renderPage(<FocusPage />)

    await screen.findByTestId('test-result-step')
    const step = screen.getByTestId('test-result-step')
    const input = (name: string) => step.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement
    await user.type(input('کل تست'), '5')
    await user.type(input('درست'), '3')
    await user.type(input('غلط'), '1')

    const relations = step.querySelector('.test-relations')!
    expect(relations.textContent).toContain('زده = درست + غلط')
    expect(relations.textContent).toContain('۴')
    expect(relations.textContent).toContain('نزده = کل − زده')
    expect(relations.textContent).toContain('۱')
    expect(relations.textContent).toContain('۷۵٪')

    await user.click(screen.getByRole('button', { name: 'ادامه به گزارش پارت' }))
    const summary = (await screen.findByTestId('test-result-summary')).textContent ?? ''
    expect(summary).toContain('۵')
    expect(summary).toContain('۴')
    expect(summary).toContain('۳')
    expect(summary).toContain('۱')
    expect(summary).toContain('۷۵٪')
  })

  it('never shows NaN when nothing was attempted', async () => {
    const user = userEvent.setup()
    restoreReport(pendingReport({ partType: 'test' }))
    renderPage(<FocusPage />)

    await screen.findByTestId('test-result-step')
    const step = screen.getByTestId('test-result-step')
    const input = (name: string) => step.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement
    await user.type(input('کل تست'), '10')

    expect(step.textContent).toContain('۰٪')
    expect(step.textContent).not.toContain('NaN')
    expect(step.textContent).not.toContain('Infinity')
  })

  it('refuses to advance on impossible counts rather than submitting them', async () => {
    const user = userEvent.setup()
    restoreReport(pendingReport({ partType: 'test' }))
    renderPage(<FocusPage />)

    await screen.findByTestId('test-result-step')
    const step = screen.getByTestId('test-result-step')
    const input = (name: string) => step.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement

    // Drive the "correct" count above the total; the shared rule must prevent
    // the attempt count from ever exceeding it.
    await user.type(input('کل تست'), '5')
    await user.type(input('درست'), '9')

    const derived = Array.from(step.querySelectorAll('.number-stepper-input')) as HTMLInputElement[]
    const fa = (text: string) => Number(text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))))
    const total = fa(derived[0].value)
    const correct = fa(derived[1].value)
    expect(correct).toBeLessThanOrEqual(total)
    expect(step.textContent).not.toContain('NaN')
  })
})

describe('Focus redesign — quality', () => {
  it('is a five-point judgement with words, not a number to count up to', async () => {
    const user = userEvent.setup()
    await finishALivePart(user)
    await user.click(await screen.findByRole('button', { name: 'فهمیدم' }))

    const scale = await screen.findByRole('radiogroup', { name: 'کیفیت این پارت' })
    const options = within(scale).getAllByRole('radio')
    expect(options).toHaveLength(5)
    // Every option is named, so nothing reads as a bare digit.
    for (const label of ['پراکنده', 'ضعیف', 'معمولی', 'خوب', 'عالی']) {
      expect(within(scale).getByText(label)).toBeInTheDocument()
    }
    expect(scale.textContent).not.toContain('/۱۰')
    expect(scale.textContent).not.toContain('از ۱۰')
  })

  it('preselects nothing, because a rating the user never gave is not a rating', async () => {
    const user = userEvent.setup()
    await finishALivePart(user)
    await user.click(await screen.findByRole('button', { name: 'فهمیدم' }))

    const scale = await screen.findByRole('radiogroup', { name: 'کیفیت این پارت' })
    expect(within(scale).getAllByRole('radio').filter((node) => node.getAttribute('aria-checked') === 'true')).toHaveLength(0)
  })

  it('marks exactly one option once chosen', async () => {
    const user = userEvent.setup()
    await finishALivePart(user)
    await user.click(await screen.findByRole('button', { name: 'فهمیدم' }))

    const scale = await screen.findByRole('radiogroup', { name: 'کیفیت این پارت' })
    await user.click(within(scale).getByRole('radio', { name: /عالی/ }))
    expect(within(scale).getAllByRole('radio').filter((n) => n.getAttribute('aria-checked') === 'true')).toHaveLength(1)
  })
})

describe('Focus redesign — the alarm comes before any form', () => {
  it('offers one obvious dismiss action before the report is reachable', async () => {
    const user = userEvent.setup()
    await finishALivePart(user)

    // The completion screen is the first thing, and the report is not on it.
    const ack = screen.getByRole('button', { name: 'فهمیدم' })
    expect(ack).toBeInTheDocument()
    // No test entry, no review, no save button until the alarm is acknowledged.
    expect(screen.queryByTestId('test-result-step')).toBeNull()
    expect(screen.queryByRole('button', { name: 'ثبت پارت' })).toBeNull()
    expect(screen.queryByPlaceholderText('در این پارت چه کاری انجام دادی؟')).toBeNull()
  })

  it('reaches the report only after the alarm is dismissed', async () => {
    const user = userEvent.setup()
    await finishALivePart(user)

    await user.click(screen.getByRole('button', { name: 'فهمیدم' }))
    await screen.findByPlaceholderText('در این پارت چه کاری انجام دادی؟')
    expect(screen.queryByRole('button', { name: 'فهمیدم' })).toBeNull()
  })

  it('does not re-ring the alarm for a draft restored after a refresh', async () => {
    // The alarm rang before the reload; ringing again on reopen is the spam
    // this guards. A restored report therefore opens straight into the report.
    restoreReport(pendingReport())
    renderPage(<FocusPage />)

    expect(await screen.findByPlaceholderText('در این پارت چه کاری انجام دادی؟')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'فهمیدم' })).toBeNull()
  })
})

describe('Focus redesign — no browser-default controls', () => {
  it('uses no native number input anywhere in the Focus report', async () => {
    const user = userEvent.setup()
    restoreReport(pendingReport({ partType: 'test' }))
    renderPage(<FocusPage />)

    const step = await screen.findByTestId('test-result-step')
    // type="number" is what renders the white spinner and native arrows.
    expect(step.querySelector('input[type="number"]')).toBeNull()
    expect(step.querySelectorAll('.number-stepper-input[type="text"]').length).toBeGreaterThan(0)

    /* fireEvent rather than user.type: the controlled input re-renders on every
       keystroke, and a character-by-character driver races that re-render
       under load. One change per field is what the component actually needs. */
    const enter = (label: string, value: string) => {
      const field = screen.getByTestId('test-result-step')
        .querySelector(`input[aria-label="${label}"]`) as HTMLInputElement
      fireEvent.change(field, { target: { value } })
    }
    enter('کل تست', '5')
    enter('درست', '3')
    enter('غلط', '1')

    // The step is only valid once the counts agree; wait for that rather than
    // assuming the click lands, which is what made this flaky under load.
    const advance = await screen.findByRole('button', { name: 'ادامه به گزارش پارت' })
    await waitFor(() => expect(advance).not.toBeDisabled())
    await user.click(advance)

    await screen.findByPlaceholderText('در این پارت چه کاری انجام دادی؟')
    const modal = document.querySelector('.study-report-modal')!
    expect(modal.querySelector('input[type="number"]')).toBeNull()
  })

  it('builds the quality choice from buttons, not a native control', async () => {
    const user = userEvent.setup()
    await finishALivePart(user)
    await user.click(screen.getByRole('button', { name: 'فهمیدم' }))

    const scale = await screen.findByRole('radiogroup', { name: 'کیفیت این پارت' })
    // A radiogroup of real buttons: no hidden radio input, no range slider.
    expect(scale.querySelector('input')).toBeNull()
    expect(scale.querySelectorAll('button[role="radio"]')).toHaveLength(5)
  })
})