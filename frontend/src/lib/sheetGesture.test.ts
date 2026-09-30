import { describe, expect, it } from 'vitest'
import { DISMISS_RATIO, DISMISS_SLOP, dragOffset, shouldDismiss } from './sheetGesture'

describe('shouldDismiss', () => {
  it('ignores a drag under the slop threshold (that is a scroll, not a dismiss)', () => {
    expect(shouldDismiss(4, 400)).toBe(false)
    expect(shouldDismiss(DISMISS_SLOP, 400)).toBe(false)
  })

  it('dismisses past the ratio of sheet height', () => {
    const height = 400
    expect(shouldDismiss(height * DISMISS_RATIO - 1, height)).toBe(false)
    expect(shouldDismiss(height * DISMISS_RATIO, height)).toBe(true)
    expect(shouldDismiss(height, height)).toBe(true)
  })

  it('dismisses on a fast flick even when barely dragged', () => {
    expect(shouldDismiss(20, 400, 0.6)).toBe(true)
  })

  it('does not dismiss on an upward drag', () => {
    expect(shouldDismiss(-200, 400, -0.9)).toBe(false)
  })

  it('does not divide by zero when height is unknown', () => {
    expect(shouldDismiss(100, 0)).toBe(false)
  })
})

describe('dragOffset', () => {
  it('resists at the start so the sheet does not feel stuck', () => {
    expect(dragOffset(0)).toBe(0)
    expect(dragOffset(4)).toBeLessThan(4)
  })

  it('is monotonically increasing for downward drags', () => {
    let prev = -1
    for (const dy of [0, 4, 12, 20, 60, 200, 600]) {
      const v = dragOffset(dy)
      expect(v).toBeGreaterThan(prev)
      prev = v
    }
  })

  it('damps upward drags harder than downward ones', () => {
    expect(Math.abs(dragOffset(-100))).toBeLessThan(100)
  })

  it('never exceeds the finger travel for a downward drag', () => {
    for (const dy of [10, 50, 300]) {
      expect(dragOffset(dy)).toBeLessThanOrEqual(dy)
    }
  })
})
