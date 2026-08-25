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

export type ApiError = Error & { status?: number; code?: 'auth' | 'network' | 'server' | 'client' }

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_URL}${apiPath(path)}`
  let response: Response
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'include',
      headers: {
        ...getRequestHeaders(),
        ...(options?.headers && typeof options.headers === 'object' ? options.headers as Record<string, string> : {}),
      },
    })
  } catch {
    const error = new Error('Network request failed.') as ApiError
    error.code = 'network'
    throw error
  }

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

    const error = new Error(`API error ${response.status}${errorDetail ? `: ${errorDetail}` : ''}`) as ApiError
    error.status = response.status
    error.code = response.status === 401 || response.status === 403 ? 'auth' : response.status >= 500 ? 'server' : 'client'
    throw error
  }

  if (!bodyText) {
    return {} as T
  }

  return JSON.parse(bodyText) as T
}

export function authenticateTelegram(payload: Record<string, unknown>) {
  return request<{ authenticated: boolean; user: { id: number; name: string } }>('/api/auth/telegram', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getSession() {
  return request<{ authenticated: boolean; user: { id: number; name: string } }>('/api/auth/session')
}

export function testLogin(identifier: string) {
  return request<{ authenticated: boolean; user: { id: string; name: string } }>('/api/auth/test-login', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  })
}

export function logout() {
  return request<{ authenticated: false }>('/api/auth/logout', { method: 'POST' })
}

export function createHabit(name: string) {
  return request<Habit>('/api/habits', { method: 'POST', body: JSON.stringify({ name }) })
}

export function getDashboard(date?: string) {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return request<DashboardResponse>(`/api/dashboard${query}`)
}

export function getMonth(year: number, month: number) {
  return request<MonthResponse>(`/api/month/${year}/${month}`)
}

export function getStats(year: number, month: number) {
  return request<MonthlyStats>(`/api/stats?year=${year}&month=${month}`)
}

export function getNotes(year: number, month: number) {
  return request<NotesResponse>(`/api/notes?year=${year}&month=${month}`)
}

export function toggleHabit(habitId: string, date: string) {
  return request<{ completed: boolean }>(
    `/api/habits/${encodeURIComponent(habitId)}/toggle?date=${date}`,
    { method: 'POST' },
  )
}

export function saveNote(date: string, note: string) {
  return request<{ date: string; note: string }>(
    `/api/notes?date=${date}`,
    { method: 'POST', body: JSON.stringify({ note }) },
  )
}

// ============================================================
// GAMIFICATION / GROUPS
// ============================================================

export type LevelInfo = {
  level: number; title: string; emoji: string
  xp_total: number; xp_into_level: number; xp_for_next: number
  progress: number; next_title: string; next_emoji: string
}

export type AchievementView = {
  key: string; title: string; emoji: string; description: string
  unlocked: boolean; unlocked_at?: string | null
}

export type ProfileResponse = {
  user_id: string
  display_name: string
  username?: string
  level: LevelInfo
  checkin_streak: { current: number; best: number; total: number }
  perfect_days: { current: number; best: number; total: number }
  achievements: AchievementView[]
  achievements_unlocked: number
  groups: { id: string; title: string; role: string }[]
  streak_freezes?: number
  badges?: { key: string; title: string; season_id?: string; earned_at?: string }[]
  season?: {
    id: string; title: string; number?: number
    xp: number; rank: number | null; ends_at?: string
    top?: { rank: number; name: string; xp: number }[]
  } | null
  weekly_challenge?: { key: string; title: string; description: string; progress: number; target: number; done: boolean }
  today: { date: string; submitted: boolean; progress: number }
}

export const getMe = () => request<ProfileResponse>('/api/me')

export type AuthDiag = {
  telegram_webapp_detected: boolean
  init_data_present: boolean
  init_data_valid: boolean
  authenticated: boolean
  user_id_present: boolean
  session_active: boolean
  bot_configured: boolean
}

export const postAuthDiag = (hasWebapp: boolean, initData: string) =>
  request<AuthDiag>('/api/auth/diag', {
    method: 'POST',
    body: JSON.stringify({ has_webapp: hasWebapp, init_data: initData }),
  })

export const getAchievements = () =>
  request<{ achievements: AchievementView[] }>('/api/achievements')

export type AnalyticsDay = {
  date: string; completed: number; total: number
  checklist_done: number; checklist_total: number
  perfect: boolean; submitted: boolean; xp_gained: number
}

export type AnalyticsHabit = {
  id: string; name: string; relevant_days: number; completed: number
  rate: number; streak_current: number; streak_best: number
}

export type AnalyticsResponse = {
  days: AnalyticsDay[]
  habits: AnalyticsHabit[]
  summary: { best_habit: string | null; worst_habit: string | null; active_streak: number; submission_rate: number }
}

export const getAnalytics = (days = 180) =>
  request<AnalyticsResponse>(`/api/analytics?days=${days}`)

export type GroupSummary = {
  id: string; title: string; timezone?: string; deadline?: string
  minutes_left: number; my_submitted: boolean; member_count: number
  today: { name: string; uid: string; submitted: boolean; early: boolean; at?: string | null; is_me: boolean }[]
}

export const getMyGroups = () => request<{ groups: GroupSummary[] }>('/api/groups')

export type LeaderboardRow = {
  rank: number; name: string; xp_gained: number; xp_total: number; streak: number
}

export const getGroupLeaderboard = (chatId: string, period: string) =>
  request<{ period: string; title: string; rows: LeaderboardRow[]; text: string }>(
    `/api/groups/${encodeURIComponent(chatId)}/leaderboard?period=${period}`,
  )
