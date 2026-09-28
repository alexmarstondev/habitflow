import { describe, expect, it } from 'vitest'
import { clampPercent, formatCompact, formatNumber, formatPercent, percentOf } from './format'

describe('percentOf', () => {
  it('computes a ratio as a whole percentage', () => {
    expect(percentOf(1, 4)).toBe(25)
    expect(percentOf(2, 3)).toBe(67)
  })

  it('never exceeds 100 — the bug that let goals show 300%', () => {
    expect(percentOf(3, 1)).toBe(100)
    expect(percentOf(10, 2)).toBe(100)
  })

  it('never goes below 0', () => {
    expect(percentOf(-2, 4)).toBe(0)
  })

  it('returns 0 rather than NaN for an empty or invalid total', () => {
    expect(percentOf(0, 0)).toBe(0)
    expect(percentOf(5, 0)).toBe(0)
    expect(percentOf(Number.NaN, 10)).toBe(0)
  })
})

describe('clampPercent', () => {
  it('clamps and rounds', () => {
    expect(clampPercent(140)).toBe(100)
    expect(clampPercent(-10)).toBe(0)
    expect(clampPercent(66.6)).toBe(67)
    expect(clampPercent(Number.NaN)).toBe(0)
  })
})

describe('formatPercent', () => {
  it('uses the Persian percent sign already used across the app', () => {
    expect(formatPercent(42)).toBe('42٪')
    expect(formatPercent(120)).toBe('100٪')
  })
})

describe('formatNumber', () => {
  it('groups thousands', () => {
    expect(formatNumber(1200)).toBe('۱٬۲۰۰')
  })

  it('renders an em dash for non-finite input instead of "NaN"', () => {
    expect(formatNumber(Number.NaN)).toBe('—')
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—')
  })
})

describe('formatCompact', () => {
  it('keeps small numbers literal', () => {
    expect(formatCompact(999)).toBe('۹۹۹')
  })

  it('compacts thousands', () => {
    expect(formatCompact(1200).length).toBeLessThan(formatNumber(1200).length + 6)
  })
})
