import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import HabitWizard, { type HabitWizardValue } from '../components/HabitWizard/HabitWizard'

/**
 * Stage 2 audit finding: the old wizard's step 4 ("تنظیمات پیشرفته") collected
 * streak-protection, XP reward, accountability and privacy flags — none of
 * which exist in the server's habit model — and silently discarded them on
 * submit. Difficulty was discarded the same way. The wizard must only collect
 * what the API persists (name/schedule/icon/color/description/goal/reminder),
 * offer every schedule the server normalizes (including times_per_month), and
 * refuse a weekday rhythm with no days chosen.
 *
 * The wizard is now one screen (no step tour): the same guarantees are pinned
 * against the single form — validity lives on the submit button instead of a
 * "next" button.
 */

const CATEGORIES = [
  { value: 'custom', label: 'سایر', color: '#94a3b8', icon: () => null, hint: '' },
  { value: 'health', label: 'سلامت', color: '#22c55e', icon: () => null, hint: '' },
]

function setup(overrides: Partial<Parameters<typeof HabitWizard>[0]> = {}) {
  const onSubmit = vi.fn<(value: HabitWizardValue) => void>()
  const onClose = vi.fn()
  render(<HabitWizard categories={CATEGORIES} onSubmit={onSubmit} onClose={onClose} {...overrides} />)
  return { onSubmit, onClose }
}

function typeName(name: string) {
  fireEvent.change(screen.getByPlaceholderText('مثلاً 20 دقیقه مطالعه…'), { target: { value: name } })
}

describe('HabitWizard', () => {
  it('submits exactly the fields the server persists — and offers no fake settings', () => {
    const { onSubmit } = setup()
    typeName('مطالعه')
    fireEvent.change(screen.getByPlaceholderText('مثلاً 20 صفحه یا 30 دقیقه…'), { target: { value: 'یک جلسه' } })
    fireEvent.click(screen.getByRole('button', { name: /ساخت عادت/ }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    const value = onSubmit.mock.calls[0][0]
    expect(Object.keys(value).sort()).toEqual(
      ['category', 'color', 'customCategory', 'description', 'icon', 'name', 'goal', 'reminder', 'schedule'].sort(),
    )
    expect(value.name).toBe('مطالعه')
    expect(value.goal).toBe('یک جلسه')
    expect(value.schedule).toEqual({ type: 'daily' })
  })

  it('never shows settings the model cannot store — or a step tour', () => {
    setup()
    expect(screen.queryByText('تنظیمات پیشرفته')).toBeNull()
    expect(screen.queryByText('امتیاز رشد')).toBeNull()
    expect(screen.queryByText('محافظت از زنجیره')).toBeNull()
    expect(screen.queryByText('سطح سختی')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'مراحل ساخت عادت' })).toBeNull()
    expect(screen.queryByRole('button', { name: /بعدی/ })).toBeNull()
  })

  it('offers the monthly rhythm the server actually normalizes', () => {
    const { onSubmit } = setup()
    typeName('ورزش')
    fireEvent.click(screen.getByRole('button', { name: /چند بار در ماه/ }))
    // The summary shows in both the insights rail and the live preview card.
    expect(screen.getAllByText('8 بار در ماه').length).toBeGreaterThanOrEqual(2)
    fireEvent.click(screen.getByRole('button', { name: /ساخت عادت/ }))
    expect(onSubmit.mock.calls[0][0].schedule).toEqual({ type: 'times_per_month', target_count: 8 })
  })

  it('refuses to submit a weekday rhythm with no day chosen', () => {
    setup()
    typeName('شنا')
    fireEvent.click(screen.getByRole('button', { name: /روزهای مشخص/ }))
    expect(screen.getByRole('button', { name: /ساخت عادت/ })).toBeDisabled()
    const weekdays = screen.getByRole('group', { name: 'روزهای هفته' })
    fireEvent.click(within(weekdays).getByRole('button', { name: 'ش شنبه' }))
    expect(screen.getByRole('button', { name: /ساخت عادت/ })).toBeEnabled()
  })

  it('closes on Escape like every other overlay in the app', () => {
    const { onClose } = setup()
    fireEvent.keyDown(document.querySelector('.habit-wizard-backdrop')!, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
