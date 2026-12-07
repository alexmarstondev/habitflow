import { afterEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import LoginView from '../views/LoginView'
import { renderWithQuery } from './utils'

/**
 * The OAuth callback redirects to `/?auth_error=…` on failure. Nothing in the
 * SPA ever read that param, so a failed Google round-trip looked exactly like
 * "login does nothing": back at the login screen, no message. LoginView now
 * consumes the code on mount (App routes the callback to `#login`) and cleans
 * the address bar so a refresh doesn't replay a stale failure.
 */
describe('OAuth callback errors', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('surfaces the Google failure and clears the param', () => {
    window.history.replaceState(null, '', '/?auth_error=google_state')
    renderWithQuery(<LoginView onDone={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('نشست امن گوگل منقضی شده بود')
    expect(window.location.search).toBe('')
  })

  it('shows a readable fallback for an unknown code', () => {
    window.history.replaceState(null, '', '/?auth_error=something_new')
    renderWithQuery(<LoginView onDone={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('ورود انجام نشد؛ دوباره تلاش کن.')
    expect(window.location.search).toBe('')
  })

  it('stays silent when there is no callback flag', () => {
    window.history.replaceState(null, '', '/?utm=none')
    renderWithQuery(<LoginView onDone={() => {}} />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(window.location.search).toBe('?utm=none')
  })
})
