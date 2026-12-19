import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getNutritionFoods: vi.fn(),
    getNutritionDay: vi.fn(),
    getNutritionProfile: vi.fn(),
    addNutritionEntry: vi.fn(),
    saveNutritionProfile: vi.fn(),
    updateNutritionTargets: vi.fn(),
  }
})

import CalorieBetaPage from '../views/CalorieBeta'
import {
  addNutritionEntry, getNutritionDay, getNutritionFoods, getNutritionProfile,
  saveNutritionProfile, updateNutritionTargets, type FoodResult,
} from '../api'
import { CALORIE_BETA_PUBLIC, CALORIE_BETA_RETURN_VIEW, canUseCalorieTracker } from '../lib/calorieBeta'

const FOODS: FoodResult[] = [
  {
    id: 'ghormeh-sabzi', name: 'قورمه سبزی', category: 'خورشت‌ها', unit: 'g', portion: '۱۰۰ گرم',
    quantity: 1, grams: 100, calories: 220, protein: 7, carbs: 12, fat: 15, portions: [], favorite: false,
  },
  {
    id: 'mast', name: 'ماست', category: 'لبنیات', unit: 'g', portion: '۱۰۰ گرم',
    quantity: 1, grams: 100, calories: 97, protein: 5.2, carbs: 4.8, fat: 6.2, portions: [], favorite: false,
  },
]

function answerFoods(query: string) {
  if (query === 'ماست') return { foods: [FOODS[1]], categories: ['لبنیات'] }
  if (query === 'ناموجود') return { foods: [], categories: [] }
  return { foods: [FOODS[0]], categories: ['خورشت‌ها'] }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getNutritionFoods).mockImplementation(async (query = '') => answerFoods(query))
  vi.mocked(getNutritionDay).mockRejectedValue(new Error('the preview must not load the tracker'))
  vi.mocked(getNutritionProfile).mockRejectedValue(new Error('the preview must not load the tracker'))
})

describe('calorie Beta gate', () => {
  it('keeps the working tracker closed to regular users and open to admins', () => {
    expect(CALORIE_BETA_PUBLIC).toBe(false)
    expect(CALORIE_BETA_RETURN_VIEW).toBe('dashboard')
    expect(canUseCalorieTracker(false)).toBe(false)
    expect(canUseCalorieTracker(true)).toBe(true)
    expect(canUseCalorieTracker(false, true)).toBe(true)
  })

  it('routes /calories through the gate so no regular user gets the real tracker', () => {
    const app = (import.meta.glob('/src/App.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['/src/App.tsx']
    expect(app).toContain("import { canUseCalorieTracker } from './lib/calorieBeta'")
    expect(app).toContain("case 'calories': return canUseCalorieTracker(isAdmin)")
    expect(app).toContain('<CalorieBetaPage onNavigate={navigate} />')
    // The real page is only reachable through the gate, never from a bare route.
    expect(app).not.toContain("case 'calories': return <CaloriesPage />")
  })
})

describe('calorie Beta preview', () => {
  it('states the Beta is unavailable and never boots the real tracker', async () => {
    const onNavigate = vi.fn()
    render(<CalorieBetaPage onNavigate={onNavigate} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('کالری‌شمار هنوز در دسترس نیست')
    expect(screen.getByText('Beta')).toBeTruthy()
    expect(screen.getByText(/این بخش هنوز برای استفادهٔ روزانه باز نیست/)).toBeTruthy()
    expect(screen.getByText(/این پیش‌نمایش فقط خواندنی است/)).toBeTruthy()
    expect(screen.queryByText('چی خوردی؟')).toBeNull()
    expect(screen.queryByText('هدف‌های امروز')).toBeNull()
    expect(getNutritionDay).not.toHaveBeenCalled()
    expect(getNutritionProfile).not.toHaveBeenCalled()
    expect(addNutritionEntry).not.toHaveBeenCalled()
    expect(saveNutritionProfile).not.toHaveBeenCalled()
    expect(updateNutritionTargets).not.toHaveBeenCalled()

    // The hero shows only the two real seed facts and working actions.
    expect(screen.getAllByRole('button')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /برگشت به امروز/ }))
    expect(onNavigate).toHaveBeenCalledWith('dashboard')

    // The library CTA scrolls and moves focus without touching the URL hash.
    fireEvent.click(screen.getByRole('button', { name: /دیدن پیش‌نمایش کتابخانه/ }))
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 2, name: 'نگاهی به کتابخانهٔ غذا' }),
    )
    expect(window.location.hash).toBe('')

    const group = await screen.findByRole('group', { name: 'پیش‌نمایش غذاهای کاتالوگ' })
    expect(getNutritionFoods).toHaveBeenCalledWith('', 8)
    // Real catalog figures, read-only: Latin digits, no logging controls.
    expect(group.textContent).toContain('قورمه سبزی')
    expect(group.textContent).toContain('خورشت‌ها')
    expect(group.textContent).toContain('100 گرم')
    expect(group.textContent).toContain('220')
    expect(group.textContent).toContain('کالری')
    expect(group.querySelectorAll('button, input, select, textarea')).toHaveLength(0)
    expect(screen.queryByText('ماست')).toBeNull()
  })

  it('searches the real catalog live, swaps results and shows an honest empty state', async () => {
    render(<CalorieBetaPage onNavigate={vi.fn()} />)
    await screen.findByRole('group', { name: 'پیش‌نمایش غذاهای کاتالوگ' })
    expect(getNutritionFoods).toHaveBeenCalledWith('', 8)

    const search = screen.getByRole('searchbox', { name: 'جستجو در کتابخانهٔ غذا' })
    fireEvent.change(search, { target: { value: 'ماست' } })
    await waitFor(() => expect(getNutritionFoods).toHaveBeenLastCalledWith('ماست', 8), { timeout: 2000 })
    await waitFor(() => expect(document.querySelector('.cb-food-name')?.textContent).toBe('ماست'), { timeout: 2000 })

    const group = screen.getByRole('group', { name: 'پیش‌نمایش غذاهای کاتالوگ' })
    expect(group.textContent).toContain('97')
    expect(group.textContent).toContain('5.2')
    expect(group.textContent).toContain('6.2')
    expect(group.textContent).toContain('لبنیات')
    expect(screen.queryByText('قورمه سبزی')).toBeNull()
    expect(screen.queryByText('220')).toBeNull()

    fireEvent.change(search, { target: { value: 'ناموجود' } })
    await waitFor(() => expect(getNutritionFoods).toHaveBeenLastCalledWith('ناموجود', 8), { timeout: 2000 })
    await screen.findByText('غذایی با این نام پیدا نشد.', {}, { timeout: 2000 })
    expect(screen.queryByRole('group', { name: 'پیش‌نمایش غذاهای کاتالوگ' })).toBeNull()
    expect(screen.getByText('فقط نمایش')).toBeTruthy()
  })

  it('offers a retry when the catalog request fails and recovers on the next attempt', async () => {
    vi.mocked(getNutritionFoods).mockRejectedValueOnce(new Error('offline'))
    render(<CalorieBetaPage onNavigate={vi.fn()} />)

    await screen.findByText('کتابخانهٔ غذا در دسترس نیست.')
    expect(screen.queryByRole('group', { name: 'پیش‌نمایش غذاهای کاتالوگ' })).toBeNull()
    const retry = screen.getByRole('button', { name: /تلاش دوباره/ })
    fireEvent.click(retry)

    const group = await screen.findByRole('group', { name: 'پیش‌نمایش غذاهای کاتالوگ' })
    expect(within(group).getByText('قورمه سبزی')).toBeTruthy()
    expect(screen.queryByText('کتابخانهٔ غذا در دسترس نیست.')).toBeNull()
  })
})
