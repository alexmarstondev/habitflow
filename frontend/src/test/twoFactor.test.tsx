/**
 * Two-factor authentication, from both sides of the wire.
 *
 * Login: the password alone must stop being enough — the server hands back a
 * challenge, the UI swaps the credential form for a code form, and only a
 * correct code (or backup code) reaches onDone. Going back must not leave a
 * half-finished step behind.
 *
 * Settings: setup → confirm → backup codes, and the disable path that takes a
 * real code. The card never renders for accounts that cannot use it.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from '../views/LoginView'
import SettingsPage from '../views/SettingsPage'
import {
  disableTwoFactor, enableTwoFactor, getTwoFactorStatus, loginEmail, setupTwoFactor,
  verifyTwoFactorLogin,
} from '../api'
import { renderWithQuery } from './utils'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    loginEmail: vi.fn(),
    verifyTwoFactorLogin: vi.fn(),
    getTwoFactorStatus: vi.fn(),
    setupTwoFactor: vi.fn(),
    enableTwoFactor: vi.fn(),
    disableTwoFactor: vi.fn(),
    getLinkStatus: vi.fn().mockResolvedValue(null),
    getMe: vi.fn().mockResolvedValue({ display_name: 'کاربر تست', user_id: '1' }),
  }
})

const noop = () => undefined
const CHALLENGE = { authenticated: false, requires_2fa: true, challenge: 'challenge-token' } as const

function fillCredentials() {
  fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'me@example.com' } })
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'correct-horse' } })
}

function submitAuthForm() {
  fireEvent.submit(document.querySelector('form.auth-form') as HTMLFormElement)
}

async function reachCodeStep() {
  vi.mocked(loginEmail).mockResolvedValue(CHALLENGE)
  fillCredentials()
  submitAuthForm()
  return await screen.findByLabelText('کد دو مرحله‌ای')
}

beforeEach(() => {
  vi.mocked(loginEmail).mockReset()
  vi.mocked(verifyTwoFactorLogin).mockReset()
  vi.mocked(getTwoFactorStatus).mockReset()
  vi.mocked(setupTwoFactor).mockReset()
  vi.mocked(enableTwoFactor).mockReset()
  vi.mocked(disableTwoFactor).mockReset()
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('two-factor login', () => {
  it('swaps the credential form for the code step instead of signing in', async () => {
    const onDone = vi.fn()
    renderWithQuery(<LoginView onDone={onDone} />)

    await reachCodeStep()

    expect(onDone).not.toHaveBeenCalled()
    expect(screen.queryByPlaceholderText('you@example.com')).toBeNull()
    expect(screen.getByText(/رمز عبور درست بود/)).toBeTruthy()
    // The other sign-in methods are out of the way while the code is pending.
    expect(screen.queryByRole('button', { name: /ادامه با تلگرام/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /مهمان/ })).toBeNull()
  })

  it('finishes the login with the challenge and the typed code', async () => {
    const onDone = vi.fn()
    vi.mocked(verifyTwoFactorLogin).mockResolvedValue({
      authenticated: true, user: { id: 'email:me@example.com', name: 'کاربر' },
    })
    renderWithQuery(<LoginView onDone={onDone} />)

    const input = await reachCodeStep()
    fireEvent.change(input, { target: { value: '123456' } })
    submitAuthForm()

    await waitFor(() => expect(verifyTwoFactorLogin)
      .toHaveBeenCalledWith({ token: 'challenge-token', code: '123456' }))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })

  it('stays on the step and shows the server message when the code is wrong', async () => {
    const onDone = vi.fn()
    vi.mocked(verifyTwoFactorLogin).mockRejectedValue(new Error('کد واردشده درست نیست.'))
    renderWithQuery(<LoginView onDone={onDone} />)

    const input = await reachCodeStep()
    fireEvent.change(input, { target: { value: '000000' } })
    submitAuthForm()

    expect(await screen.findByRole('alert')).toHaveTextContent('کد واردشده درست نیست.')
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.getByLabelText('کد دو مرحله‌ای')).toBeTruthy()
  })

  it('goes back to the password step without calling the verifier', async () => {
    const onDone = vi.fn()
    renderWithQuery(<LoginView onDone={onDone} />)

    await reachCodeStep()
    fireEvent.click(screen.getByRole('button', { name: /بازگشت به ورود با رمز عبور/ }))

    expect(await screen.findByPlaceholderText('you@example.com')).toBeTruthy()
    expect(verifyTwoFactorLogin).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('never shows the code step for a plain password login', async () => {
    const onDone = vi.fn()
    vi.mocked(loginEmail).mockResolvedValue({
      authenticated: true, user: { id: 'email:me@example.com', name: 'کاربر' },
    })
    renderWithQuery(<LoginView onDone={onDone} />)

    fillCredentials()
    submitAuthForm()

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(screen.queryByLabelText('کد دو مرحله‌ای')).toBeNull()
  })
})

function renderSecuritySection() {
  return render(<SettingsPage collapsed={false} onCollapseChange={noop} section="security" />)
}

const BACKUP_CODES = ['ABCD-EFGH', 'JKLM-NPQR', 'STUV-WXYZ', '2345-6789', 'FGHJ-KMNP',
  'QRSV-WXYZ', '2468-1357', 'HJKM-NPQR', 'TVWX-YZ23', '5791-3579']

describe('two-factor settings', () => {
  it('never renders the card when the status endpoint refuses (guests)', async () => {
    vi.mocked(getTwoFactorStatus).mockRejectedValue(new Error('API error 403: '))
    renderSecuritySection()
    await waitFor(() => expect(getTwoFactorStatus).toHaveBeenCalled())
    await waitFor(() => expect(document.getElementById('settings-2fa')).toBeNull())
  })

  it('explains that an email password is needed first, without a start button', async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, pending: false, email_ready: false })
    renderSecuritySection()
    expect(await screen.findByText(/فقط برای حساب ایمیلی با رمز عبور/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /شروع فعال‌سازی/ })).toBeNull()
  })

  it('runs setup → confirm and shows the backup codes exactly once', async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: false, pending: false, email_ready: true })
    vi.mocked(setupTwoFactor).mockResolvedValue({
      secret: 'JBSWY3DPEHPK3PXP', otpauth_url: 'otpauth://totp/ZENTRA%3Ame%40example.com',
    })
    vi.mocked(enableTwoFactor).mockResolvedValue({ enabled: true, backup_codes: BACKUP_CODES })
    renderSecuritySection()

    fireEvent.click(await screen.findByRole('button', { name: /شروع فعال‌سازی/ }))
    const card = document.getElementById('settings-2fa') as HTMLElement

    // The key is readable (and copyable) — no third-party QR service, so the
    // secret never leaves the machine on the way to the authenticator app.
    expect(await within(card).findByText('JBSWY3DPEHPK3PXP')).toBeTruthy()
    expect(within(card).getByRole('button', { name: /کپی کلید/ })).toBeTruthy()

    fireEvent.change(within(card).getByLabelText('کد دو مرحله‌ای'), { target: { value: '123456' } })
    fireEvent.click(within(card).getByRole('button', { name: /تأیید و فعال‌سازی/ }))

    await waitFor(() => expect(enableTwoFactor).toHaveBeenCalledWith('123456'))
    expect(await within(card).findByText('کدهای پشتیبان')).toBeTruthy()
    expect(within(card).getAllByRole('listitem')).toHaveLength(BACKUP_CODES.length)

    // Confirming again is impossible: the secret is gone from the flow.
    expect(within(card).queryByRole('button', { name: /تأیید و فعال‌سازی/ })).toBeNull()
  })

  it('shows the running state and takes a real code to turn it off', async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, pending: false, email_ready: true })
    vi.mocked(disableTwoFactor).mockResolvedValue({ enabled: false })
    renderSecuritySection()

    const card = await waitFor(() => {
      const el = document.getElementById('settings-2fa')
      if (!el) throw new Error('card not rendered yet')
      return el
    })
    expect(within(card).getByText('فعال')).toBeTruthy()

    fireEvent.change(within(card).getByLabelText('کد برای غیرفعال‌سازی'), { target: { value: '654321' } })
    fireEvent.click(within(card).getByRole('button', { name: /غیرفعال کردن/ }))

    await waitFor(() => expect(disableTwoFactor).toHaveBeenCalledWith('654321'))
    // Back to the off state: setup can start again.
    expect(await within(card).findByRole('button', { name: /شروع فعال‌سازی/ })).toBeTruthy()
  })

  it('keeps the disable button inert until a code is typed', async () => {
    vi.mocked(getTwoFactorStatus).mockResolvedValue({ enabled: true, pending: false, email_ready: true })
    renderSecuritySection()

    const card = await waitFor(() => {
      const el = document.getElementById('settings-2fa')
      if (!el) throw new Error('card not rendered yet')
      return el
    })
    fireEvent.click(within(card).getByRole('button', { name: /غیرفعال کردن/ }))
    expect(disableTwoFactor).not.toHaveBeenCalled()
  })
})
