import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithQuery as render } from './utils'

// Section 0.9 — one regression test per surface that renders a ratio. Each one
// feeds the surface a day where the numerator is already nonzero but the
// denominator is still zero (the denominator is stale, or has not loaded yet),
// and asserts the surface does not report 0٪ for work that already happened.
//
// These assertions must compare the leading digits: "۱۰۰٪" contains the
// substring "۰٪", so a plain toContain would pass on the very value it is
// meant to rule out.

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getChallenges: vi.fn(),
    getAchievements: vi.fn(),
    getNutritionDay: vi.fn(),
    getNutritionFoods: vi.fn(),
    getNutritionProfile: vi.fn(),
    getActivity: vi.fn(),
    getAnalytics: vi.fn(),
    getFocusHistory: vi.fn(),
    getXPHistory: vi.fn(),
    getOverview: vi.fn(),
    getGoals: vi.fn(),
    getCalendarHistory: vi.fn(),
    // ZENTRA PLACE reads these three on Home; mocked so the ratio tests never
    // reach for a real socket in jsdom.
    getFriends: vi.fn(),
    getNotifications: vi.fn(),
    getMyGroups: vi.fn(),
  }
})

import ChallengesPage from '../views/ChallengesPage'
import CaloriesPage from '../views/CaloriesPage'
import Progress from '../views/Progress'
import Dashboard from '../views/Dashboard'
import AchievementsPage from '../views/AchievementsPage'
import {
  getActivity, getAchievements, getAnalytics, getChallenges, getFocusHistory, getFriends, getGoals,
  getMyGroups, getNotifications, getNutritionDay, getNutritionFoods, getNutritionProfile, getOverview,
  getXPHistory,
} from '../api'

const LEVEL = {
  level: 1, title: 'Rookie', emoji: '🌱', xp_total: 50, xp_into_level: 50,
  xp_for_next: 50, progress: 50, next_title: 'Rookie', next_emoji: '🌱',
}

const OVERVIEW = {
  profile: {
    display_name: 'Sara Karimi', photo_url: null, avatar_icon: null,
    today: { submitted: false }, checkin_streak: { current: 3 }, level: LEVEL,
  },
  week_activity: [],
  focus: { today_minutes: 0 },
  unread_notifications: 0,
  group_rank: null,
} as never

const EMPTY_ACTIVITY = { events: [], days: [], summary: null } as never

function mockDashboard() {
  vi.mocked(getOverview).mockResolvedValue(OVERVIEW)
  vi.mocked(getGoals).mockResolvedValue({ goals: [] })
  vi.mocked(getActivity).mockResolvedValue(EMPTY_ACTIVITY)
  vi.mocked(getNutritionDay).mockRejectedValue(new Error('no nutrition'))
  vi.mocked(getFriends).mockResolvedValue({ friends: [], incoming: [], outgoing: [] })
  vi.mocked(getNotifications).mockResolvedValue({ notifications: [], unread: 0 })
  vi.mocked(getMyGroups).mockResolvedValue({ groups: [] })
}

// `completed_items: 3` with `total_items: 0` and the server's own stale
// `progress: 0` — exactly the state the Home ring rendered as 0٪.
const STALE_BOARD = {
  today: '2026-10-01', jalali_today: '1405-07-09',
  stats: { total_habits: 0, completed_habits: 0, total_checklist: 0, completed_checklist: 0, total_items: 0, completed_items: 3, progress: 0 },
  habits: [], checklist: [], note: '', report: null,
  selected_date: '2026-10-01', selected_jalali_date: '1405-07-09',
  month: {} as never,
} as never

afterEach(() => vi.clearAllMocks())

describe('Home today-ring (Dashboard)', () => {
  it('does not render 0% when items are already completed but total_items is still 0', async () => {
    mockDashboard()
    render(<Dashboard onNavigate={() => undefined} loading={false} unread={0} data={STALE_BOARD} />)

    const ring = await screen.findByRole('img', { name: /تکمیل/ })
    // `100%` — not `0%`, and never `NaN%`.
    expect(ring.getAttribute('aria-label')).toMatch(/^100%/)
    expect(ring.getAttribute('aria-label')).not.toContain('NaN')
    // The stale denominator must not reach the screen at all: `3 / 0` reads as
    // recorded work that can never be completed, so the ratio is hidden instead.
    expect(screen.queryByText(/3 \/ 0/)).not.toBeInTheDocument()
  })
})

describe('Home level badge', () => {
  it('renders the level chip without ever showing a NaN or an empty denominator', async () => {
    mockDashboard()
    render(<Dashboard onNavigate={() => undefined} loading={false} unread={0} data={STALE_BOARD} />)

    expect(await screen.findByText(/سطح/)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('NaN')
    expect(document.body.textContent).not.toContain('/ 0 ')
  })
})

describe('Progress tabs', () => {
  it('shows the habit completion rate as complete when the day total has not loaded', async () => {
    vi.mocked(getActivity).mockResolvedValue({
      days: [{ date: '2026-10-01', completed: 3, total_habits: 0, checklist_done: 0, checklist_total: 0, submitted: false, freeze_used: false, perfect: false, xp: 0, focus_minutes: 0, external_events: 0, score: 40, level: 1 }],
      events: [], summary: null,
    } as never)
    vi.mocked(getAnalytics).mockResolvedValue({ summary: { active_streak: 1 } } as never)
    vi.mocked(getFocusHistory).mockResolvedValue({
      sessions: [],
      summary: { today_minutes: 0, week_minutes: 0, total_minutes: 0, sessions_count: 0 },
    })
    vi.mocked(getNutritionDay).mockRejectedValue(new Error('no nutrition'))
    vi.mocked(getXPHistory).mockResolvedValue({ events: [], total: 0 })
    vi.mocked(getAchievements).mockResolvedValue({ achievements: [], categories: {}, unlocked_count: 0, total_xp_available: 0 })

    render(<Progress />)
    const block = (await screen.findByText('تکمیل عادت‌ها')).closest('.statblock')
    const value = block?.querySelector('.statblock-value')
    expect(value?.textContent).toBe('100%')
    expect(value?.textContent).not.toBe('0%')
    expect(value?.textContent).not.toContain('NaN')
  })
})

describe('Calorie ring', () => {
  it('does not report 0% for a day that logged food before a target existed', async () => {
    vi.mocked(getNutritionDay).mockResolvedValue({
      date: '2026-10-01',
      targets: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      totals: { calories: 500, protein: 0, carbs: 0, fat: 0 },
      remaining: { calories: -500, protein: 0, carbs: 0, fat: 0 },
      meals: {
        breakfast: { label: 'صبحانه', calories: 0, entries: [] },
        lunch: { label: 'ناهار', calories: 0, entries: [] },
        dinner: { label: 'شام', calories: 0, entries: [] },
        snack: { label: 'میان‌وعده', calories: 0, entries: [] },
      },
      favorites: [], recent: [],
    } as never)
    vi.mocked(getNutritionFoods).mockResolvedValue({ foods: [], categories: [] })
    vi.mocked(getNutritionProfile).mockResolvedValue({
      profile: {
        weight_kg: 70, target_weight_kg: 68, height_cm: 170, age: 30, sex: 'female',
        activity_level: 'moderate', goal: 'maintain', target_calories: 0,
        updated_at: '2026-10-01T00:00:00Z',
      },
    })

    render(<CaloriesPage />)
    // The conic `--progress` ring was replaced by the vendored Bklit RingChart.
    // Same scenario, same intent: 500 kcal consumed with a 0-calorie target
    // must render a *full* ring, not an empty one. The progress arc's `d` is
    // "" while empty, so a drawn ring contributes a second path beside the
    // always-present background arc.
    const ring = await waitFor(() => {
      const node = document.querySelector('.nutrition-ring')
      expect(node).not.toBeNull()
      const drawn = Array.from(node!.querySelectorAll('path')).filter(
        (path) => (path.getAttribute('d') ?? '').length > 0,
      )
      expect(drawn.length).toBeGreaterThanOrEqual(2)
      return node as HTMLElement
    }, { timeout: 3000 })
    // Centre clamps the negative remainder instead of rendering it.
    expect(ring.querySelector('.nutrition-ring-center b')?.textContent).toBe('0')
    // Headline reports food already eaten — the zero-denominator case.
    expect(document.body.textContent).toContain('کالری عبور کرده‌ای')
    expect(document.body.textContent).not.toContain('NaN')
  })
})

describe('Challenge progress bar', () => {
  it('renders a full bar for recorded progress with a zero goal, and no "3 / 0" label', async () => {
    vi.mocked(getChallenges).mockResolvedValue({
      official: [{ id: 'weekly:focus', title: 'تمرکز هفتگی', description: '', status: 'active', progress: 3, target: 0 }],
      groups: [],
    })

    render(<ChallengesPage />)
    const fill = await waitFor(() => {
      const node = document.querySelector('.progressbar-fill')
      expect(node).not.toBeNull()
      return node as HTMLElement
    })
    expect(fill.style.width).toBe('100%')
    expect(screen.queryByText('3 / 0')).toBeNull()
  })
})

describe('Achievement progress', () => {
  it('does not render 0% when achievements are unlocked but the list length is still 0', async () => {
    vi.mocked(getAchievements).mockResolvedValue({
      achievements: [], categories: {}, unlocked_count: 3, total_xp_available: 30,
    })

    render(<AchievementsPage />)
    // Wait for the rendered result rather than for the request to start: with
    // the query layer the payload lands a tick after the call, and asserting on
    // the ring itself is what this test actually cares about.
    await waitFor(() => expect(document.querySelector('.ach-summary-ring')).not.toBeNull())
    const ring = document.querySelector('.ach-summary-ring')
    expect(ring).not.toBeNull()
    // `۱۰۰٪` for 3 already-unlocked achievements over a list that has not
    // loaded — the old percentOf collapsed that to `۰٪`.
    expect(ring?.getAttribute('aria-label')).toMatch(/^100%/)
    expect(document.body.textContent).not.toContain('NaN')
  })
})
