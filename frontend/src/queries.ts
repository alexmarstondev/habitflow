import { useQuery, useQueryClient, type QueryKey, type UseQueryResult } from '@tanstack/react-query'

/**
 * Section 5.5 — the typed entry point every view uses to read server state.
 *
 * It is deliberately thin: keys are explicit at the call site so invalidation
 * targets exactly the data that changed, and the client defaults (see
 * queryClient.ts) keep the on-screen behaviour identical to the `useEffect`
 * chains this replaces.
 */
export function useApiQuery<T>(
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  options?: { enabled?: boolean },
): UseQueryResult<T> {
  // react-query invokes queryFn with a QueryFunctionContext. Forwarding it
  // would leak into endpoints that take arguments (getNutritionDay sent
  // ?date=[object Object]), so the context is dropped here.
  return useQuery({ queryKey, queryFn: () => queryFn(), enabled: options?.enabled ?? true })
}

/**
 * Returns a function that re-runs every query under `prefix` (or all of them
 * when omitted). This replaces the `nonce`/`refresh` counters views used to
 * bump by hand to force a refetch.
 */
export function useRefresh(prefix?: QueryKey): () => Promise<void> {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: prefix })
}

/**
 * Shared key vocabulary. Views that read the same endpoint must agree on the
 * key or invalidation will miss one of them.
 */
export const qk = {
  overview: ['overview'] as const,
  goals: ['goals'] as const,
  activity: (days: number) => ['activity', days] as const,
  calendar: (days: number) => ['calendar', days] as const,
  nutritionDay: ['nutrition', 'day'] as const,
  dashboard: ['dashboard'] as const,
  me: ['me'] as const,
  achievements: ['achievements'] as const,
  challenges: ['challenges'] as const,
  leaderboard: (period: string, scope: string) => ['leaderboard', period, scope] as const,
  friends: ['friends'] as const,
  friendSearch: (query: string) => ['friends', 'search', query] as const,
  friendInvite: (code: string) => ['friends', 'invite', code] as const,
  analytics: ['analytics'] as const,
  myGroups: ['groups'] as const,
  groupDetail: (id: string) => ['groups', id] as const,
  groupLeaderboard: (id: string, period: string) => ['groups', id, 'leaderboard', period] as const,
  notifications: ['notifications'] as const,
  authModes: ['auth', 'modes'] as const,
  linkStatus: ['link', 'status'] as const,
  onboarding: ['onboarding'] as const,
  nutritionFoods: (query: string) => ['nutrition', 'foods', query] as const,
}
