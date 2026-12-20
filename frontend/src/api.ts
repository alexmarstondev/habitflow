import { getTelegramInitData } from './lib/telegram'
import { askReminderPermission } from './lib/notify'
import { recordToggle } from './lib/undo'
import { enqueueJob } from './lib/offlineQueue'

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

/** Absolute URL for an API path — shared by `request` and the radio player. */
export function apiUrl(path: string): string {
  return `${API_URL}${apiPath(path)}`
}

export type CalendarHabitDay = {
  id: string
  name: string
  icon?: string
  color?: string
  completed: boolean
}

export type CalendarHistoryRow = {
  date: string
  completed: number
  total_habits: number
  habits: CalendarHabitDay[]
  /** Section 9.13 day-cell indicators — historical reads, never derived state. */
  focus_minutes?: number
  checklist?: { done: number; total: number } | null
  calories?: { eaten: number; target: number | null } | null
}

export type CalendarHistoryResponse = {
  today: string
  days: CalendarHistoryRow[]
  habits: Array<{ id: string; name: string; icon?: string; color?: string }>
  metrics: Record<string, { current: number; best: number }>
}

export function getCalendarHistory(days = 400) {
  return request<CalendarHistoryResponse>(`/api/calendar/history?days=${days}`)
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
  icon?: string
  color?: string
  description?: string
  goal?: string
  reminder?: string
  /** Server-stored category value (health/learning/… or custom:<name>). */
  category?: string
}

export type HabitSchedule = {
  type: 'daily' | 'weekdays' | 'times_per_week' | 'times_per_month' | 'interval'
  days_of_week?: number[]
  target_count?: number
  interval_days?: number
}

export type HabitPeriod = {
  completed: number
  target: number
  due_today?: boolean
  done_today?: boolean
  window_start?: string
  window_end?: string
}

export type HabitWithSchedule = Habit & {
  schedule: HabitSchedule
  schedule_label: string
  period?: HabitPeriod | null
}

export type Day = {
  date: string
  day: number
  weekday: number
  empty?: boolean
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

export type ApiError = Error & { status?: number; code?: 'auth' | 'network' | 'server' | 'client' | 'queued' }

/**
 * User-facing message for a failed request: strips the `API error <status>: `
 * prefix that `request()` prepends and falls back when nothing displayable
 * remains. One place decides this rule, so no screen hand-rolls the regex.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : ''
  return message.replace(/^API error \d+:\s*/, '') || fallback
}

export type ReportKind = 'feedback' | 'bug' | 'abuse' | 'other'

export type ReportResponse = {
  ok: boolean
  report_id: string
  delivered: number
  failed: number
  queued: boolean
  destinations: number
  destination?: 'admins' | 'group'
  message: string
}

export async function submitReport(payload: {
  kind?: ReportKind
  subject?: string
  message: string
  page?: string
  destination?: 'admins' | 'group'
}): Promise<ReportResponse> {
  return request<ReportResponse>('/api/report', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = apiUrl(path)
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
  return request<{ authenticated: boolean; user: { id: number | string; name: string; guest?: boolean } }>('/api/auth/session')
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

/** Export only the signed-in user's own data (Play/privacy requirement). */
export function exportAccountData() {
  return request<Record<string, unknown>>('/api/account/export')
}

/** Restore habits, history and streaks from an export file (server validates the shape). */
export function importAccountData(data: unknown) {
  return request<{ ok: boolean; habits: number; days: number }>('/api/account/import', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

/** Append habit completions from a CSV file (server merges add-only, never deletes). */
export function importHabitCsv(content: string) {
  return request<{ ok: boolean; habits: number; completed: number; skipped: number }>(
    '/api/account/import-csv',
    { method: 'POST', body: JSON.stringify({ content }) },
  )
}

/** Explicit, re-authenticated account deletion. */
export function deleteAccount(password = '') {
  return request<{ deleted: boolean }>('/api/account', {
    method: 'DELETE',
    body: JSON.stringify({ confirm: 'DELETE', password }),
  })
}

export function guestLogin(displayName = '') {
  return request<{ authenticated: boolean; user: { id: string; name: string; guest: boolean } }>(
    '/api/auth/guest',
    { method: 'POST', body: JSON.stringify({ display_name: displayName }) },
  )
}

export const getAuthModes = () =>
  request<{ telegram: boolean; google: boolean; email: boolean; telegram_bot?: boolean; phone?: boolean }>('/api/auth/modes')

export async function getGoogleAuthUrl(): Promise<string | null> {
  try {
    const res = await request<{ url: string }>('/api/auth/google')
    return res.url || null
  } catch {
    return null
  }
}

export type TelegramLoginStart = TelegramLinkStart
export type TelegramLoginStatus = {
  status: 'pending' | 'linked' | 'expired' | 'conflict'
  uid?: string | null
  telegram_username?: string | null
}

export const startTelegramLogin = () =>
  request<TelegramLoginStart>('/api/auth/telegram/start', { method: 'POST' })

export const getTelegramLoginStatus = (requestId: string) =>
  request<TelegramLoginStatus>(`/api/auth/telegram/status?request_id=${encodeURIComponent(requestId)}`)

export function createHabit(name: string, schedule?: HabitSchedule, icon?: string, color?: string, extra?: { description?: string; goal?: string; reminder?: string; category?: string }) {
  // The save click is the only user gesture that can raise the permission
  // prompt — ask here so every create path (FAB wizard, Habits page, future
  // callers) honours a reminder the moment it is written.
  askReminderPermission(extra?.reminder)
  return request<Habit>('/api/habits', {
    method: 'POST',
    body: JSON.stringify({ name, schedule: schedule ?? null, icon: icon ?? '', color: color ?? '', ...extra }),
  })
}

export const getHabits = () =>
  request<{ habits: HabitWithSchedule[] }>('/api/habits')

export const updateHabit = (habitId: string, payload: { name?: string; schedule?: HabitSchedule; icon?: string; color?: string; description?: string; goal?: string; reminder?: string; category?: string }) => {
  askReminderPermission(payload.reminder)
  return request<{ ok: boolean; habit: { id: string; name: string; schedule: HabitSchedule; icon?: string; color?: string; description?: string; goal?: string; reminder?: string; category?: string } }>(
    `/api/habits/${encodeURIComponent(habitId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
  )
}

export const archiveHabit = (habitId: string, archived: boolean) =>
  request<{ ok: boolean; archived: boolean }>(
    `/api/habits/${encodeURIComponent(habitId)}/archive`,
    { method: 'POST', body: JSON.stringify({ archived }) },
  )

export const deleteHabit = (habitId: string) =>
  request<{ ok: boolean }>(`/api/habits/${encodeURIComponent(habitId)}`, { method: 'DELETE' })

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

/**
 * The raw toggle: no undo record, no offline queue. The queue's replay path
 * uses this so a job being flushed can never re-queue itself.
 *
 * With `done` the client states the target instead of asking for a flip, which
 * makes the call idempotent server-side — the property the offline queue needs.
 */
export function postHabitToggle(habitId: string, date: string, done?: boolean) {
  const query = `?date=${date}${done === undefined ? '' : `&done=${done}`}`
  return request<{ completed: boolean }>(
    `/api/habits/${encodeURIComponent(habitId)}/toggle${query}`,
    { method: 'POST' },
  )
}

/**
 * Every successful toggle is remembered (lib/undo.ts) so the global
 * Ctrl/Cmd+Shift+Z shortcut can reverse the last one, whichever view issued
 * it. A failed toggle records nothing — there is no undo for a change that
 * never happened.
 *
 * When the connection is gone *and* the caller said which state it wanted,
 * the change is kept in lib/offlineQueue.ts for replay and the call fails with
 * `code: 'queued'`: callers keep their optimistic state (see `isQueuedOffline`)
 * instead of reporting a failure that did not happen.
 */
export function toggleHabit(habitId: string, date: string, done?: boolean) {
  return postHabitToggle(habitId, date, done)
    .then((result) => { recordToggle(habitId, date); return result })
    .catch((reason: unknown) => {
      const network = Boolean(reason && typeof reason === 'object' && (reason as ApiError).code === 'network')
      if (done === undefined || !network) throw reason
      enqueueJob({ type: 'habit-toggle', habitId, date, done })
      const error = new Error('اینترنت در دسترس نیست؛ تغییر در صف همگام‌سازی ماند.') as ApiError
      error.code = 'queued'
      throw error
    })
}

/** True when a failed call was kept locally for replay once online. */
export function isQueuedOffline(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as ApiError).code === 'queued')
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
  unlock_condition?: string
  category?: string
  xp?: number
  unlocked: boolean; unlocked_at?: string | null
  state?: 'locked' | 'in_progress' | 'unlocked'
  progress?: { current: number; target: number; percent: number } | null
}

export type AchievementsResponse = {
  achievements: AchievementView[]
  categories: Record<string, string>
  unlocked_count: number
  total_xp_available: number
}

export type ProfileResponse = {
  user_id: string
  display_name: string
  username?: string
  first_name?: string
  last_name?: string
  photo_url?: string | null
  avatar_icon?: string | null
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
  longest_streak?: number
  habits_count?: number
  joined_at?: string | null
  provider?: string
  today: { date: string; submitted: boolean; progress: number }
}

export const getMe = () => request<ProfileResponse>('/api/me')
export const updateMe = (payload: { display_name: string; photo_url?: string; avatar_icon?: string }) =>
  request<{ ok: boolean; display_name: string; photo_url?: string; avatar_icon?: string }>('/api/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })

export type LeaderboardRow = {
  user_id: string
  name: string
  username?: string | null
  photo_url?: string | null
  level: number
  title: string
  emoji: string
  xp: number
  total_xp: number
  streak: number
  rank: number
}
export type LeaderboardScope = 'global' | 'friends' | 'group'
/** The API returns a bounded window plus the pinned top 3 — never the full table. */
export type LeaderboardResponse = {
  period: string
  scope: LeaderboardScope
  top3: LeaderboardRow[]
  current: LeaderboardRow | null
  window: LeaderboardRow[]
  total_ranked: number
}
export const getLeaderboard = (period = 'all', scope: LeaderboardScope = 'global', window = 2) =>
  request<LeaderboardResponse>(`/api/leaderboard?period=${period}&scope=${scope}&window=${window}`)

// ============================================================
// FRIENDS (direct account-to-account links)
// ============================================================

export type FriendUser = {
  user_id: string
  name: string
  username?: string | null
  photo_url?: string | null
  level: number
  streak: number
  /** Present on search results only: how this account stands with the viewer. */
  relation?: 'friend' | 'outgoing' | 'incoming' | 'none'
  /** Present on accepted friends in GET /api/friends: today's kudos already sent. */
  kudos_sent?: boolean
}

export type FriendsResponse = {
  friends: FriendUser[]
  incoming: FriendUser[]
  outgoing: FriendUser[]
}

export const getFriends = () => request<FriendsResponse>('/api/friends')

export const searchFriends = (query: string) =>
  request<{ users: FriendUser[] }>(`/api/friends/search?q=${encodeURIComponent(query)}`)

/** sent = requested · mutual = the other side had already asked, so you are friends now */
export const sendFriendRequest = (userId: string) =>
  request<{ status: 'sent' | 'mutual' | 'pending' | 'already_friends' | 'rate_limited' }>(
    '/api/friends/request', { method: 'POST', body: JSON.stringify({ user_id: userId }) })

export const respondFriendRequest = (userId: string, accept: boolean) =>
  request<{ status: 'accepted' | 'declined' }>('/api/friends/respond', {
    method: 'POST', body: JSON.stringify({ user_id: userId, accept }) })

export const removeFriend = (userId: string) =>
  request<{ status: 'removed' | 'dropped' }>(`/api/friends/${encodeURIComponent(userId)}`, { method: 'DELETE' })

/** One-tap daily encouragement to a friend — delivered to their notification centre. */
export const sendKudos = (userId: string) =>
  request<{ status: 'sent' | 'already' }>(
    `/api/friends/${encodeURIComponent(userId)}/kudos`, { method: 'POST' })

/** Get-or-create the caller's invite code; rotate=true invalidates the old link. */
export const createFriendInvite = (rotate = false) =>
  request<{ code: string }>('/api/friends/invite', {
    method: 'POST', body: JSON.stringify({ rotate }) })

/** Who shared this link — the accept screen's preview (public row + relation). */
export const getFriendInvite = (code: string) =>
  request<FriendUser & { relation: NonNullable<FriendUser['relation']> }>(
    `/api/friends/invite/${encodeURIComponent(code)}`)

/** accepted = friends now · already_friends = a no-op · self = your own link */
export const acceptFriendInvite = (code: string) =>
  request<{ status: 'accepted' | 'already_friends' | 'self' }>(
    `/api/friends/invite/${encodeURIComponent(code)}/accept`, { method: 'POST' })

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
  request<AchievementsResponse>('/api/achievements')

// ============================================================
// CHALLENGES (unified official + group view)
// ============================================================

export type ChallengeItem = {
  id: string
  source?: 'official' | 'group'
  category?: string
  title: string
  description: string
  duration_days?: number | null
  start_date?: string | null
  end_date?: string | null
  goal?: string | null
  progress?: number | null
  target?: number | null
  unit?: string | null
  xp_reward?: number | null
  status?: 'upcoming' | 'active' | 'completed' | 'ended'
  rank?: number | null
  member_count?: number | null
  participant_count?: number | null
  participant_avatars?: { name: string; photo_url?: string | null }[]
  submitted_today?: number | null
  my_submitted?: boolean | null
  deadline?: string | null
  timezone?: string | null
  claimed?: boolean
  top?: { rank: number; name: string; xp: number }[]
}

export const getChallenges = () =>
  request<{ official: ChallengeItem[]; groups: ChallengeItem[] }>('/api/challenges')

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
  id: string; title: string; description?: string | null
  timezone?: string; deadline?: string
  minutes_left: number; my_submitted: boolean; member_count: number
  current_user_role?: string
  today: { name: string; uid: string; submitted: boolean; early: boolean; at?: string | null; is_me: boolean }[]
}

export type UserGroupDetail = {
  group: {
    id: string; title: string; description?: string | null
    timezone?: string; deadline?: string; active: boolean; member_count: number
    current_user_role: string; telegram_linked?: boolean; telegram_chat_id?: string | null
  }
  members: { user_id: string; name: string; role: string; joined_at?: string | null; is_current_user: boolean; telegram_user_id?: string | null }[]
  activity: { date: string; submitted: number; expected: number; champion?: string | null }[]
  leaderboard: LeaderboardRow[]
  challenges: { id: string; title: string; description: string; goal_value: number; progress_value: number; status: string; participant_count: number }[]
  settings: { timezone?: string; deadline?: string }
}

export const getMyGroups = () => request<{ groups: GroupSummary[] }>('/api/groups')

export type GroupLeaderboardRow = {
  rank: number; name: string; xp_gained: number; xp_total: number; streak: number
}

export const getGroupLeaderboard = (chatId: string, period: string) =>
  request<{ period: string; title: string; rows: GroupLeaderboardRow[]; text: string }>(
    `/api/groups/${encodeURIComponent(chatId)}/leaderboard?period=${period}`,
  )

export const getGroupDetail = (chatId: string) =>
  request<UserGroupDetail>(`/api/groups/${encodeURIComponent(chatId)}`)

/** Group mutations are authorized server-side by the stored role, not a client flag. */
export const updateGroup = (chatId: string, payload: { title?: string; description?: string; timezone?: string; deadline?: string; active?: boolean }) =>
  request<{ ok: boolean; group: { id: string; title: string; active: boolean } }>(
    `/api/groups/${encodeURIComponent(chatId)}`, { method: 'PATCH', body: JSON.stringify(payload) })

export const setGroupMemberRole = (chatId: string, userId: string, payload: { role: 'admin' | 'member' }) =>
  request<{ ok: boolean; user_id: string; role: string }>(
    `/api/groups/${encodeURIComponent(chatId)}/members/${encodeURIComponent(userId)}/role`,
    { method: 'POST', body: JSON.stringify(payload) })

export const removeGroupMember = (chatId: string, userId: string) =>
  request<{ ok: boolean }>(`/api/groups/${encodeURIComponent(chatId)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' })

// ============================================================
// SPACES — per-group focus rooms (docs/SPACES_RESEARCH.md)
// ============================================================

export type SpacePresence = { user_id: string; name: string; since: number | null; state: 'focusing' | 'idle'; is_me: boolean }
export type SpaceMessage = { id: string; user_id: string; name: string; text: string; at: number; is_me: boolean }
export type SpaceTimer = { length_min: number; started_at: number; ends_at: number; started_by: string; started_by_name: string }
export type SpaceSnapshot = {
  chat_id: string; title: string; version: number; server_now: number
  lengths: number[]; timer: SpaceTimer | null; presence: SpacePresence[]; messages: SpaceMessage[]
}

export const getSpaceRoom = (chatId: string) =>
  request<SpaceSnapshot>(`/api/spaces/${encodeURIComponent(chatId)}`)

/** Joins presence if absent and refreshes the heartbeat; also the poll fallback. */
export const heartbeatSpaceRoom = (chatId: string) =>
  request<SpaceSnapshot>(`/api/spaces/${encodeURIComponent(chatId)}/heartbeat`, { method: 'POST' })

export const leaveSpaceRoom = (chatId: string) =>
  request<SpaceSnapshot>(`/api/spaces/${encodeURIComponent(chatId)}/leave`, { method: 'POST' })

export const startSpaceTimer = (chatId: string, lengthMin: number) =>
  request<SpaceSnapshot>(`/api/spaces/${encodeURIComponent(chatId)}/timer`, {
    method: 'POST', body: JSON.stringify({ action: 'start', length_min: lengthMin }),
  })

export const stopSpaceTimer = (chatId: string) =>
  request<SpaceSnapshot>(`/api/spaces/${encodeURIComponent(chatId)}/timer`, {
    method: 'POST', body: JSON.stringify({ action: 'stop' }),
  })

export const sendSpaceMessage = (chatId: string, text: string) =>
  request<SpaceSnapshot>(`/api/spaces/${encodeURIComponent(chatId)}/messages`, {
    method: 'POST', body: JSON.stringify({ text }),
  })

/** WebSocket URL for the room: same origin in production, API origin in dev. */
export function spaceSocketUrl(chatId: string): string {
  const url = apiUrl(`/api/spaces/ws/${encodeURIComponent(chatId)}`)
  const absolute = /^https?:\/\//i.test(url)
    ? url
    : `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`
  return absolute.replace(/^http/i, 'ws')
}

// ============================================================
// PERSONAL GROWTH OS API
// ============================================================

export type ActivityEvent = {
  id: string
  type: 'focus' | 'habit' | 'checklist' | 'calorie' | 'achievement' | 'challenge' | 'group'
  refId: string
  title: string
  subtitle?: string
  durationMinutes?: number
  status?: string
  occurredAt: string
}

export type ActivityRow = {
  date: string; completed: number; total_habits: number
  checklist_done: number; checklist_total: number
  submitted: boolean; freeze_used: boolean; perfect: boolean
  xp: number; focus_minutes: number; external_events: number
  score: number; level: number
}

export type ActivitySummary = {
  current_streak: number; active_days: number
  best_day: { date: string; score: number } | null
  most_active_week: string | null
  best_weekday: number | null
  total_xp: number; total_focus_minutes: number; perfect_days: number
}

export const getActivity = (days = 365, options?: { range?: string; types?: string[]; cursor?: string; from?: string; to?: string; event_limit?: number }) => {
  const query = new URLSearchParams({ days: String(days) })
  if (options?.range) query.set('range', options.range)
  if (options?.types?.length) query.set('types', options.types.join(','))
  if (options?.cursor) query.set('cursor', options.cursor)
  if (options?.from) query.set('from', options.from)
  if (options?.to) query.set('to', options.to)
  if (options?.event_limit) query.set('event_limit', String(options.event_limit))
  return request<{ days: ActivityRow[]; summary: ActivitySummary; today: ActivityRow | null; events: ActivityEvent[]; next_cursor: string | null }>(
    `/api/activity?${query.toString()}`,
  )
}

export type FocusSession = {
  id: string; minutes: number; target_minutes?: number; planned_duration?: number; actual_seconds?: number; focus_seconds?: number; paused_seconds?: number; paused_duration_seconds?: number
  actual_duration?: number; focus_duration?: number; paused_duration?: number; remaining_seconds?: number; status?: 'active' | 'paused' | 'completed' | 'abandoned'
  started_at?: string | null; ended_at?: string | null; paused_at?: string | null; label?: string; category?: string | null
  session_name?: string; mode?: 'simple' | 'study'; topic?: string; goal?: string; has_tests?: boolean; planned_tests?: number | null
  goal_id?: string | null; date: string; at: string; xp: number
  subject?: string; objective?: string; difficulty?: 'easy' | 'medium' | 'hard'
  completed_work?: string; exercises?: number | null; pages?: number | null
  progress?: number | null; focus_score?: number | null; next_step?: string
  part_type?: 'study' | 'test' | 'review' | 'study_test'
  tests_total?: number | null; tests_correct?: number | null; tests_wrong?: number | null
  tests_attempted?: number | null; tests_unanswered?: number | null
  /** 0..1 ratio — what achievements and the XP bonus read. */
  tests_accuracy?: number | null
  /** 0..100 percentage — for display only. */
  tests_accuracy_percent?: number | null
  /** 1..5 judgement of the part. */
  quality?: number | null
  notes?: string
}

/** Aggregates for the Growth Center. `planned` and `actual` never merge. */
export type FocusAnalytics = {
  planned_minutes: number
  actual_minutes: number
  sessions: number
  average_session_minutes: number
  /** 0 when no part has been rated — never defaulted to a number. */
  average_quality: number
  tests_total: number
  tests_attempted: number
  /** 0..1 ratio over attempted questions. */
  tests_accuracy: number
  best_session_minutes: number
  sessions_per_day: number
  days_with_sessions: number
}

export type FocusSummary = {
  today_minutes: number; week_minutes: number; total_minutes: number; sessions_count: number
  analytics?: FocusAnalytics
}

export const completeFocus = (payload: {
  minutes: number; session_id: string; label?: string; category?: string; subject?: string
  session_name?: string; mode?: 'simple' | 'study'
  objective?: string; difficulty?: 'easy' | 'medium' | 'hard'; completed_work?: string
  exercises?: number; pages?: number; progress?: number; focus_score?: number; next_step?: string
  target_minutes?: number; actual_seconds?: number; started_at?: string | null; ended_at?: string
  paused_seconds?: number; focus_seconds?: number; part_type?: 'study' | 'test' | 'review' | 'study_test'
  tests_total?: number; tests_correct?: number; tests_wrong?: number; tests_unanswered?: number
  /** 1..5 — a judgement of the part, never a free number. */
  quality?: number
  notes?: string
}) =>
  request<{ session: FocusSession; xp_awarded: boolean; duplicate: boolean }>('/api/focus/complete', {
    method: 'POST', body: JSON.stringify(payload),
  })

export const getFocusHistory = (limit = 30) =>
  request<{ sessions: FocusSession[]; summary: FocusSummary }>(`/api/focus/history?limit=${limit}`)

export const getFocusHistoryRange = (limit = 100, from?: string, to?: string) => {
  const query = new URLSearchParams({ limit: String(limit) })
  if (from) query.set('from', from)
  if (to) query.set('to', to)
  return request<{ sessions: FocusSession[]; summary: FocusSummary }>(`/api/focus/history?${query.toString()}`)
}

export const getFocusDayHistory = (date: string, limit = 100) =>
  request<{ sessions: FocusSession[]; summary: FocusSummary }>(
    `/api/focus/history?limit=${limit}&date=${encodeURIComponent(date)}`,
  )

export const createFocusSession = (payload: {
  planned_duration: number
  session_id?: string
  label?: string
  subject?: string
  topic?: string
  goal?: string
  difficulty?: 'easy' | 'medium' | 'hard'
  mode?: 'simple' | 'study'
  has_tests?: boolean
  planned_tests?: number
  quality?: number
}) => request<{ session: FocusSession; duplicate: boolean }>('/api/focus/sessions', {
  method: 'POST', body: JSON.stringify(payload),
})

export const getActiveFocusSession = () =>
  request<{ session: FocusSession | null }>('/api/focus/sessions/active')

export const getFocusSession = (sessionId: string) =>
  request<{ session: FocusSession }>(`/api/focus/${encodeURIComponent(sessionId)}`)

export const pauseFocusSession = (sessionId: string) =>
  request<{ session: FocusSession }>(`/api/focus/sessions/${encodeURIComponent(sessionId)}/pause`, { method: 'PATCH' })

export const resumeFocusSession = (sessionId: string) =>
  request<{ session: FocusSession }>(`/api/focus/sessions/${encodeURIComponent(sessionId)}/resume`, { method: 'PATCH' })

export const abandonFocusSession = (sessionId: string) =>
  request<{ session: FocusSession }>(`/api/focus/sessions/${encodeURIComponent(sessionId)}/abandon`, { method: 'PATCH' })

export const completeActiveFocusSession = (sessionId: string, payload?: {
  tests_total?: number
  tests_correct?: number
  tests_wrong?: number
  tests_unanswered?: number
  /** 1..5 — a judgement of the part, never a free number. */
  quality?: number
  notes?: string
}) => request<{ session: FocusSession; summary: FocusSummary }>(`/api/focus/sessions/${encodeURIComponent(sessionId)}/complete`, {
  method: 'PATCH', body: JSON.stringify(payload ?? {}),
})

export const setFocusTestResult = (sessionId: string, payload: {
  total: number
  correct: number
  wrong: number
  unanswered?: number
}) => request<{ session: FocusSession }>(`/api/focus/sessions/${encodeURIComponent(sessionId)}/test-result`, {
  method: 'POST', body: JSON.stringify(payload),
})

export type NutritionTargets = { calories: number; protein: number; carbs: number; fat: number }
export type NutritionPortion = { unit: string; label: string; grams: number }
export type FoodResult = {
  id: string; name: string; category: string; unit: string; portion: string
  quantity: number; grams: number; calories: number; protein: number; carbs: number; fat: number
  portions: NutritionPortion[]; favorite: boolean; barcode?: string
}
export type NutritionEntry = {
  id: string; date: string; meal: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  food_id: string; food_name: string; quantity: number; unit: string; grams: number
  calories: number; protein: number; carbs: number; fat: number; at: string
}
export type NutritionMeal = { label: string; calories: number; entries: NutritionEntry[] }
export type NutritionDay = {
  date: string; targets: NutritionTargets
  totals: NutritionTargets; remaining: NutritionTargets
  meals: Record<NutritionEntry['meal'], NutritionMeal>
  favorites: string[]; recent: string[]
  water_ml: number
}
export const getNutritionFoods = (query = '', limit = 12) =>
  request<{ foods: FoodResult[]; categories: string[] }>(`/api/nutrition/foods?query=${encodeURIComponent(query)}&limit=${limit}`)
export type BarcodePer100g = { calories: number; protein: number; carbs: number; fat: number }
/** Result of one Open Food Facts barcode lookup proxied by the backend. */
export type BarcodeLookup = {
  barcode: string
  found: boolean
  reason: '' | 'not_found' | 'no_nutrition' | 'unavailable'
  name: string
  brand: string
  quantity: string
  per_100g: BarcodePer100g | null
  source: string
}
export const lookupNutritionBarcode = (barcode: string) =>
  request<BarcodeLookup>(`/api/nutrition/barcode/${encodeURIComponent(barcode)}`)
export const createNutritionCustomFood = (payload: { name: string; category: string; calories: number; protein: number; carbs: number; fat: number; barcode?: string }) =>
  request<{ ok: true; food: FoodResult }>('/api/nutrition/custom-foods', { method: 'POST', body: JSON.stringify(payload) })
export const getNutritionDay = (date?: string) =>
  request<NutritionDay>(`/api/nutrition/day${date ? `?date=${encodeURIComponent(date)}` : ''}`)

export const logWater = (ml: number, date?: string) =>
  request<{ ok: true; water_ml: number; date: string }>('/api/nutrition/water', {
    method: 'POST', body: JSON.stringify(date ? { ml, date } : { ml }),
  })

export type NutritionRangeSummary = {
  from: string
  to: string
  targets: NutritionTargets
  days: { date: string; totals: NutritionTargets; entries: number }[]
  logged_days: number
  within_target_days: number
  adherence_pct: number
  avg_calories: number
  avg_protein: number
}

/** Wire shape returned by the API (snake_case), mapped to camelCase in views. */
export type NutritionProfileRecord = {
  weight_kg: number
  height_cm: number
  age: number
  sex: 'male' | 'female'
  activity_level: NutritionProfile['activityLevel']
  goal: NutritionProfile['goal']
  target_weight_kg: number
  target_calories: number
  updated_at: string
}

export const getNutritionProfile = () =>
  request<{ profile: NutritionProfileRecord | null }>('/api/nutrition/profile')

export type NutritionProfile = {
  userId?: string
  currentWeightKg: number
  targetWeightKg: number
  heightCm: number
  age: number
  sex: 'male' | 'female'
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'
  goal: 'lose' | 'maintain' | 'gain'
  targetCalories?: number
}

export const saveNutritionProfile = (profile: Omit<NutritionProfile, 'userId' | 'targetCalories'>) =>
  request<{ ok: boolean; profile: { target_calories: number } }>('/api/nutrition/profile', {
    method: 'PUT', body: JSON.stringify({
      weight_kg: profile.currentWeightKg,
      target_weight_kg: profile.targetWeightKg,
      height_cm: profile.heightCm,
      age: profile.age,
      sex: profile.sex,
      activity_level: profile.activityLevel,
      goal: profile.goal,
    }),
  })

export const logNutritionWeight = (weightKg: number, date?: string) =>
  request<{ ok: boolean }>('/api/nutrition/weight', { method: 'POST', body: JSON.stringify({ weight_kg: weightKg, date }) })

export const getNutritionSummary = (days = 30) =>
  request<NutritionRangeSummary>(`/api/nutrition/summary?days=${encodeURIComponent(String(days))}`)
export const addNutritionEntry = (payload: { food_id: string; meal: NutritionEntry['meal']; quantity: number; unit: string; date?: string }) =>
  request<{ ok: true; entry: NutritionEntry }>('/api/nutrition/entries', { method: 'POST', body: JSON.stringify(payload) })
export const updateNutritionEntry = (id: string, payload: { quantity: number; unit: string }) =>
  request<{ ok: true; entry: NutritionEntry }>(`/api/nutrition/entries/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const deleteNutritionEntry = (id: string) =>
  request<{ ok: true }>(`/api/nutrition/entries/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const updateNutritionTargets = (payload: NutritionTargets) =>
  request<{ ok: true; targets: NutritionTargets }>('/api/nutrition/targets', { method: 'PUT', body: JSON.stringify(payload) })
export const setNutritionFavorite = (foodId: string, favorite: boolean) =>
  request<{ ok: true; favorite: boolean }>(`/api/nutrition/favorites/${encodeURIComponent(foodId)}?value=${favorite}`, { method: 'POST' })
export const uploadAvatar = (dataUrl: string) =>
  request<{ ok: true; photo_url: string; updated_at: string }>('/api/profile/avatar', { method: 'POST', body: JSON.stringify({ data_url: dataUrl }) })
export const removeAvatar = () => request<{ ok: true }>('/api/profile/avatar', { method: 'DELETE' })
export type XPEvent = { id: string; amount: number; reason: string; at: string; context_key?: string }
export const getXPHistory = (limit = 100) => request<{ events: XPEvent[]; total: number }>(`/api/xp/history?limit=${limit}`)

export const updateFocusSession = (sessionId: string, payload: Partial<Omit<FocusSession, 'id' | 'date' | 'at' | 'xp'>>) =>
  request<{ session: FocusSession }>(`/api/focus/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH', body: JSON.stringify(payload),
  })

export type DailyReportResponse = {
  date: string
  stats: { progress: number; completed_habits: number; total_habits: number; completed_checklist: number; total_checklist: number }
  text: string
  focus_sessions: FocusSession[]
  submitted: boolean
}

export const getDailyReport = (date?: string) =>
  request<DailyReportResponse>(`/api/daily-report${date ? `?date=${encodeURIComponent(date)}` : ''}`)

export type Goal = {
  id: string; title: string; description: string; category: string
  target_value: number; current_value: number; unit: string
  start_date?: string; target_date?: string | null
  progress_source: string; habit_ids: string[]
  progress_pct: number; done: boolean; created_at?: string
  checklist?: { text: string; done: boolean }[]
  checklist_done?: number; checklist_total?: number
  icon?: string; color?: string
}

export type GoalCreatePayload = Partial<Omit<Goal, 'checklist'>> & {
  checklist?: string[]
}

export const getGoals = () => request<{ goals: Goal[] }>('/api/goals')

export const createGoal = (payload: GoalCreatePayload) =>
  request<Goal>('/api/goals', { method: 'POST', body: JSON.stringify(payload) })

export const updateGoal = (goalId: string, value: number) =>
  request<{ ok: boolean }>(`/api/goals/${encodeURIComponent(goalId)}`, {
    method: 'PATCH', body: JSON.stringify({ value }),
  })

export const toggleGoalChecklistItem = (goalId: string, index: number) =>
  request<{ ok: boolean; progress_pct: number; done: boolean; checklist_done: number; checklist_total: number }>(
    `/api/goals/${encodeURIComponent(goalId)}/checklist`, {
      method: 'PATCH', body: JSON.stringify({ index }),
    })

export const deleteGoal = (goalId: string) =>
  request<{ ok: boolean }>(`/api/goals/${encodeURIComponent(goalId)}`, { method: 'DELETE' })

export type ProviderInfo = {
  provider: string; title: string; emoji: string; status: 'available' | 'upcoming'
  description: string
  connection: {
    username?: string; status?: string; connected_at?: string
    last_synced_at?: string; sync_status?: string; sync_error?: string
    snapshot?: Record<string, unknown>
  } | null
}

export const getConnections = () => request<{ providers: ProviderInfo[] }>('/api/connections')

export const connectProvider = (provider: string, username: string) =>
  request<{ ok: boolean }>(`/api/connections/${provider}/connect`, {
    method: 'POST', body: JSON.stringify({ username }),
  })

export const disconnectProvider = (provider: string) =>
  request<{ ok: boolean }>(`/api/connections/${provider}/disconnect`, { method: 'POST' })

export const syncProvider = (provider: string) =>
  request<{ ok: boolean; merged_days?: number }>(`/api/connections/${provider}/sync`, { method: 'POST' })

export type NotificationItem = {
  id: string; kind: string; title: string; text: string
  at: string; read: boolean
}

export const getNotifications = () =>
  request<{ notifications: NotificationItem[]; unread: number }>('/api/notifications')

export const markNotificationsRead = (ids?: string[], all = false) =>
  request<{ ok: boolean }>('/api/notifications/read', {
    method: 'POST', body: JSON.stringify({ ids: ids ?? [], all }),
  })

export const dismissNotification = (id: string) =>
  request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const getReview = (date: string) =>
  request<{ date: string; good: string; improve: string }>(`/api/review/${date}`)

export const saveReview = (date: string, good: string, improve: string) =>
  request<{ ok: boolean }>(`/api/review/${date}`, {
    method: 'POST', body: JSON.stringify({ good, improve }),
  })

export type WeeklyReviewResponse = {
  week_start: string
  current: { submitted: number; perfect: number; active_days: number; xp: number; focus_minutes: number }
  previous: { submitted: number; perfect: number; active_days: number; xp: number; focus_minutes: number }
  comparison: Record<string, number | null> | null
}

export const getWeeklyReview = () => request<WeeklyReviewResponse>('/api/weekly-review')

export type OverviewResponse = {
  profile: ProfileResponse
  week_activity: ActivityRow[]
  focus: FocusSummary
  unread_notifications: number
  group_rank: number | null
  jalali_today?: string
}

export const getOverview = () => request<OverviewResponse>('/api/overview')

// ============================================================
// EMAIL AUTH
// ============================================================

export function registerEmail(payload: { email: string; password: string; display_name?: string }) {
  return request<{ authenticated: boolean; user: { id: string; name: string } }>('/api/auth/register', {
    method: 'POST', body: JSON.stringify(payload),
  })
}

export type EmailLoginResult =
  | { authenticated: true; user: { id: string; name: string } }
  | { authenticated: false; requires_2fa: true; challenge: string }

export function loginEmail(payload: { email: string; password: string }) {
  return request<EmailLoginResult>('/api/auth/email-login', {
    method: 'POST', body: JSON.stringify(payload),
  })
}

/**
 * Second step of the email login when two-factor is on: the password already
 * passed, this burns the single-use challenge and mints the session.
 */
export function verifyTwoFactorLogin(payload: { token: string; code: string }) {
  return request<{ authenticated: true; user: { id: string; name: string } }>('/api/auth/2fa/verify', {
    method: 'POST', body: JSON.stringify(payload),
  })
}

// ============================================================
// TWO-FACTOR AUTHENTICATION (TOTP + one-time backup codes)
// ============================================================

export type TwoFactorStatus = { enabled: boolean; pending: boolean; email_ready: boolean }

export const getTwoFactorStatus = () => request<TwoFactorStatus>('/api/auth/2fa')

/** Start (or restart) setup: returns the secret and the otpauth URL for the QR. */
export const setupTwoFactor = () =>
  request<{ secret: string; otpauth_url: string }>('/api/auth/2fa/setup', { method: 'POST' })

/** Confirm the pending secret; the response carries the backup codes, shown once. */
export const enableTwoFactor = (code: string) =>
  request<{ enabled: true; backup_codes: string[] }>('/api/auth/2fa/enable', {
    method: 'POST', body: JSON.stringify({ code }),
  })

/** Turn 2FA off with a current TOTP or an unused backup code. */
export const disableTwoFactor = (code: string) =>
  request<{ enabled: false }>('/api/auth/2fa/disable', {
    method: 'POST', body: JSON.stringify({ code }),
  })

// ============================================================
// PHONE / SMS AUTH (one-time code: sign-in and registration in one step)
// ============================================================

/** `debug_code` only exists on the debug provider — a local/test convenience. */
export function requestPhoneCode(phone: string) {
  return request<{ ok: boolean; phone: string; cooldown: number; debug_code?: string }>(
    '/api/auth/phone/request', { method: 'POST', body: JSON.stringify({ phone }) },
  )
}

export function verifyPhoneCode(payload: { phone: string; code: string; display_name?: string }) {
  return request<{ authenticated: boolean; created: boolean; user: { id: string; name: string } }>(
    '/api/auth/phone/verify', { method: 'POST', body: JSON.stringify(payload) },
  )
}

// ============================================================
// ACCOUNT LINKING (Telegram ⇄ Email)
// ============================================================

export type LinkStatus = {
  telegram: { connected: boolean; username?: string | null; account_id: string }
  email: { connected: boolean; email?: string | null }
}

export const getLinkStatus = () => request<LinkStatus>('/api/account/links/status')

// ============================================================
// GOOGLE HEALTH (read-only steps + weight; the Google Fit successor)
// ============================================================

export type GoogleHealthStatus = {
  /** Deployment gate: false = no client configured, the row must not render. */
  configured: boolean
  connected: boolean
  synced_at: string | null
  steps: { date: string; steps: number }[]
  weight: { date: string; kg: number }[]
}

export const getGoogleHealthStatus = () => request<GoogleHealthStatus>('/api/google-health/status')

/** The Google consent URL — the caller navigates to it (a real OAuth hop). */
export const startGoogleHealthConnect = () => request<{ url: string }>('/api/google-health/connect')

export const syncGoogleHealth = () => request<GoogleHealthStatus>('/api/google-health/sync', { method: 'POST' })

export const disconnectGoogleHealth = () => request<{ ok: boolean }>('/api/google-health/disconnect', { method: 'POST' })

// ============================================================
// TELEGRAM DESKTOP LINKING (secure code flow)
// ============================================================

export type TelegramLinkStart = {
  request_id: string
  code: string
  deep_link_template: string
  expires_in_seconds: number
  bot_username: string | null
  deep_link: string | null
}

export type TelegramLinkStatus = {
  status: 'pending' | 'linked' | 'expired' | 'conflict'
  expires_at?: string
  telegram_username?: string | null
}

export type TelegramConnection = {
  connected: boolean
  mode: 'native' | 'linked' | 'none'
  username?: string | null
  account_id: string
  linked_telegram_id?: string | null
  bot_username?: string | null
}

export const startTelegramLink = () =>
  request<TelegramLinkStart>('/api/telegram/link/start', { method: 'POST' })

export const getTelegramLinkStatus = (requestId: string) =>
  request<TelegramLinkStatus>(`/api/telegram/link/status?request_id=${encodeURIComponent(requestId)}`)

export const unlinkTelegram = () =>
  request<{ ok: boolean }>('/api/telegram/unlink', { method: 'POST' })

export const getTelegramConnection = () =>
  request<TelegramConnection>('/api/telegram/connection')

export const checkTelegramGroupMembership = () =>
  request<{ joined: boolean; status: string }>('/api/telegram/group/membership', { method: 'POST' })

export const completeOnboarding = (goal: string | null) =>
  request<{ ok: boolean }>('/api/onboarding/complete', {
    method: 'POST', body: JSON.stringify({ goal: goal ?? '' }),
  })

export const getOnboardingStatus = () =>
  request<{ done: boolean; goal?: string | null }>('/api/onboarding/status')

export const attachEmail = (payload: { email: string; password: string }) =>
  request<{ ok: boolean; email: string }>('/api/account/links/email', {
    method: 'POST', body: JSON.stringify(payload),
  })

export const createLinkCode = () =>
  request<{ code: string; expires_in_seconds: number }>('/api/account/links/code', { method: 'POST' })

export type MergePreviewResponse = {
  preview: true
  target: string
  source: string
  will_move: { habits: number; day_records: number; focus_sessions: number; goals: number; achievements: number }
  xp: { target: number; source: number; combined: number }
}

export const mergeLinkPreview = (code: string) =>
  request<MergePreviewResponse>('/api/account/links/merge', {
    method: 'POST', body: JSON.stringify({ code, confirm: false }),
  })

export const mergeLinkConfirm = (code: string) =>
  request<{ ok: boolean; merged_from: string; xp_total: number }>('/api/account/links/merge', {
    method: 'POST', body: JSON.stringify({ code, confirm: true }),
  })

// ============================================================
// ADMIN CONTROL CENTER
// ============================================================

export type AdminSession = { role: 'super_admin' | 'admin' | 'moderator'; uid: string }

export const getAdminSession = () => request<AdminSession>('/api/admin/session')

export type AdminOverview = {
  total_users: number
  active_today: number
  telegram_users: number
  email_users: number
  connected_telegram_users: number
  groups_total: number
  groups_active: number
  bot_status: { configured: boolean; started: boolean | null; last_error: string | null }
  failed_report_destinations: number
  pending_reports: number
}

export const getAdminOverview = () => request<AdminOverview>('/api/admin/overview')

export type GroupFeatureState = {
  override: boolean | null
  enabled: boolean
  inherited: boolean
}

export type AdminGroup = {
  id: string
  title: string
  type: string
  active: boolean
  chat_id: string
  member_count: number
  known_members: number
  participants_today: number
  missed_today: number
  timezone?: string
  deadline?: string
  welcome_enabled: boolean
  auto_delete_seconds: number
  champion?: string | null
  last_activity?: string | null
  last_summary_date?: string | null
  features: Record<string, GroupFeatureState>
}

export const getAdminGroups = () => request<{ groups: AdminGroup[] }>('/api/admin/groups')

export type GroupSettingsPatchPayload = {
  deadline?: string
  timezone?: string
  summary_hour?: string
  reminder_minutes_before?: number[]
  welcome_enabled?: boolean
  welcome_text?: string
  welcome_auto_delete?: boolean
  delete_after_seconds?: number
  features?: Record<string, boolean | null>
  moderation?: Record<string, unknown>
  goodbye_enabled?: boolean
  goodbye_text?: string
  goodbye_auto_delete?: boolean
  goodbye_delete_after_seconds?: number
  tag_mention_new_member?: boolean
  tag_delete_after_seconds?: number
}

export const updateAdminGroup = (chatId: string, payload: GroupSettingsPatchPayload) =>
  request<{ ok: boolean; changed: string[] }>(`/api/admin/groups/${encodeURIComponent(chatId)}`, {
    method: 'PATCH', body: JSON.stringify(payload),
  })

export type GroupDetail = {
  members: {
    uid: string; name: string; status: string; source: string
    miss_streak: number; total_misses: number; xp: number; streak: number
  }[]
  leaderboard: Record<string, { rank: number; name: string; xp_gained: number; streak: number }[]>
  recent_days: { date: string; submitted: number; champion?: string | null }[]
  welcome: { enabled: boolean; auto_delete: boolean; delete_after_seconds: number; custom_text?: string | null }
  moderation: {
    enabled: boolean; action: string; threshold: number; window: number
    spam: boolean; flood: boolean; link_filter: boolean; mention_spam: boolean
    caps_spam: boolean; repeated: boolean; cleanup: boolean; auto_warn: boolean
  }
  goodbye: { enabled: boolean; auto_delete: boolean; delete_after_seconds: number; text?: string | null }
  tag: {
    mention_new_member: boolean; delete_after_seconds: number; cooldown_seconds: number
    last_tag_at: string | null; feature_enabled: boolean | null
  }
}

export const getAdminGroupDetail = (chatId: string) =>
  request<GroupDetail>(`/api/admin/groups/${encodeURIComponent(chatId)}/detail`)

export const queueTestWelcome = (chatId: string) =>
  request<{ queued: boolean }>(`/api/admin/groups/${encodeURIComponent(chatId)}/test-welcome`, { method: 'POST' })

export const tagEveryone = (chatId: string, message: string) =>
  request<{ queued: boolean; estimated_members: number; messages: number }>(
    `/api/admin/groups/${encodeURIComponent(chatId)}/tag-everyone`,
    { method: 'POST', body: JSON.stringify({ message }) },
  )

export type AdminBot = {
  bot_started: boolean
  username: string | null
  connected_groups: number
  active_users_today: number
  messages_processed: number
  commands_processed: number
  errors: number
  uptime_seconds: number | null
  today_completions: number
  today_group_submissions: number
}

export const getAdminBot = () => request<AdminBot>('/api/admin/bot')

export type AdminAnalytics = {
  today_active_users: number
  new_users: number
  completions_today: number
  xp_today: number
  active_groups: number
  total_groups: number
  top_groups: { id: string; title: string; submissions_today: number }[]
  top_users: { uid: string; name: string; xp: number }[]
  moderation_events: number
  welcome_messages: number
  tag_operations: number
  season_standings: { name?: string; xp?: number; id?: string }[]
}

export const getAdminAnalytics = () => request<AdminAnalytics>('/api/admin/analytics')

export type AdminSettings = {
  global_features: Record<string, boolean>
  report_destinations_count: number
}

export const getAdminSettings = () => request<AdminSettings>('/api/admin/settings')

export const updateAdminSettings = (features: Record<string, boolean>) =>
  request<{ ok: boolean; changed: string[] }>('/api/admin/settings', {
    method: 'PATCH', body: JSON.stringify({ features }),
  })

export type AdminUserRow = {
  id: string
  name: string
  username: string
  email?: string | null
  kind: 'telegram' | 'email'
  level: number
  xp: number
  streak: number
  created_at?: string
}

export const getAdminUsers = (q = '') =>
  request<{ users: AdminUserRow[]; total: number }>(
    `/api/admin/users?q=${encodeURIComponent(q)}`)

export type AdminReportView = {
  id: string
  kind: string
  title: string
  created_at?: string
  done_at?: string | null
  destinations: Record<string, { status: string; attempts: number; error: string; sent_at: string | null }>
  sent_count: number
  failed_destinations: string[]
  resend_allowed: boolean
}

export const getAdminReports = () =>
  request<{ reports: AdminReportView[]; destinations_configured: number }>('/api/admin/reports')

export const retryAdminReport = (id: string) =>
  request<{ ok: boolean; requeued_destinations: number }>(
    `/api/admin/reports/${encodeURIComponent(id)}/retry`, { method: 'POST' })

export const sendTestAdminReport = () =>
  request<{ queued: boolean; report: AdminReportView }>('/api/admin/reports/test', { method: 'POST' })

export type AnnouncementStateView = {
  id: string
  completed_at?: string | null
  sent_users: number
  sent_groups: number
  pending_users: number
  pending_groups: number
}

export const getAdminAnnouncements = () =>
  request<{ announcements: AnnouncementStateView[] }>('/api/admin/announcements')

export type AuditEntry = {
  id: string
  action: string
  actor: string
  target: string
  summary: string
  at: string
}

export const getAuditLog = (limit = 100) =>
  request<{ entries: AuditEntry[] }>(`/api/admin/audit-log?limit=${limit}`)

export type AdminHealth = {
  bot: { configured: boolean; started: boolean | null; stopped: boolean | null; last_error: string | null }
  scheduler: { engine: string; active: boolean | null }
  persistence: {
    status: string
    data_exists: boolean
    data_size: number
    users_count: number
    habits_count: number
    last_save: string | null
    last_backup: string | null
    integrity: string
  }
  last_backup: string | null
  last_failed_delivery: { report_id: string; destination: string; error: string } | null
}

export const getAdminHealth = () => request<AdminHealth>('/api/admin/health')

// ---- Daily Checklist API ----

export type DailyChecklistItem = {
  id: string
  text: string
  done: boolean
  category?: string
  icon?: string
  priority?: string
}

export type ChecklistResponse = {
  day: string
  items: DailyChecklistItem[]
  show_finalization: boolean
  submitted: boolean
}

export const getChecklist = (date?: string) =>
  request<ChecklistResponse>(`/api/checklist${date ? `?date=${encodeURIComponent(date)}` : ''}`)

export const addChecklistItem = (text: string, opts?: { category?: string; icon?: string; priority?: string }, date?: string) =>
  request<{ ok: boolean; item: DailyChecklistItem }>(`/api/checklist${date ? `?date=${encodeURIComponent(date)}` : ''}`, {
    method: 'POST', body: JSON.stringify({ text, ...opts }),
  })

export const editChecklistItem = (itemId: string, patch: Partial<DailyChecklistItem>, date?: string) =>
  request<{ ok: boolean; item: DailyChecklistItem }>(`/api/checklist/${encodeURIComponent(itemId)}${date ? `?date=${encodeURIComponent(date)}` : ''}`, {
    method: 'PATCH', body: JSON.stringify(patch),
  })

export const deleteChecklistItem = (itemId: string, date?: string) =>
  request<{ ok: boolean }>(`/api/checklist/${encodeURIComponent(itemId)}${date ? `?date=${encodeURIComponent(date)}` : ''}`, { method: 'DELETE' })

export const reorderChecklist = (order: string[], date?: string) =>
  request<{ ok: boolean; order: string[] }>(`/api/checklist/reorder${date ? `?date=${encodeURIComponent(date)}` : ''}`, {
    method: 'POST', body: JSON.stringify({ order }),
  })

export const getChecklistArchive = () =>
  request<{ entries: Array<{ date: string; completed_items: string[]; unfinished_items: string[]; created_at: string }> }>('/api/checklist/archive')

export type FinalizeResponse = {
  submitted: boolean
  submitted_at: string
  show_checklist_finalization: boolean
  archived: boolean
  archived_entry: unknown
  action: string
  report_sent?: number
  report_failed?: number
  report_queued?: boolean
}

export const finalizeDay = (action: 'keep' | 'archive', nowIso?: string) =>
  request<FinalizeResponse>('/api/day/finalize', {
    method: 'POST', body: JSON.stringify({ action, now_iso: nowIso }),
  })
