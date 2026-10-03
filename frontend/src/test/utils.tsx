import type { ReactElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'

/**
 * `render`, but with a fresh QueryClient — Section 5.5 moved server state into
 * a query layer, so any view that reads from the API now needs a provider.
 *
 * A new client per call keeps one test's cache from answering another test's
 * query, which is the same isolation the API mock already gives us.
 */
export function renderWithQuery(ui: ReactElement, options?: RenderOptions) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, throwOnError: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>, options)
}
