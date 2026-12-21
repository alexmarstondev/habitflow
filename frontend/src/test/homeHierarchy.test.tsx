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
    // ZENTRA PLACE reads these three; mocked so Home never reaches for a
    // real socket in jsdom.
    getFriends: vi.fn(),
    getNotifications: vi.fn(),
    getMyGroups: vi.fn(),
  }
})

import {
  getActivity, getCalendarHistory, getFriends, getGoals, getMyGroups, getNotifications, getNutritionDay, getOverview,
} from '../api'
import dashboardCss from '../views/Dashboard.css?raw'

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
  vi.mocked(getFriends).mockResolvedValue({ friends: [], incoming: [], outgoing: [] })
  vi.mocked(getNotifications).mockResolvedValue({ notifications: [], unread: 0 })
  vi.mocked(getMyGroups).mockResolvedValue({ groups: [] })
}

function renderHome() {
  return render(<Dashboard onNavigate={() => undefined} onDateChange={() => undefined} loading={false} unread={0} data={BOARD} />)
}

/** Wait until the skeleton has been swapped for the real Home. */
async function whenLoaded() {
  await screen.findByText('پیشرفت امروز')
}

afterEach(() => vi.clearAllMocks())

describe('Home structure — streak-first hierarchy', () => {
  it('leads with the streak band (run + year grid + ZENTRA PLACE), then mission, decision and feed', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    const view = document.querySelector('.home-view')
    expect(view).not.toBeNull()

    // 1 — personal header sits above the grid.
    expect(view!.querySelector(':scope > .home-header')).not.toBeNull()

    const grid = view!.querySelector('.home-grid')
    expect(grid).not.toBeNull()

    // The streak section comes FIRST (correction-plan step 1): the run, the
    // compact year grid and the social place ride together as one band —
    // «هر دو باهم», the big number and the grid never trade places.
    const band = grid!.querySelector(':scope > .home-streak')
    expect(band).not.toBeNull()
    expect(band!.querySelector('.home-momentum')).not.toBeNull()
    expect(band!.querySelector('.home-year')).not.toBeNull()
    expect(band!.querySelector('.home-place')).not.toBeNull()

    // Then today's mission, the decision column and the chart/feed column.
    const hero = grid!.querySelector(':scope > .home-hero')
    const primary = grid!.querySelector('.home-primary')
    const rail = grid!.querySelector('.home-rail')
    expect(hero).not.toBeNull()
    expect(primary).not.toBeNull()
    expect(rail).not.toBeNull()

    expect(primary!.querySelector('.home-next')).not.toBeNull()
    expect(primary!.querySelector('.home-quick')).not.toBeNull()
    expect(primary!.querySelector('.home-note')).not.toBeNull()

    expect(rail!.querySelector('.home-week')).not.toBeNull()
    expect(rail!.querySelector('.home-activity')).not.toBeNull()

    // DOM order is the phone's stack: band → mission → decision → feed. The
    // desktop columns are placed explicitly in CSS, so this order costs
    // nothing there (see the single-screen block below).
    expect(band!.compareDocumentPosition(hero!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(hero!.compareDocumentPosition(primary!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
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

describe('Home redesign — one screen on desktop', () => {
  it('caps the shell at the viewport so the document itself never scrolls on Home', () => {
    // The shell stops just above the fixed radio bar; every surface then fits
    // inside the grid or scrolls within its own column.
    expect(dashboardCss).toMatch(/\.os-shell:has\(\.home-view\)/)
    expect(dashboardCss).toMatch(/height:\s*calc\(100dvh - var\(--rp-bar-h, 66px\)\)/)
    // Chrome (error + header) takes the auto rows; the grid takes the rest.
    expect(dashboardCss).toMatch(/grid-template-rows:\s*auto auto minmax\(0, 1fr\)/)
    // Short windows and every phone keep the natural document flow.
    expect(dashboardCss).toMatch(/@media \(min-width: 1181px\) and \(min-height: 620px\)/)
    expect(dashboardCss).toMatch(/@media \(max-width: 1180px\)/)
  })

  it('places the band across the top and the three columns explicitly', () => {
    expect(dashboardCss).toMatch(/\.home-streak\s*\{[^}]*grid-column: 1 \/ -1/)
    expect(dashboardCss).toMatch(/\.home-primary\s*\{[^}]*grid-column: 1;/)
    expect(dashboardCss).toMatch(/\.home-hero\s*\{[^}]*grid-column: 2;/)
    expect(dashboardCss).toMatch(/\.home-rail\s*\{[^}]*grid-column: 3;/)
  })
})

describe('ZENTRA PLACE — the social layer, surfaced on Home', () => {
  it('shows an incoming friend request, a running shared timer and an unread notice', async () => {
    mockEmptyHome()
    vi.mocked(getFriends).mockResolvedValue({
      friends: [],
      outgoing: [],
      incoming: [{ user_id: 'u9', name: 'نگار', level: 2, streak: 5 }],
    } as never)
    vi.mocked(getNotifications).mockResolvedValue({
      unread: 1,
      notifications: [{
        id: 'n1', kind: 'kudos', title: 'آفرین، امروز را بستی',
        text: 'کار عالی', at: '2026-10-01T08:00:00Z', read: false,
      }],
    } as never)
    vi.mocked(getMyGroups).mockResolvedValue({
      groups: [{
        id: 'g1', title: 'تمرکز صبحگاهی', minutes_left: 25,
        my_submitted: false, member_count: 4, today: [],
      }],
    } as never)

    const navigate = vi.fn()
    render(<Dashboard onNavigate={navigate} onDateChange={() => undefined} loading={false} unread={0} data={BOARD} />)
    await screen.findByText('پیشرفت امروز')

    const place = document.querySelector('.home-place')!
    await screen.findByText('نگار درخواست دوستی داد')
    expect(place.textContent).toContain('ZENTRA PLACE')
    expect(place.textContent).toContain('تایمر مشترک «تمرکز صبحگاهی»')
    expect(place.textContent).toContain('25 دقیقه مانده')
    expect(place.textContent).toContain('آفرین، امروز را بستی')

    // Every row is a door to the surface it came from, not decoration.
    const buttons = place.querySelectorAll('button')
    expect(buttons.length).toBe(3)
    fireEvent.click(buttons[0]!)
    expect(navigate).toHaveBeenCalledWith('friends')
    fireEvent.click(buttons[1]!)
    expect(navigate).toHaveBeenCalledWith('groups')
  })

  it('says so in words when nothing social is pending', async () => {
    mockEmptyHome()
    renderHome()
    await whenLoaded()

    const place = document.querySelector('.home-place')!
    await waitFor(() => expect(place.textContent).toContain('هنوز خبر تازه‌ای نیست'))
    expect(place.querySelectorAll('button')).toHaveLength(0)
  })
})
