/**
 * The offline queue: what a toggle becomes when there is no connection.
 *
 * Two properties carry the whole feature:
 * 1. only a toggle that states its target is ever queued — replaying a bare
 *    "flip" could apply twice if the first request had already landed;
 * 2. the queue drains in order when the network returns, keeps everything
 *    while it is still down, and drops only what the server refuses.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  enqueueJob, flushQueue, initOfflineQueue, readQueue,
  OFFLINE_QUEUED_EVENT, QUEUE_SYNCED_EVENT, type QueuedJob,
} from '../lib/offlineQueue'
import { isQueuedOffline, toggleHabit } from '../api'
import { takeLastToggle } from '../lib/undo'

const TODAY = '2026-12-13'

function ok(body: unknown): Response {
  return { ok: true, status: 200, text: async () => JSON.stringify(body) } as unknown as Response
}

function refused(status: number, detail = 'رکوردهای روزهای گذشته فقط خواندنی هستند.'): Response {
  return { ok: false, status, text: async () => JSON.stringify({ detail }) } as unknown as Response
}

function offline(): TypeError {
  return new TypeError('Failed to fetch')
}

function job(overrides: Partial<QueuedJob> = {}): Omit<QueuedJob, 'id' | 'at'> {
  return { type: 'habit-toggle', habitId: 'h1', date: TODAY, done: true, ...overrides }
}

beforeEach(() => {
  window.localStorage.clear()
  takeLastToggle() // the undo record must start empty
  vi.stubGlobal('fetch', vi.fn())
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('queueing a change that never left', () => {
  it('keeps a toggle that states its target when the network is gone', async () => {
    vi.mocked(fetch).mockRejectedValue(offline())

    const error = await toggleHabit('h1', TODAY, true).catch((reason: unknown) => reason)

    expect(isQueuedOffline(error)).toBe(true)
    expect(readQueue()).toHaveLength(1)
    expect(readQueue()[0]).toMatchObject({ type: 'habit-toggle', habitId: 'h1', date: TODAY, done: true })
    // Nothing was recorded for undo: there is no server change to reverse yet.
    expect(takeLastToggle()).toBeNull()
    expect(JSON.parse(window.localStorage.getItem('zentra:offline-queue') ?? '[]')).toHaveLength(1)
  })

  it('never queues a bare toggle, because a replay could flip it twice', async () => {
    vi.mocked(fetch).mockRejectedValue(offline())

    const error = await toggleHabit('h1', TODAY).catch((reason: unknown) => reason)

    expect(isQueuedOffline(error)).toBe(false)
    expect((error as { code?: string }).code).toBe('network')
    expect(readQueue()).toEqual([])
  })

  it('never queues a request the server answered with an error', async () => {
    vi.mocked(fetch).mockResolvedValue(refused(409))

    await expect(toggleHabit('h1', TODAY, true)).rejects.toThrow()
    expect(readQueue()).toEqual([])
  })

  it('tells the app a change was kept, exactly once per job', () => {
    const queued = vi.fn()
    window.addEventListener(OFFLINE_QUEUED_EVENT, queued)
    enqueueJob(job())
    enqueueJob(job({ habitId: 'h2', done: false }))
    window.removeEventListener(OFFLINE_QUEUED_EVENT, queued)

    expect(queued).toHaveBeenCalledTimes(2)
    expect(readQueue()).toHaveLength(2)
  })
})

describe('draining the queue', () => {
  it('replays every job in order and announces the sync', async () => {
    enqueueJob(job({ habitId: 'first', done: true }))
    enqueueJob(job({ habitId: 'second', done: false }))
    vi.mocked(fetch).mockResolvedValue(ok({ completed: true }))
    const synced = vi.fn()
    window.addEventListener(QUEUE_SYNCED_EVENT, synced)

    const count = await flushQueue()

    window.removeEventListener(QUEUE_SYNCED_EVENT, synced)
    expect(count).toBe(2)
    expect(readQueue()).toEqual([])
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain('/api/habits/first/toggle')
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain('done=true')
    expect(vi.mocked(fetch).mock.calls[1][0]).toContain('/api/habits/second/toggle')
    expect(vi.mocked(fetch).mock.calls[1][0]).toContain('done=false')
    expect(synced).toHaveBeenCalledTimes(1)
  })

  it('stops at the first network failure and keeps everything for later', async () => {
    enqueueJob(job({ habitId: 'first' }))
    enqueueJob(job({ habitId: 'second' }))
    vi.mocked(fetch).mockRejectedValue(offline())
    const synced = vi.fn()
    window.addEventListener(QUEUE_SYNCED_EVENT, synced)

    const count = await flushQueue()

    window.removeEventListener(QUEUE_SYNCED_EVENT, synced)
    expect(count).toBe(0)
    expect(readQueue()).toHaveLength(2) // both survive: we are still offline
    expect(synced).not.toHaveBeenCalled()
  })

  it('drops a job the server refuses instead of blocking the ones behind it', async () => {
    enqueueJob(job({ habitId: 'stale', date: '2020-01-01' }))
    enqueueJob(job({ habitId: 'fresh' }))
    vi.mocked(fetch)
      .mockResolvedValueOnce(refused(409))
      .mockResolvedValue(ok({ completed: true }))
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    const count = await flushQueue()

    expect(count).toBe(1)
    expect(readQueue()).toEqual([])
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2) // the refusal did not stop the fresh one
  })

  it('is safe to call twice at once', async () => {
    enqueueJob(job())
    vi.mocked(fetch).mockResolvedValue(ok({ completed: true }))

    const [a, b] = await Promise.all([flushQueue(), flushQueue()])

    expect(a + b).toBe(1) // one of them did the work, the other stood down
    expect(readQueue()).toEqual([])
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
  })
})

describe('wiring', () => {
  it('drains on start and again when the browser reports the network back', async () => {    enqueueJob(job())
    vi.mocked(fetch).mockResolvedValue(ok({ completed: true }))

    const stop = initOfflineQueue()
    await vi.waitFor(() => expect(readQueue()).toHaveLength(0))

    enqueueJob(job({ habitId: 'later' }))
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(readQueue()).toHaveLength(0))

    enqueueJob(job({ habitId: 'on-focus' }))
    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(readQueue()).toHaveLength(0))
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3)

    stop()
    enqueueJob(job({ habitId: 'after-stop' }))
    window.dispatchEvent(new Event('online'))
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(readQueue()).toHaveLength(1) // the listeners are gone
  })
})

/**
 * Every view that toggles must know about the queued outcome — otherwise it
 * reverts its optimistic state and reports a failure that did not happen.
 * Checked against the sources (like the design-system tests) because the
 * mistake is exactly the kind that compiles.
 */
describe('call sites', () => {
  const SOURCES = import.meta.glob('/src/**/*.{ts,tsx}', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>

  it('guards every toggleHabit call with isQueuedOffline', () => {
    const callers = Object.entries(SOURCES)
      .filter(([path, source]) => !path.includes('/test/') && source.includes('toggleHabit('))
      .map(([path]) => path)
    expect(callers.length).toBeGreaterThan(3) // api + App + Habits + Dashboard + Calendar
    for (const path of callers) {
      expect(SOURCES[path], `${path} toggles without the offline-queue guard`)
        .toContain('isQueuedOffline')
    }
  })
})
