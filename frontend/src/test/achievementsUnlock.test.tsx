import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// Section 9.11 — the unlock moment: when an in-place refetch flips an
// achievement to unlocked, the card must enter its <=1.5s reveal class and a
// toast must announce it (the stylesheet short-circuits the animation under
// prefers-reduced-motion; the toast is the reduced-motion feedback channel).

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return { ...actual, getAchievements: vi.fn() }
})

import AchievementsPage from '../views/AchievementsPage'
import { getAchievements } from '../api'

const CATEGORIES = { all: 'همه', focus: '🧠 تمرکز' }

const LOCKED = {
  achievements: [{
    key: 'deep_focus', title: 'تمرکز عمیق', emoji: '🧠',
    description: '600 دقیقه تمرکز ثبت کن', unlock_condition: '600 دقیقه تمرکز ثبت کن',
    category: 'focus', xp: 75, unlocked: false, unlocked_at: null,
    state: 'in_progress', progress: { current: 526, target: 600, percent: 88 },
  }],
  categories: CATEGORIES,
  unlocked_count: 0,
  total_xp_available: 75,
}

const UNLOCKED = {
  achievements: [{
    key: 'deep_focus', title: 'تمرکز عمیق', emoji: '🧠',
    description: '600 دقیقه تمرکز ثبت کن', unlock_condition: '600 دقیقه تمرکز ثبت کن',
    category: 'focus', xp: 75, unlocked: true, unlocked_at: '2026-10-03T09:00:00',
    state: 'unlocked', progress: { current: 1, target: 1, percent: 100 },
  }],
  categories: CATEGORIES,
  unlocked_count: 1,
  total_xp_available: 75,
}

afterEach(() => vi.clearAllMocks())

describe('achievement unlock reveal', () => {
  it('plays the reveal class and toasts when a refetch flips an achievement', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    })
    vi.mocked(getAchievements).mockResolvedValue(LOCKED as never)
    render(<QueryClientProvider client={client}><AchievementsPage /></QueryClientProvider>)

    await screen.findByText('تمرکز عمیق')
    expect(document.querySelector('.achievement-card.just-unlocked')).toBeNull()
    // Assert the toast element, not a substring: the summary line
    // «دستاورد باز شده» contains the toast prefix «دستاورد باز شد».
    expect(document.querySelector('.inline-toast')).toBeNull()

    vi.mocked(getAchievements).mockResolvedValue(UNLOCKED as never)
    await act(async () => { await client.invalidateQueries({ queryKey: ['achievements'] }) })

    await waitFor(() => expect(document.querySelector('.achievement-card.just-unlocked')).not.toBeNull())
    expect(await screen.findByText(/دستاورد باز شد: 🧠 تمرکز عمیق/)).toBeInTheDocument()
    expect(document.querySelector('.achievement-card.unlocked')).not.toBeNull()

    // The reveal is brief: the class must clear after ~1.5s, the toast stays.
    await new Promise((resolve) => setTimeout(resolve, 1800))
    expect(document.querySelector('.achievement-card.just-unlocked')).toBeNull()
    expect(document.querySelector('.inline-toast')?.textContent).toContain('دستاورد باز شد:')
  }, 8000)

  it('shows no toast on the first load (prev-set bootstrap), only on change', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    })
    vi.mocked(getAchievements).mockResolvedValue(UNLOCKED as never)
    render(<QueryClientProvider client={client}><AchievementsPage /></QueryClientProvider>)

    await screen.findByText('تمرکز عمیق')
    expect(document.querySelector('.inline-toast')).toBeNull()
    expect(document.querySelector('.achievement-card.just-unlocked')).toBeNull()
  })
})
