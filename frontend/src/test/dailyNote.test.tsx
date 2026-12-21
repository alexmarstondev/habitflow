import { fireEvent, screen, waitFor } from '@testing-library/react'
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
    saveNote: vi.fn(),
    getCalendarHistory: vi.fn(),
    // ZENTRA PLACE reads these three on Home; mocked so the note tests never
    // reach for a real socket in jsdom.
    getFriends: vi.fn(),
    getNotifications: vi.fn(),
    getMyGroups: vi.fn(),
  }
})

import {
  getActivity, getFriends, getGoals, getMyGroups, getNotifications, getNutritionDay, getOverview, saveNote,
} from '../api'

/**
 * The daily note existed everywhere except the screen people use: the backend
 * stores `day.note`, the Telegram flow asks for it, the daily report prints it,
 * and `api.ts` shipped a `saveNote` wrapper with zero call sites. These tests
 * pin the web surface that closes that gap — and, more importantly, the honesty
 * rule around it: a failure must be visible, and the text must survive it.
 */

const LEVEL = {
  level: 3, title: 'Builder', xp_total: 120, xp_into_level: 20,
  xp_for_next: 80, progress: 25, next_title: 'Scholar', next_emoji: '📚',
}

function boardWith(note: string) {
  return {
    today: '2026-10-08', jalali_today: '1405-07-16',
    stats: {
      total_habits: 3, completed_habits: 2,
      total_checklist: 2, completed_checklist: 1,
      total_items: 5, completed_items: 3, progress: 60,
    },
    habits: [], checklist: [], note, report: null,
    selected_date: '2026-10-08', selected_jalali_date: '1405-07-16',
    month: {} as never,
  } as never
}

function mockApis() {
  vi.mocked(getOverview).mockResolvedValue({
    profile: {
      display_name: 'آرشام', photo_url: null, avatar_icon: null,
      today: { submitted: false },
      checkin_streak: { current: 4, best: 11 },
      level: LEVEL,
    },
    week_activity: [],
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

async function renderNote(initial: string) {
  mockApis()
  renderWithQuery(<Dashboard onNavigate={() => undefined} loading={false} unread={0} data={boardWith(initial)} />)
  await screen.findByText('پیشرفت امروز')
  return await screen.findByLabelText('یادداشت 2026-10-08')
}

describe('Daily note', () => {
  it("shows the day's own note instead of an empty box", async () => {
    const textarea = await renderNote('امروز یک ساعت مطالعه کردم.')
    expect((textarea as HTMLTextAreaElement).value).toBe('امروز یک ساعت مطالعه کردم.')
    // Nothing may claim a save that has not happened yet.
    expect(screen.queryByText('ذخیره شد')).toBeNull()
    expect(screen.getByRole('button', { name: 'ذخیره' })).toBeDisabled()
  })

  it('saves what was typed, against the day being viewed', async () => {
    vi.mocked(saveNote).mockResolvedValue({ date: '2026-10-08', note: 'متن تازه' })
    const textarea = await renderNote('')

    fireEvent.change(textarea, { target: { value: 'متن تازه' } })
    const save = screen.getByRole('button', { name: 'ذخیره' })
    expect(save).not.toBeDisabled()
    fireEvent.click(save)

    await waitFor(() => expect(saveNote).toHaveBeenCalledWith('2026-10-08', 'متن تازه'))
    await screen.findByText('ذخیره شد')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the text and says plainly when saving failed', async () => {
    vi.mocked(saveNote).mockRejectedValue(new Error('offline'))
    const textarea = await renderNote('')

    fireEvent.change(textarea, { target: { value: 'متنی که نباید گم شود' } })
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('ذخیره نشد')
    // No false success, and the words are still there to retry with.
    expect(screen.queryByText('ذخیره شد')).toBeNull()
    expect((textarea as HTMLTextAreaElement).value).toBe('متنی که نباید گم شود')
    expect(screen.getByRole('button', { name: 'ذخیره' })).not.toBeDisabled()
  })

  it('never says the note is stored while it is unsaved', async () => {
    await renderNote('متن قبلی')
    expect(screen.queryByText('ذخیره شد')).toBeNull()
    expect(screen.queryByText('در حال ذخیره…')).toBeNull()
  })
})
