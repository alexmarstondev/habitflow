/**
 * Offline queue — changes made with no connection, kept until there is one.
 *
 * Only jobs that state their target are queued: a bare "toggle" would flip
 * twice if the original request had already reached the server before the
 * connection died. `api.toggleHabit` is the only producer of jobs, and it
 * applies that rule.
 *
 * Rules:
 * - jobs live in localStorage, so closing the tab does not lose them;
 * - a job that fails with an HTTP status is dropped (stale date, deleted
 *   habit): replaying it can never succeed, and it must not block the rest;
 * - a network failure stops the flush — we are still offline — and the rest
 *   waits for the next `online` event;
 * - one flush at a time, and the head is re-read after every replay so a job
 *   enqueued while a flush is running is never dropped.
 */
import type { ApiError } from '../api'

export type QueuedJob = {
  id: string
  type: 'habit-toggle'
  habitId: string
  date: string
  done: boolean
  at: number
}

const STORAGE_KEY = 'zentra:offline-queue'
const MAX_JOBS = 200

/** A change was kept locally instead of sent. App turns this into a toast. */
export const OFFLINE_QUEUED_EVENT = 'zentra:offline-queued'
/** The queue drained; App and the open views re-read server state. */
export const QUEUE_SYNCED_EVENT = 'zentra:queue-synced'

export function readQueue(): QueuedJob[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (job): job is QueuedJob =>
        Boolean(job) && typeof job === 'object' && (job as QueuedJob).type === 'habit-toggle',
    )
  } catch {
    return []
  }
}

function writeQueue(jobs: QueuedJob[]) {
  try {
    if (jobs.length > 0) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs))
    else window.localStorage.removeItem(STORAGE_KEY)
  } catch (reason) {
    // Private mode or a full quota: nothing else can be done here, and the
    // caller has already been told the change is only local.
    console.warn('Offline queue could not be persisted', reason)
  }
}

export function enqueueJob(job: Omit<QueuedJob, 'id' | 'at'>): QueuedJob {
  const entry: QueuedJob = {
    ...job,
    id: `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
  }
  writeQueue([...readQueue(), entry].slice(-MAX_JOBS))
  window.dispatchEvent(new CustomEvent(OFFLINE_QUEUED_EVENT))
  return entry
}

function isNetworkError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as ApiError).code === 'network')
}

async function replay(job: QueuedJob): Promise<void> {
  if (job.type !== 'habit-toggle') return
  // Dynamic import keeps the runtime cycle (api → queue → api) out of the
  // module graph; postHabitToggle itself never re-enqueues.
  const { postHabitToggle } = await import('../api')
  await postHabitToggle(job.habitId, job.date, job.done)
}

let flushing = false

/** Replay everything waiting, in order. Returns how many changes landed. */
export async function flushQueue(): Promise<number> {
  if (flushing) return 0
  flushing = true
  let synced = 0
  try {
    for (;;) {
      const [job] = readQueue()
      if (!job) break
      try {
        await replay(job)
        synced += 1
      } catch (error) {
        if (isNetworkError(error)) break // still offline: keep this job and the rest
        console.warn('Dropping an offline job that can no longer be applied', job, error)
      }
      writeQueue(readQueue().slice(1))
    }
  } finally {
    flushing = false
  }
  if (synced > 0) {
    window.dispatchEvent(new CustomEvent(QUEUE_SYNCED_EVENT, { detail: { count: synced } }))
  }
  return synced
}

/** Drain on start and whenever the browser says the network is back. */
export function initOfflineQueue(): () => void {
  // `online` covers the real offline case; `focus` covers the other one — the
  // network never dropped, the server was just unreachable — where no online
  // event will ever fire (the app shell does the same for focus drafts).
  const drain = () => { void flushQueue() }
  window.addEventListener('online', drain)
  window.addEventListener('focus', drain)
  // Anything left from the last session gets its chance immediately; with no
  // network the first replay fails and the flush stops by itself.
  drain()
  return () => {
    window.removeEventListener('online', drain)
    window.removeEventListener('focus', drain)
  }
}
