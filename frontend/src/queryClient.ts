import { QueryClient } from '@tanstack/react-query'

/**
 * Section 5.5 — server state goes through a query/cache layer instead of
 * hand-rolled `useEffect` fetch chains.
 *
 * Defaults are chosen to match the behaviour the app already had, so adopting
 * the cache changes *where* data lives, never what the user sees:
 *
 *  - `retry: false`            — every existing caller did one attempt and
 *                                routed the failure to its own error state.
 *  - `refetchOnWindowFocus: false` — the old effects never refetched on focus.
 *  - `staleTime: 0`            — but data is still refetched on mount, and now
 *                                the previous payload renders first instead of
 *                                a blank screen. That is the "data disappears
 *                                on refresh" fix §5.5 is asking for.
 *  - `throwOnError: false`     — failures stay in `isError` for the view to
 *                                render; nothing escapes as an unhandled
 *                                rejection during unmount.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
      throwOnError: false,
    },
  },
})
