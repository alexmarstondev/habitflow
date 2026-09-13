import { USER_ID } from './config/user'
import { getTelegramInitData, resolveUserId } from './lib/telegram'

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

function withUser(path: string): string {
  const userId = import.meta.env.DEV ? USER_ID : resolveUserId()
  return `${path}${path.includes('?') ? '&' : '?'}user_id=${encodeURIComponent(userId)}`
}

export type Habit = {
  id: string
  name: string
  active?: boolean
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
  month: MonthResponse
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
  const headers = new Headers(options?.headers)
  headers.set('Content-Type', 'application/json')
  headers.set('X-Telegram-Init-Data', getTelegramInitData())

  const response = await fetch(`${API_URL}${apiPath(path)}`, {
    ...options,
    headers,
  })
  if (!response.ok) {
    throw new Error(`API error ${response.status}`)
  }
  return response.json() as Promise<T>
}

export function getDashboard() {
  return request<DashboardResponse>(withUser('/api/dashboard'))
}

export function createHabit(name: string) {
  return request<{ habit: Habit }>(withUser('/api/habits'), {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
}

export function getMonth(year: number, month: number) {
  return request<MonthResponse>(withUser(`/api/month/${year}/${month}`))
}

export function getStats(year: number, month: number) {
  return request<MonthlyStats>(withUser(`/api/stats?year=${year}&month=${month}`))
}

export function getNotes(year: number, month: number) {
  return request<NotesResponse>(withUser(`/api/notes?year=${year}&month=${month}`))
}

export function toggleHabit(habitId: string, date: string) {
  return request<{ completed: boolean }>(
    withUser(`/api/habits/${encodeURIComponent(habitId)}/toggle?date=${date}`),
    { method: 'POST' },
  )
}

export function saveNote(date: string, note: string) {
  return request<{ date: string; note: string }>(
    withUser(`/api/notes?date=${date}`),
    { method: 'POST', body: JSON.stringify({ note }) },
  )
}
