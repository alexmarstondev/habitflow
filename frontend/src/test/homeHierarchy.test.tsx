import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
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
    getCalendarHistory: vi.fn(),
  }
})

import { getActivity, getCalendarHistory, getGoals, getNutritionDay, getOverview } from '../api'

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
  return render(<Dashboard onNavigate={() => undefined} onDateChange={() => undefined} loading={false} unread={0} data={BOARD} />)
}

/** Wait until the skeleton has been swapped for the real Home. */
async function whenLoaded() {
  await screen.findByText('پیشرفت امروز')
}

afterEach(() => vi.clearAllMocks())

describe('Home structure — rebuilt hierarchy', () => {
  it('spans the hero full width, then splits detail into primary (next→quick) and rail (momentum→rhythm→activity)', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    const view = document.querySelector('.home-view')
    expect(view).not.toBeNull()

    // 1 — personal header sits above the grid.
    expect(view!.querySelector(':scope > .home-header')).not.toBeNull()

    const grid = view!.querySelector('.home-grid')
    const primary = grid?.querySelector('.home-primary')
    const rail = grid?.querySelector('.home-rail')
    expect(grid).not.toBeNull()
    expect(primary).not.toBeNull()
    expect(rail).not.toBeNull()

// The hero is the one dominant surface, so it spans the whole grid rather than
// sitting inside a column - that is what removed the dead quadrant.
expect(grid!.querySelector(':scope > .home-hero')).not.toBeNull()

// …and the year graph is a full-width row of its own beneath it:53 weeks of
// history squeezed into one column renders as an unreadable strip.
expect(grid!.querySelector(':scope > .home-year')).not.toBeNull()

// Primary: next action → quick actions.
expect(primary!.querySelector('.home-next')).not.toBeNull()
expect(primary!.querySelector('.home-quick')).not.toBeNull()

    // Rail: momentum → weekly rhythm → recent activity.
    expect(rail!.querySelector('.home-momentum')).not.toBeNull()
    expect(rail!.querySelector('.home-week')).not.toBeNull()
    expect(rail!.querySelector('.home-activity')).not.toBeNull()

    // Mobile stacks in DOM order: primary must precede the rail.
    expect(primary!.compareDocumentPosition(rail!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('renders exactly one primary CTA — the next action, never a wall of buttons', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    const view = document.querySelector('.home-view')!
    expect(view.querySelectorAll('.home-hero')).toHaveLength(1)
    expect(view.querySelectorAll('.btn.primary')).toHaveLength(1)
    // The hero's own affordance is secondary, so it can never compete.
    expect(view.querySelector('.hero-continue')?.classList.contains('primary')).toBe(false)
  })

  it('drops the old card-wall surfaces and the goals/insight sections entirely', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    // Rebuilt from scratch: none of the old Dashboard surface names survive
    // (`.dash-link` / `.dash-inline-error` are shared utilities kept on purpose).
    for (const stale of ['.dash-main', '.dash-header', '.dash-week', '.dash-today', '.dash-today-next', '.dash-quick', '.dash-momentum', '.dash-activity', '.dash-event', '.dash-insight', '.dash-goals', '.dash-side']) {
      expect(document.querySelector(stale)).toBeNull()
    }
    expect(document.body.textContent).not.toContain('هنوز داده کافی نیست')
    // Home no longer asks the server for goals.
    expect(vi.mocked(getGoals)).not.toHaveBeenCalled()
  })

  it('greets the real person, never a brand slogan or a level title', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    expect((await screen.findAllByText(/Sara/)).length).toBeGreaterThan(0)
    for (const forbidden of ['Personal Growth OS', 'Rookie', 'Builder', 'undefined', 'null']) {
      expect(document.body.textContent).not.toContain(forbidden)
    }
    // Level renders as a number chip, not as the English rank title.
    expect(await screen.findByText(/سطح/)).toBeInTheDocument()
  })
})

describe('Home composition — masthead and live shortcuts', () => {
  it('keeps the level chip and the day selector in one masthead cluster', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    const meta = document.querySelector('.home-header .home-meta')
    expect(meta).not.toBeNull()
    expect(meta!.querySelector('.home-chips')).not.toBeNull()
    expect(meta!.querySelector('.home-date-nav')).not.toBeNull()
  })

  it('reports the real remaining work inside the quick shortcuts', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    // BOARD: 2 habits with 1 done, and a checklist that is fully complete.
    const quick = document.querySelector('.home-quick')!
    expect(quick.textContent).toContain('1 عادت مانده')
    expect(quick.textContent).toContain('همه انجام شد')
    expect(quick.textContent).toContain('کالری‌شمار فعال نیست')
  })
})

describe('Home item 4 — quick actions', () => {
  it('renders four shortcuts, each icon plus label and never icon-only', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    const quick = document.querySelector('.home-quick')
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

describe('Home item 7 — recent activity', () => {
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

    await waitFor(() => expect(document.querySelectorAll('.activity-event')).toHaveLength(5))
    expect(screen.getByText('عادت 0')).toBeInTheDocument()
    expect(screen.queryByText('عادت 5')).toBeNull()
  })
})

/** A year of real-shaped days: perfect, partial, focus-only and empty. */
function yearHistory() {
  const days: unknown[] = []
  for (let back = 380; back >= 0; back--) {
    const date = new Date(2026, 9, 1)
    date.setDate(date.getDate() - back)
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    days.push({
      date: iso,
      completed: back % 3 === 0 ? 3 : back % 7 === 0 ? 1 : 0,
      total_habits: 3,
      habits: [],
      focus_minutes: back % 5 === 0 ? 25 : 0,
      checklist: back % 4 === 0 ? { done: 2, total: 2 } : null,
      calories: null,
    })
  }
  return { today: '2026-10-01', days, habits: [], metrics: {} }
}

describe('Home redesign — header without the welcome', () => {
  it('leads with the day and names the person instead of greeting them', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    expect(document.body.textContent).not.toContain('خوش آمدی')
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).toContain('امروز')
    expect(heading.textContent).toContain('1405 / 07 / 09')
    expect(document.querySelector('.home-id-name')?.textContent).toBe('Sara')
  })
})

describe('Home redesign — the streak surface', () => {
  it('shows the run, the best, this week, today and the next milestone in one card', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    const card = document.querySelector('.home-momentum')!
    // OVERVIEW: check-in streak 3 current / 12 best.
    expect(card.querySelector('.momentum-count')?.textContent).toBe('3')
    expect(card.textContent).toContain('بهترین رکورد 12 روز')
    // Twelve sits exactly on a ladder rung, so the run reports it.
    expect(card.textContent).toContain('پل 3 ثبت شد')
    // This week as seven day-bars, شنبه → جمعه.
    expect(card.querySelectorAll('.momentum-day')).toHaveLength(7)
    // BOARD has two of three items done today → today is logged.
    expect(card.textContent).toContain('امروز ثبت شد')
    // The next rung after 3 is 7, so four days remain.
    expect(card.textContent).toContain('4 روز تا پل 7')
    // No week rows yet says so instead of drawing an empty chart.
    expect(card.textContent).toContain('هنوز داده‌ای برای این هفته ثبت نشده.')
  })
})

describe('Home redesign — year contribution graph', () => {
  it('draws whole weeks from calendar history with month labels and intensity', async () => {
    mockEmptyHome()
    vi.mocked(getCalendarHistory).mockResolvedValue(yearHistory() as never)
    renderHome()

    await waitFor(() => expect(document.querySelectorAll('.year-cell').length).toBeGreaterThan(364))

    const cells = document.querySelector('.year-cells')!
    // Whole weeks only: every column holds exactly seven days.
    expect(cells.children.length % 7).toBe(0)
    expect(cells.children.length).toBeLessThanOrEqual(54 * 7)
    // The mocked days include full-completion days → the top heat level exists.
    expect(cells.querySelectorAll('.year-cell.is-perfect').length).toBeGreaterThan(0)
    // Days beyond today (the current week's tail) are drawn but never coloured.
    expect(cells.querySelectorAll('.year-cell.is-future').length).toBeGreaterThan(0)
    // Month labels appear where there is room for them.
    expect(document.querySelectorAll('.year-months span').length).toBeGreaterThanOrEqual(5)
    // The default readout summarises; the hovered day replaces it in place.
    expect(document.querySelector('.year-readout')?.textContent).toContain('روز فعال')
    const perfect = cells.querySelector('.year-cell.is-perfect') as HTMLElement
    fireEvent.mouseOver(perfect)
    expect(document.querySelector('.year-readout')?.textContent).toContain('3 / 3 عادت')
    fireEvent.mouseOut(perfect)
    expect(document.querySelector('.year-readout')?.textContent).toContain('روز فعال')
  })
})
