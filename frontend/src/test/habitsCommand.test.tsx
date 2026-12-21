import { describe, expect, it, vi, afterEach } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithQuery as render } from './utils'
import Habits from '../views/Habits'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getDashboard: vi.fn(),
    getHabits: vi.fn(),
    getMonth: vi.fn(),
    updateHabit: vi.fn(),
  }
})

import { getDashboard, getHabits, getMonth, updateHabit } from '../api'

/**
 * The Habits page used to be a list of tick boxes with no sense of journey. The
 * command surface above the list now carries the day's mission plus the two
 * figures that prove a habit life is actually being built — and it must never
 * invent either number when there is nothing to count.
 */

const DASH_HABITS = [
  { id: 'h1', name: 'مطالعه صبحگاهی', completed: false, streak: { current: 5, best: 9 }, icon: 'book', color: '#22d3ee' },
  { id: 'h2', name: 'پیاده‌روی', completed: true, streak: { current: 0, best: 12 }, icon: 'footprints' },
  { id: 'h3', name: 'نوشتن', completed: false, streak: { current: 2, best: 4 }, icon: 'pen' },
]

const DASH = {
  today: '2026-10-01',
  jalali_today: '1405-07-09',
  selected_date: '2026-10-01',
  selected_jalali_date: '1405-07-09',
  stats: {
    total_habits: 3, completed_habits: 1,
    total_checklist: 0, completed_checklist: 0,
    total_items: 3, completed_items: 1, progress: 33,
  },
  habits: DASH_HABITS,
  checklist: [],
  note: '',
  report: null,
  month: {
    year: 1405, month: 7, days: [],
    habits: [
      { id: 'h1', name: 'مطالعه صبحگاهی', days: { '2026-09-30': true, '2026-09-29': true }, progress: 60 },
      { id: 'h2', name: 'پیاده‌روی', days: { '2026-09-30': true }, progress: 40 },
      { id: 'h3', name: 'نوشتن', days: {}, progress: 10 },
    ],
  },
} as never

/** getHabits() answers { habits }, and every habit carries a schedule. */
type TestHabit = { id: string; name: string; streak?: { current: number; best: number }; completed?: boolean; description?: string; goal?: string; reminder?: string }

function mockHabits(dashboard: unknown = DASH, habits: TestHabit[] = DASH_HABITS) {
  vi.mocked(getDashboard).mockResolvedValue(dashboard as never)
  // The 30-day strip fetches the months its window spans; default to none so
  // no test reaches the network and every uncovered day reads «بدون داده».
  vi.mocked(getMonth).mockResolvedValue({ year: 1405, month: 7, days: [], habits: [] } as never)
  vi.mocked(getHabits).mockResolvedValue({
    habits: habits.map((h) => ({ schedule: { type: 'daily' }, ...h })),
  } as never)
}

/** Wait for the skeleton to be replaced by the command surface. */
async function whenLoaded() {
  await screen.findByText('مأموریت امروز')
}

afterEach(() => vi.clearAllMocks())

describe('Habits command surface', () => {
  it('states the day as a mission and counts what is left', async () => {
    mockHabits()
    render(<Habits />)
    await whenLoaded()

    expect(screen.getByText('2 مأموریت باقی مانده')).toBeInTheDocument()
    expect(screen.getByText('1 از 3 عادت برای امروز انجام شده')).toBeInTheDocument()
  })

  it('shows the longest current streak, so progress is visible and not just binary', async () => {
    mockHabits()
    render(<Habits />)
    await whenLoaded()

    expect(screen.getByText('طولانی‌ترین رشتهٔ فعلی')).toBeInTheDocument()
    // ۵ is the longest live streak across the three habits above.
    const fact = screen.getByText('طولانی‌ترین رشتهٔ فعلی').closest('.habit-fact')!
    expect(fact.textContent).toContain('5')
    expect(fact.textContent).toContain('مطالعه صبحگاهی')
  })

  it('sums the month from real day maps rather than trusting a total', async () => {
    mockHabits()
    render(<Habits />)
    await whenLoaded()

    const fact = screen.getByText('انجام‌شده در این ماه').closest('.habit-fact')!
    // Three completed day entries exist across the three habits.
    expect(fact.textContent).toContain('3')
    expect(fact.textContent).toContain('از 3 نوبت')
  })

  it('never fabricates a streak or a monthly total', async () => {
    mockHabits(
      {
        ...(DASH as object),
        habits: [{ id: 'h1', name: 'تازه', completed: false, streak: { current: 0, best: 0 } }],
        month: { year: 1405, month: 7, days: [], habits: [{ id: 'h1', name: 'تازه', days: {}, progress: 0 }] },
      },
      [{ id: 'h1', name: 'تازه', streak: { current: 0, best: 0 } }],
    )
    render(<Habits />)
    await whenLoaded()

    expect(screen.getByText('هنوز شروع نشده')).toBeInTheDocument()
    expect(screen.getByText('چند روز پیاپی بساز تا اینجا پر شود')).toBeInTheDocument()
    expect(screen.getByText('بدون ثبت')).toBeInTheDocument()
    // No zero masquerading as a real measurement.
    expect(screen.queryByText('0%')).toBeNull()
  })

  it('confirms a finished day instead of leaving a count to subtract', async () => {
    mockHabits(
      {
        ...(DASH as object),
        stats: {
          total_habits: 2, completed_habits: 2,
          total_checklist: 0, completed_checklist: 0,
          total_items: 2, completed_items: 2, progress: 100,
        },
        habits: [
          { id: 'h1', name: 'یک', completed: true, streak: { current: 1, best: 1 } },
          { id: 'h2', name: 'دو', completed: true, streak: { current: 1, best: 1 } },
        ],
      },
      [
        { id: 'h1', name: 'یک', streak: { current: 1, best: 1 } },
        { id: 'h2', name: 'دو', streak: { current: 1, best: 1 } },
      ],
    )
    render(<Habits />)
    await whenLoaded()

    expect(screen.getByText('همهٔ مأموریت‌ها تمام شد')).toBeInTheDocument()
    expect(screen.getByText('2 از 2 عادت برای امروز انجام شده')).toBeInTheDocument()
  })
})

/**
 * Stage 2: the create flow persists description/goal/reminder, but the edit
 * card used to expose only name/schedule/icon/color — so anything set in the
 * wizard was frozen forever. The edit card is now symmetric with create, and
 * GET /api/habits returns the three fields so the form can prefill them.
 */
describe('Habits edit symmetry', () => {
  it('round-trips description, goal and reminder through the edit card', async () => {
    mockHabits(DASH, [
      { id: 'h1', name: 'مطالعه صبحگاهی', description: 'توضیح اولیه', goal: '20 صفحه', reminder: '07:30' },
      { id: 'h2', name: 'پیاده‌روی', completed: true },
      { id: 'h3', name: 'نوشتن' },
    ])
    vi.mocked(updateHabit).mockResolvedValue({ ok: true, habit: { id: 'h1' } } as never)
    render(<Habits />)
    await whenLoaded()

    fireEvent.click(screen.getAllByLabelText('ویرایش')[0])
    expect(screen.getByLabelText('توضیح عادت')).toHaveValue('توضیح اولیه')
    expect(screen.getByLabelText('هدف عادت')).toHaveValue('20 صفحه')
    expect(screen.getByLabelText('یادآور عادت')).toHaveValue('07:30')

    fireEvent.change(screen.getByLabelText('توضیح عادت'), { target: { value: 'توضیح تازه' } })
    fireEvent.click(screen.getByRole('button', { name: /ذخیره/ }))
    await vi.waitFor(() => expect(updateHabit).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ description: 'توضیح تازه', goal: '20 صفحه', reminder: '07:30' }),
    ))
  })
})

/**
 * D1 (audit probe 3): the strip's cells were indexed by date while the month
 * payload keyed days by Jalali day-of-month, so no cell ever matched and all
 * 30 rendered flat grey. The payload now keys by ISO date, the strip fetches
 * the months its window spans, and a day those months never covered reads
 * «بدون داده» — never a fake "not done".
 */
describe('Habits 30-day strip', () => {
  it('paints real completions from the ISO-keyed maps and marks the rest no-data', async () => {
    mockHabits()
    vi.mocked(getMonth).mockResolvedValue({
      year: 1405, month: 7, days: [],
      habits: [
        { id: 'h1', name: 'مطالعه صبحگاهی', days: { '2026-09-25': true, '2026-09-26': false }, progress: 60 },
      ],
    } as never)
    render(<Habits />)
    await whenLoaded()

    // The first card's strip: the completed day paints accent instead of the
    // flat grey that made the strip look like a dead placeholder (D1).
    const cells = () => [...document.querySelectorAll('.habit-heatmap')][0]
      .querySelectorAll<HTMLSpanElement>('.habit-heatmap-cell')
    await waitFor(() => expect([...cells()].some((cell) => cell.classList.contains('is-complete'))).toBe(true))
    const done = [...cells()].find((cell) => cell.classList.contains('is-complete'))!
    expect(done.getAttribute('title')).toContain('2026-09-25')

    // A covered day without a completion stays an honest "not done"…
    const notDone = [...cells()].find((cell) => cell.getAttribute('title')?.includes('2026-09-26'))
    expect(notDone?.getAttribute('title')).toContain('انجام‌نشده')
    expect(notDone?.classList.contains('is-unknown')).toBe(false)

    // …and days the fetched months never covered are no-data, never "not done".
    const unknown = [...cells()].filter((cell) => cell.classList.contains('is-unknown'))
    expect(unknown).toHaveLength(28)
    expect(unknown.every((cell) => cell.getAttribute('title')?.includes('بدون داده'))).toBe(true)
  })
})