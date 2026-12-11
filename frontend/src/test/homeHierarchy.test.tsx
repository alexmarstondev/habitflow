import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithQuery as render } from './utils'
import Dashboard from '../views/Dashboard'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getOverview: vi.fn(),
    getGoals: vi.fn(),
    getDashboard: vi.fn(),
    toggleHabit: vi.fn(),
    saveNote: vi.fn(),
  }
})

import { getDashboard, getGoals, getOverview, toggleHabit } from '../api'
import { HABIT_CATEGORIES_KEY } from '../components/Evolution/evolution.progress'

/**
 * Home is «ZENTRA — Your Evolution»: one focal stage (the evolving character
 * and world) with a single contextual action and the day's note — not a wall
 * of dashboard cards. These tests pin that composition, the honest data rules
 * behind it (real stage, real counts, no invented percentages) and the fact
 * that the removed surfaces stay removed.
 */

const LEVEL = {
  level: 6, title: 'Builder', emoji: '🌱', xp_total: 640, xp_into_level: 40,
  xp_for_next: 160, progress: 25, next_title: 'Scholar', next_emoji: '📚',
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

const BOARD = {
  today: '2026-10-01', jalali_today: '1405-07-09',
  stats: { total_habits: 2, completed_habits: 0, total_checklist: 1, completed_checklist: 0, total_items: 3, completed_items: 0, progress: 0 },
  habits: [
    { id: 'h1', name: 'مطالعه', completed: false, streak: { current: 3, best: 9 } },
    { id: 'h2', name: 'دویدن', completed: false, streak: { current: 0, best: 5 } },
  ],
  checklist: [{ id: 'c1', text: 'آب خوردن', done: false }],
  note: '', report: null,
  selected_date: '2026-10-01', selected_jalali_date: '1405-07-09',
  month: {} as never,
}

/** The same day after h1 was completed — what the server would answer. */
const DONE_BOARD = {
  ...BOARD,
  habits: BOARD.habits.map((habit) => (habit.id === 'h1' ? { ...habit, completed: true } : habit)),
  stats: { ...BOARD.stats, completed_habits: 1, completed_items: 1, progress: 33 },
}

function mockHome() {
  vi.mocked(getOverview).mockResolvedValue(OVERVIEW)
  vi.mocked(getGoals).mockResolvedValue({ goals: [] })
}

function renderHome() {
  return render(<Dashboard onNavigate={() => undefined} onDateChange={() => undefined} loading={false} unread={0} data={BOARD as never} />)
}

/** Wait until the skeleton has been swapped for the real Home — masthead *and*
 *  the lazy stage chunk (the stage is a separate import, so it lands after the
 *  greeting). */
async function whenLoaded() {
  await screen.findByText(/خوش آمدی/)
  await screen.findByRole('region', { name: 'جهان تکامل' })
}

beforeEach(() => {
  // Real browser-side category store: learning → mind, fitness → legs.
  window.localStorage.setItem(HABIT_CATEGORIES_KEY, JSON.stringify({ h1: 'learning', h2: 'fitness' }))
})

afterEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
})

describe('Home structure — evolution composition', () => {
  it('keeps the personal masthead, then one focal stage with the note beside it', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    const view = document.querySelector('.home-view')
    expect(view).not.toBeNull()

    // 1 — personal header sits above the grid.
    expect(view!.querySelector(':scope > .home-header')).not.toBeNull()

    const grid = view!.querySelector('.home-grid')
    expect(grid).not.toBeNull()
    const stage = grid!.querySelector(':scope > .evolution-stage')
    const note = grid!.querySelector(':scope > .home-note')
    expect(stage).not.toBeNull()
    expect(note).not.toBeNull()

    // Mobile stacks in DOM order: the stage must precede the note.
    expect(stage!.compareDocumentPosition(note!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('removed every card-wall surface of the old Home', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    for (const stale of [
      '.home-hero', '.home-next', '.home-quick', '.home-momentum', '.home-week',
      '.home-activity', '.home-primary', '.home-rail',
      '.dash-main', '.dash-header', '.dash-today', '.dash-quick', '.dash-goals',
    ]) {
      expect(document.querySelector(stale), `${stale} must stay removed`).toBeNull()
    }
    expect(document.body.textContent).not.toContain('هنوز داده کافی نیست')
    // Home no longer asks the server for goals, activity or nutrition.
    expect(vi.mocked(getGoals)).not.toHaveBeenCalled()
  })

  it('renders exactly one primary CTA — the stage\'s contextual action, never a wall of buttons', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    const view = document.querySelector('.home-view')!
    expect(view.querySelectorAll('.evolution-stage')).toHaveLength(1)
    const primary = view.querySelectorAll('.btn.primary')
    expect(primary).toHaveLength(1)
    expect(primary[0].classList.contains('ea-cta')).toBe(true)
  })

  it('greets the real person, never a brand slogan or a level title', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    expect((await screen.findAllByText(/Sara/)).length).toBeGreaterThan(0)
    for (const forbidden of ['Personal Growth OS', 'Rookie', 'Builder', 'undefined', 'null']) {
      expect(document.body.textContent).not.toContain(forbidden)
    }
    // Level renders as a number chip, not as the English rank title.
    expect(await screen.findByText(/سطح/)).toBeInTheDocument()
  })

  it('keeps the level chip and the day selector in one masthead cluster', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    const meta = document.querySelector('.home-header .home-meta')
    expect(meta).not.toBeNull()
    expect(meta!.querySelector('.home-chips')).not.toBeNull()
    expect(meta!.querySelector('.home-date-nav')).not.toBeNull()
  })
})

describe('Home focal point — the evolving stage', () => {
  it('names the stage from the real level and shows the five body regions', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    // Level 6 → the رشد band. The level curve belongs to the server; Home only names it.
    expect(await screen.findByText('مرحلهٔ رشد')).toBeInTheDocument()

    const markers = document.querySelectorAll('.evolution-marker')
    expect(markers).toHaveLength(5)
    for (const zone of ['head', 'chest', 'arms', 'legs', 'whole']) {
      expect(document.querySelector(`.evolution-marker[data-zone="${zone}"]`), zone).not.toBeNull()
    }
    for (const label of ['ذهن', 'سلامتی', 'بهره‌وری', 'تناسب اندام', 'استمرار']) {
      expect(document.body.textContent).toContain(label)
    }

    // The real check-in streak, discreetly, in the HUD.
    expect(document.querySelector('.eh-streak')?.textContent).toContain('3')
  })

  it('falls back to the interactive 2D stage when WebGL is unavailable', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    // jsdom has no WebGL: the probe must fail closed — the 2D world renders,
    // the overlay works, and no canvas (i.e. no three.js) is ever created.
    expect(document.querySelector('.evolution-fallback')).not.toBeNull()
    expect(document.querySelector('canvas')).toBeNull()
    // The shared overlay is present in fallback mode too.
    expect(document.querySelectorAll('.evolution-marker')).toHaveLength(5)
  })

  it('reveals a body region\'s real category progress on click', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    // h1 (مطالعه) is categorised 'learning' → the mind region owns it: 0 of 1 today.
    const head = screen.getByRole('button', { name: /ناحیه ذهن/ })
    expect(head.getAttribute('data-state')).toBe('active')
    expect(head.getAttribute('aria-label')).toContain('0 از 1')

    fireEvent.click(head)
    const panel = await screen.findByRole('region', { name: /جزئیات ناحیه ذهن/ })
    expect(panel.textContent).toContain('مطالعه')
    // A habit whose category maps nowhere (h2 has one, but lives in legs) never
    // shows up inside the mind region.
    expect(panel.textContent).not.toContain('دویدن')
    // Counts, not percentages.
    expect(panel.textContent).toContain('0 از 1')
    expect(panel.textContent).not.toContain('%')
  })

  it('completes a habit in place from the region panel, against the viewed day', async () => {
    mockHome()
    vi.mocked(getDashboard).mockResolvedValue(DONE_BOARD as never)
    vi.mocked(toggleHabit).mockResolvedValue({} as never)
    renderHome()
    await whenLoaded()

    fireEvent.click(screen.getByRole('button', { name: /ناحیه ذهن/ }))
    const toggle = await screen.findByRole('button', { name: 'تکمیل مطالعه' })
    fireEvent.click(toggle)

    await vi.waitFor(() => expect(toggleHabit).toHaveBeenCalledWith('h1', '2026-10-01'))
    // The refreshed board lands: the row reports done and the region goes bright.
    expect(await screen.findByRole('button', { name: 'لغو تکمیل مطالعه' })).toHaveAttribute('aria-pressed', 'true')
    const head = screen.getByRole('button', { name: /ناحیه ذهن/ })
    await vi.waitFor(() => expect(head.getAttribute('data-state')).toBe('bright'))
    expect(head.getAttribute('aria-label')).toContain('1 از 1')
  })

  it('offers exactly the one action real state calls for', async () => {
    mockHome()
    renderHome()
    await whenLoaded()

    // focus is 0 today → the first branch of nextActionFor.
    expect(document.querySelector('.ea-message')?.textContent).toBe('یک جلسه تمرکز امروز شروع کن')
    expect(document.querySelector('.ea-cta')?.textContent).toBe('شروع تمرکز')
  })
})
