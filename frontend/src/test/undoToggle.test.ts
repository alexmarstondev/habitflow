/**
 * Ctrl/Cmd+Shift+Z undo, part 1: the record itself.
 *
 * api.toggleHabit is the choke point every view's toggle passes through, so
 * it — not each view — is what feeds lib/undo.ts. A failed toggle must record
 * nothing: there is no undo for a change that never happened.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordToggle, takeLastToggle } from '../lib/undo'
import { toggleHabit } from '../api'

function response(body: unknown, ok = true, status = 200): Response {
  return { ok, status, text: async () => JSON.stringify(body) } as unknown as Response
}

describe('undo record', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    takeLastToggle() // start from an empty record
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('hands out the last toggle exactly once', () => {
    expect(takeLastToggle()).toBeNull()
    recordToggle('h1', '2026-12-13')
    expect(takeLastToggle()).toEqual({ id: 'h1', date: '2026-12-13' })
    expect(takeLastToggle()).toBeNull()
  })

  it('records a successful toggle, with the same URL shape the undo replays', async () => {
    vi.mocked(fetch).mockResolvedValue(response({ completed: true }))
    await toggleHabit('h 1', '2026-12-13')
    expect(takeLastToggle()).toEqual({ id: 'h 1', date: '2026-12-13' })
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain('/api/habits/h%201/toggle?date=2026-12-13')
  })

  it('records nothing when the toggle fails', async () => {
    vi.mocked(fetch).mockResolvedValue(response({ detail: 'boom' }, false, 500))
    await expect(toggleHabit('h1', '2026-12-13')).rejects.toThrow()
    expect(takeLastToggle()).toBeNull()
  })
})
