import { USER_ID } from './config/user'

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
  const response = await fetch(`${API_URL}${apiPath(path)}`, {
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Init-Data': (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || '',
    },
    ...options,
  })
  if (!response.ok) {
    throw new Error(`API error ${response.status}`)
  }
  return response.json() as Promise<T>
}

export function getDashboard() {
  return request<DashboardResponse>(`/api/dashboard?user_id=${USER_ID}`)
}

export function getMonth(year: number, month: number) {
  return request<MonthResponse>(`/api/month/${year}/${month}?user_id=${USER_ID}`)
}

export function getStats(year: number, month: number) {
  return request<MonthlyStats>(`/api/stats?user_id=${USER_ID}&year=${year}&month=${month}`)
}

export function getNotes(year: number, month: number) {
  return request<NotesResponse>(`/api/notes?user_id=${USER_ID}&year=${year}&month=${month}`)
}

export function toggleHabit(habitId: string, date: string) {
  return request<{ completed: boolean }>(
    `/api/habits/${encodeURIComponent(habitId)}/toggle?user_id=${USER_ID}&date=${date}`,
    { method: 'POST' },
  )
}

export function saveNote(date: string, note: string) {
  return request<{ date: string; note: string }>(
    `/api/notes?user_id=${USER_ID}&date=${date}`,
    { method: 'POST', body: JSON.stringify({ note }) },
  )
}
