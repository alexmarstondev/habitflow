import { USER_ID } from './config/user'
import { getTelegramInitData } from './lib/telegram'

const configuredApiUrl = (import.meta.env.VITE_API_URL || '').trim()
const isLocalApiUrl = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configuredApiUrl)
const API_URL = (
  import.meta.env.PROD
    ? (configuredApiUrl && !isLocalApiUrl ? configuredApiUrl : '')
    : (configuredApiUrl || 'http://127.0.0.1:8000')
).replace(/\/$/, '')

function apiPath(path: string): string {
  return API_URL.endsWith('/api') && path.startsWith('/api/') ? path.slice(4) : path
}

function withDevelopmentUser(path: string): string {
  return import.meta.env.DEV ? `${path}${path.includes('?') ? '&' : '?'}user_id=${USER_ID}` : path
}

function getRequestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  const initData = getTelegramInitData()
  if (initData) {
    headers.Authorization = `tma ${initData}`
  }

  return headers
}

export type Habit = {
  id: string
  name: string
  active?: boolean
  completed?: boolean
  completed_at?: string | null
  streak?: { current: number; best: number }
}

export type Day = {
  date: string
  day: number
  weekday: number
}

export type MonthHabit = Habit & {
  days: Record<string, boolean>
  progress: number
}

export type MonthResponse = {
  year: number
  month: number
  days: Day[]
  habits: MonthHabit[]
}

export type DailyStats = {
  total_habits: number
  completed_habits: number
  total_checklist: number
  completed_checklist: number
  total_items: number
  completed_items: number
  progress: number
}

export type DashboardResponse = {
  today: string
  jalali_today: string
  stats: DailyStats
  habits: Habit[]
  selected_date: string
  selected_jalali_date: string
  checklist: ChecklistItem[]
  note: string
  report: unknown
  month: MonthResponse
}

export type ChecklistItem = {
  id: string
  text: string
  done: boolean
}

export type MonthlyStats = {
  year: number
  month: number
  completed: number
  total: number
  progress: number
  habits: MonthHabit[]
}

export type NotesResponse = {
  year?: number
  month?: number
  date?: string
  note?: string
  notes?: Record<string, string>
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_URL}${apiPath(path)}`
  const response = await fetch(url, {
    ...options,
    headers: {
      ...getRequestHeaders(),
      ...(options?.headers && typeof options.headers === 'object' ? options.headers as Record<string, string> : {}),
    },
  })

  const bodyText = await response.text()
  let errorBody: unknown
  try {
    errorBody = bodyText ? JSON.parse(bodyText) : null
  } catch {
    errorBody = bodyText || null
  }

  if (!response.ok) {
    const errorDetail = typeof errorBody === 'object' && errorBody && 'detail' in errorBody
      ? String((errorBody as { detail?: unknown }).detail ?? '')
      : bodyText || 'No response body'

    console.error('API request failed', {
      url,
      status: response.status,
      detail: errorDetail,
      body: errorBody,
      authHeaderPresent: Boolean(getTelegramInitData()),
    })

    throw new Error(`API error ${response.status}${errorDetail ? `: ${errorDetail}` : ''}`)
  }

  if (!bodyText) {
    return {} as T
  }

  return JSON.parse(bodyText) as T
}

export function getDashboard(date?: string) {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return request<DashboardResponse>(withDevelopmentUser(`/api/dashboard${query}`))
}

export function getMonth(year: number, month: number) {
  return request<MonthResponse>(withDevelopmentUser(`/api/month/${year}/${month}`))
}

export function getStats(year: number, month: number) {
  return request<MonthlyStats>(withDevelopmentUser(`/api/stats?year=${year}&month=${month}`))
}

export function getNotes(year: number, month: number) {
  return request<NotesResponse>(withDevelopmentUser(`/api/notes?year=${year}&month=${month}`))
}

export function toggleHabit(habitId: string, date: string) {
  return request<{ completed: boolean }>(
    withDevelopmentUser(`/api/habits/${encodeURIComponent(habitId)}/toggle?date=${date}`),
    { method: 'POST' },
  )
}

export function saveNote(date: string, note: string) {
  return request<{ date: string; note: string }>(
    withDevelopmentUser(`/api/notes?date=${date}`),
    { method: 'POST', body: JSON.stringify({ note }) },
  )
}
