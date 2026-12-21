import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Dashboard from '../views/Dashboard'
import { renderWithQuery } from './utils'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getOverview: vi.fn(),
    getGoals: vi.fn(),
    getActivity: vi.fn(),
    getNutritionDay: vi.fn(),
    getCalendarHistory: vi.fn(),
    // ZENTRA PLACE reads these three on Home; mocked so the chart tests never
    // reach for a real socket in jsdom.
    getFriends: vi.fn(),
    getNotifications: vi.fn(),
    getMyGroups: vi.fn(),
  }
})

import {
  getActivity, getFriends, getGoals, getMyGroups, getNotifications, getNutritionDay, getOverview,
} from '../api'

/**
 * WeeklyRhythm was reported as rendering blank.
 *
 * The cause was the empty state, not the chart: a panel reserved for a 170px
 * chart received a single one-line sentence when the week had no data, so the
 * rail showed a large empty box with a faint line of text in it — which reads
 * as a failed render rather than as "nothing recorded yet".
 *
 * These tests pin both states, and pin that a week of zeroes is described in
 * words rather than drawn as a flat line at zero.
 *
 * Note on the chart assertions: the chart measures its container with
 * @visx/responsive, and jsdom reports zero width, so no marks are drawn under
 * test. What is assertable here is which state the section chose.
 */

const LEVEL = {
  level: 3, title: 'Builder', xp_total: 120, xp_into_level: 20,
  xp_for_next: 80, progress: 25, next_title: 'Scholar', next_emoji: '📚',
}

const BOARD = {
  today: '2026-10-08', jalali_today: '1405-07-16',
  stats: {
    total_habits: 3, completed_habits: 2,
    total_checklist: 2, completed_checklist: 1,
    total_items: 5, completed_items: 3, progress: 60,
  },
  habits: [], checklist: [], note: '', report: null,
  selected_date: '2026-10-08', selected_jalali_date: '1405-07-16',
  month: {} as never,
} as never

/** Seven rows, oldest first, exactly as /api/overview returns them. */
function week(scores: number[]) {
  return scores.map((score, index) => ({
    date: `2026-10-0${index + 1}`,
    completed: score > 0 ? 2 : 0,
    total_habits: 3,
    checklist_done: 0,
    checklist_total: 0,
    submitted: false,
    freeze_used: false,
    perfect: false,
    xp: score * 10,
    focus_minutes: score * 15,
    external_events: 0,
    score,
    level: 'steady',
  }))
}

function mockOverview(scores: number[]) {
  vi.mocked(getOverview).mockResolvedValue({
    profile: {
      display_name: 'آرشام', photo_url: null, avatar_icon: null,
      today: { submitted: false },
      checkin_streak: { current: 4, best: 11 },
      level: LEVEL,
    },
    week_activity: week(scores),
    focus: { today_minutes: 45, week_minutes: 180, total_minutes: 900 },
    unread_notifications: 0,
    group_rank: null,
  } as never)
  vi.mocked(getGoals).mockResolvedValue({ goals: [] })
  vi.mocked(getActivity).mockResolvedValue({ events: [], days: [], summary: null } as never)
  vi.mocked(getNutritionDay).mockRejectedValue(new Error('no nutrition'))
  vi.mocked(getFriends).mockResolvedValue({ friends: [], incoming: [], outgoing: [] })
  vi.mocked(getNotifications).mockResolvedValue({ notifications: [], unread: 0 })
  vi.mocked(getMyGroups).mockResolvedValue({ groups: [] })
}

function renderHome() {
  return renderWithQuery(
    <Dashboard onNavigate={() => undefined} loading={false} unread={0} data={BOARD} />,
  )
}

async function whenHomeIsReady() {
  await screen.findByText('پیشرفت امروز')
  await waitFor(() => expect(document.querySelector('.home-week')).not.toBeNull())
  return document.querySelector('.home-week')!
}

describe('WeeklyRhythm', () => {
  it('draws the chart when the week has scored days', async () => {
    mockOverview([20, 45, 0, 80, 60, 30, 55])
    renderHome()
    const panel = await whenHomeIsReady()

    expect(panel.querySelector('.home-week-chart')).not.toBeNull()
    expect(panel.querySelector('.week-empty')).toBeNull()
    // The best day is named, so the trend is readable without the line.
    expect(panel.textContent).toContain('بیشترین امتیاز هفته')
    expect(panel.textContent).toContain('6 روز ثبت‌شده')
  })

  it('says in words that a week of zeroes has no data, instead of drawing a flat line', async () => {
    mockOverview([0, 0, 0, 0, 0, 0, 0])
    renderHome()
    const panel = await whenHomeIsReady()

    expect(panel.querySelector('.week-empty')).not.toBeNull()
    expect(panel.textContent).toContain('هنوز چیزی برای این هفته ثبت نشده')
    // A flat zero line would imply "you scored zero every day", which is a
    // different claim from "nothing was recorded".
    expect(panel.querySelector('.home-week-chart')).toBeNull()
    // And no "0 روز ثبت‌شده" counter, because a zero there is also a claim.
    expect(panel.textContent).not.toContain('روز ثبت‌شده')
  })

  it('gives the empty state enough presence to not look like a failed render', async () => {
    mockOverview([0, 0, 0, 0, 0, 0, 0])
    renderHome()
    const panel = await whenHomeIsReady()
    const empty = panel.querySelector('.week-empty')!

    // A headline plus an explanation, not a lone sentence.
    expect(empty.querySelectorAll('p, span').length).toBeGreaterThanOrEqual(2)
    expect(empty.textContent?.trim().length ?? 0).toBeGreaterThan(40)
  })

  it('never renders an empty panel, whatever the week holds', async () => {
    for (const scores of [
      [0, 0, 0, 0, 0, 0, 0],
      [10, 0, 0, 0, 0, 0, 0],
      [90, 70, 55, 80, 60, 30, 45],
    ]) {
      mockOverview(scores)
      const { unmount } = renderHome()
      const panel = await whenHomeIsReady()

      const hasChart = panel.querySelector('.home-week-chart') !== null
      const hasMessage = panel.querySelector('.week-empty') !== null
      expect(hasChart || hasMessage).toBe(true)
      expect(hasChart && hasMessage).toBe(false)
      unmount()
    }
  })
})