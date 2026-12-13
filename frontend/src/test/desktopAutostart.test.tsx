/**
 * Settings → desktop autostart. The login item only exists in the Electron
 * shell, so the row renders exactly when the bridge answers, and the switch
 * drives the bridge both ways.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from '../views/SettingsPage'
import type { ZentraDesktop } from '../lib/desktop'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  getMe: vi.fn().mockResolvedValue({ display_name: 'کاربر تست', user_id: '1' }),
  getLinkStatus: vi.fn().mockResolvedValue(null),
}))

const noop = () => undefined
const LABEL = /اجرای خودکار زنترا/

function renderSettings() {
  return render(<SettingsPage collapsed={false} onCollapseChange={noop} />)
}

function stubBridge(getAutostart: () => Promise<boolean>) {
  const setAutostart = vi.fn()
  window.zentraDesktop = { platform: 'win32', getAutostart, setAutostart } as unknown as ZentraDesktop
  return setAutostart
}

afterEach(() => {
  delete window.zentraDesktop
  vi.clearAllMocks()
})

describe('desktop autostart toggle', () => {
  it('stays hidden in a normal browser — no bridge, no row', () => {
    renderSettings()
    expect(screen.queryByRole('switch', { name: LABEL })).toBeNull()
  })

  it('shows the current login-item state from the shell', async () => {
    stubBridge(() => Promise.resolve(true))
    renderSettings()
    expect(await screen.findByRole('switch', { name: LABEL })).toHaveAttribute('aria-checked', 'true')
  })

  it('forwards the switch to the shell and flips immediately', async () => {
    const setAutostart = stubBridge(() => Promise.resolve(false))
    renderSettings()
    const toggle = await screen.findByRole('switch', { name: LABEL })
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(toggle)
    expect(setAutostart).toHaveBeenCalledWith(true)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
  })
})
