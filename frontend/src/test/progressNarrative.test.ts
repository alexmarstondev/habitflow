import { describe, expect, it } from 'vitest'

/**
 * Progress opened with five stat tiles and expected the user to compare them.
 * The narrative line states the ۳۰-day direction in words — but only when there
 * is enough data to say something true. These guards read the source because the
 * function is module-private, and they exist so a future edit cannot make the
 * page claim a trend that the data does not support.
 */
const RAW = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const SRC = RAW['/src/views/Progress.tsx'] ?? ''

function body() {
  const start = SRC.indexOf('function trendNarrative')
  expect(start, 'trendNarrative must exist').toBeGreaterThan(-1)
  const end = SRC.indexOf('\nfunction ', start + 10)
  return SRC.slice(start, end < 0 ? undefined : end)
}

describe('Progress trend narrative', () => {
  it('declines to speak without enough days to compare', () => {
    const fn = body()
    // Fewer than two windows means any direction claim would be invented.
    expect(fn).toMatch(/days\.length\s*<\s*8/)
    // A window with no scores at all is "no data", not "steady".
    expect(fn).toContain('scored.length === 0')
  })

  it('never claims an improvement it cannot see', () => {
    const fn = body()
    expect(fn).toContain('diff > 0')
    expect(fn).toContain('diff < 0')
    expect(fn).toContain('previous.length === 0')
    // The two-window guard must come before the up/down claims, or a
    // single-window page would compare a period against nothing.
    expect(fn.indexOf('previous.length === 0')).toBeLessThan(fn.indexOf('diff > 0'))
  })

  it('renders above the stat row, not buried under it', () => {
    expect(SRC).toMatch(/progress-narrative/)
    expect(SRC.indexOf('progress-narrative')).toBeLessThan(SRC.indexOf('progress-stat-row'))
  })

  it('is rendered from state, not hardcoded', () => {
    expect(SRC).toMatch(/const narrative = useMemo/)
    expect(SRC).toMatch(/\{narrative && /)
  })
})