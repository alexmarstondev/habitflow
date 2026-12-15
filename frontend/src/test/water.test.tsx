import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithQuery as render } from './utils'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getNutritionDay: vi.fn(),
    getNutritionFoods: vi.fn(),
    getNutritionProfile: vi.fn(),
    logWater: vi.fn(),
  }
})

import CaloriesPage from '../views/CaloriesPage'
import { getNutritionDay, getNutritionFoods, getNutritionProfile, logWater } from '../api'

const DAY = (water_ml: number) => ({
  date: '2026-10-01',
  targets: { calories: 2000, protein: 120, carbs: 250, fat: 65 },
  totals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
  remaining: { calories: 2000, protein: 120, carbs: 250, fat: 65 },
  meals: {
    breakfast: { label: 'صبحانه', calories: 0, entries: [] },
    lunch: { label: 'ناهار', calories: 0, entries: [] },
    dinner: { label: 'شام', calories: 0, entries: [] },
    snack: { label: 'میان‌وعده', calories: 0, entries: [] },
  },
  favorites: [], recent: [],
  water_ml,
})

const PROFILE = {
  profile: {
    weight_kg: 70, target_weight_kg: 68, height_cm: 170, age: 30, sex: 'female',
    activity_level: 'moderate', goal: 'maintain', target_calories: 2000,
    updated_at: '2026-10-01T00:00:00Z',
  },
}

const total = () => document.querySelector('.nutrition-water-total')?.textContent ?? ''

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getNutritionDay).mockResolvedValue(DAY(0) as never)
  vi.mocked(getNutritionFoods).mockResolvedValue({ foods: [], categories: [] })
  vi.mocked(getNutritionProfile).mockResolvedValue(PROFILE as never)
})

describe('water counter', () => {
  it('adds 250 ml in one tap and shows the new total', async () => {
    const user = userEvent.setup()
    vi.mocked(logWater).mockResolvedValue({ ok: true, water_ml: 250, date: '2026-10-01' })
    render(<CaloriesPage />)
    await screen.findByText('آب امروز')
    expect(total()).toContain('0')

    await user.click(screen.getByRole('button', { name: '250 لیوان' }))
    await waitFor(() => expect(logWater).toHaveBeenCalledWith(250, '2026-10-01'))
    await waitFor(() => expect(total()).toContain('250'))
  })

  it('shows the day total it was served and corrects down', async () => {
    const user = userEvent.setup()
    vi.mocked(getNutritionDay).mockResolvedValue(DAY(500) as never)
    vi.mocked(logWater).mockResolvedValue({ ok: true, water_ml: 250, date: '2026-10-01' })
    render(<CaloriesPage />)
    await screen.findByText('آب امروز')
    expect(total()).toContain('500')

    await user.click(screen.getByRole('button', { name: '250' }))
    await waitFor(() => expect(logWater).toHaveBeenCalledWith(-250, '2026-10-01'))
    await waitFor(() => expect(total()).toContain('250'))
  })

  it('locks the correction at zero instead of going negative', async () => {
    render(<CaloriesPage />)
    await screen.findByText('آب امروز')
    expect(screen.getByRole('button', { name: '250' })).toBeDisabled()
    expect(logWater).not.toHaveBeenCalled()
  })

  it('surfaces a failed save without losing the page', async () => {
    const user = userEvent.setup()
    vi.mocked(logWater).mockRejectedValue(new Error('offline'))
    render(<CaloriesPage />)
    await screen.findByText('آب امروز')
    await user.click(screen.getByRole('button', { name: '250 لیوان' }))
    expect(await screen.findByText('ثبت آب انجام نشد. دوباره تلاش کن.')).toBeInTheDocument()
    expect(total()).toContain('0')
  })
})
