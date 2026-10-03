import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithQuery as render } from './utils'
import Dashboard from '../views/Dashboard'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getOverview: vi.fn(),
    getGoals: vi.fn(),
    getActivity: vi.fn(),
    getNutritionDay: vi.fn(),
  }
})

import { getActivity, getGoals, getNutritionDay, getOverview } from '../api'

const LEVEL = {
  level: 1, title: 'Rookie', emoji: '🌱', xp_total: 50, xp_into_level: 50,
  xp_for_next: 50, progress: 50, next_title: 'Rookie', next_emoji: '🌱',
}

const OVERVIEW = {
  profile: {
    display_name: 'Sara Karimi', photo_url: null, avatar_icon: null,
    today: { submitted: false }, checkin_streak: { current: 3, best: 12 }, level: LEVEL,
  },
  week_activity: [],
  focus: { today_minutes: 0 },
  unread_notifications: 0,
  group_rank: null,
} as never

const EMPTY_ACTIVITY = { events: [], days: [], summary: null } as never

const BOARD = {
  today: '2026-10-01', jalali_today: '1405-07-09',
  stats: { total_habits: 2, completed_habits: 1, total_checklist: 1, completed_checklist: 1, total_items: 3, completed_items: 2, progress: 67 },
  habits: [], checklist: [], note: '', report: null,
  selected_date: '2026-10-01', selected_jalali_date: '1405-07-09',
  month: {} as never,
} as never

function mockEmptyHome() {
  vi.mocked(getOverview).mockResolvedValue(OVERVIEW)
  vi.mocked(getGoals).mockResolvedValue({ goals: [] })
  vi.mocked(getActivity).mockResolvedValue(EMPTY_ACTIVITY)
  vi.mocked(getNutritionDay).mockRejectedValue(new Error('no nutrition'))
}

function renderHome() {
  return render(<Dashboard onNavigate={() => undefined} loading={false} unread={0} data={BOARD} />)
}

afterEach(() => vi.clearAllMocks())

describe('Section 9.1 — information hierarchy', () => {
  it('splits the page into the primary column (items 1-5) and the rail (6-9)', async () => {
    mockEmptyHome()
    renderHome()
    // The skeleton stands in until `overview` resolves; query after the swap.
    await screen.findByText('پیشرفت امروز')

    const main = document.querySelector('.dash-main')
    const rail = document.querySelector('.dash-rail')
    expect(main).not.toBeNull()
    expect(rail).not.toBeNull()

    // Primary column: greeting → weekly trend → today status → next action → quick actions.
    expect(main!.querySelector('.dash-header')).not.toBeNull()
    expect(main!.querySelector('.dash-week')).not.toBeNull()
    expect(main!.querySelector('.dash-today')).not.toBeNull()
    expect(main!.querySelector('.dash-today-next')).not.toBeNull()
    expect(main!.querySelector('.dash-quick')).not.toBeNull()

    // Rail: momentum → recent activity → (optional) insight → (optional) goals.
    expect(rail!.querySelector('.dash-momentum')).not.toBeNull()
    expect(rail!.querySelector('.dash-activity')).not.toBeNull()

    // Mobile stacks in this DOM order, so main must precede the rail.
    expect(main!.compareDocumentPosition(rail!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('omits the optional insight and goal sections instead of showing a placeholder', async () => {
    mockEmptyHome()
    renderHome()

    await screen.findByText('پیشرفت امروز')
    expect(document.body.textContent).not.toContain('هنوز داده کافی نیست')
    expect(document.querySelector('.dash-insight')).toBeNull()
    expect(document.querySelector('.dash-goals')).toBeNull()
    expect(document.querySelector('.dash-side')).toBeNull()
  })
})

describe('Section 9.1 item 5 — quick actions', () => {
  it('renders four shortcuts, each icon plus label and never icon-only', async () => {
    mockEmptyHome()
    renderHome()

    await screen.findByText('پیشرفت امروز')
    const quick = document.querySelector('.dash-quick')
    expect(quick).not.toBeNull()

    const buttons = Array.from(quick!.querySelectorAll('button'))
    expect(buttons).toHaveLength(4)
    for (const button of buttons) {
      expect(button.querySelector('svg')).not.toBeNull()
      expect(button.textContent?.trim()).not.toBe('')
    }
    // Scoped to the quick bar: "شروع تمرکز" is also the next-action CTA's label
    // and "چک‌لیست" is also a stat label, so a page-wide lookup is ambiguous.
    const labels = quick!.textContent ?? ''
    for (const label of ['شروع تمرکز', 'ثبت عادت', 'ثبت وعده', 'چک‌لیست']) {
      expect(labels).toContain(label)
    }
  })
})

describe('Section 9.1 item 7 — recent activity', () => {
  it('shows the last five events rather than the whole feed', async () => {
    mockEmptyHome()
    const events = Array.from({ length: 8 }, (_, index) => ({
      id: `ev-${index}`,
      type: 'habit' as const,
      title: `عادت ${index}`,
      occurredAt: '2026-10-01T08:00:00Z',
      status: 'completed',
    }))
    vi.mocked(getActivity).mockResolvedValue({ events, days: [], summary: null } as never)

    renderHome()

    await waitFor(() => expect(document.querySelectorAll('.dash-event')).toHaveLength(5))
    expect(screen.getByText('عادت 0')).toBeInTheDocument()
    expect(screen.queryByText('عادت 5')).toBeNull()
  })
})
