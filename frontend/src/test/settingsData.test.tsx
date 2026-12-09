/**
 * Settings → داده‌ها: export and the new import/restore flow.
 *
 * The restore path must behave like the delete path: nothing happens without
 * an explicit confirm, a rejected file never reaches the server, and a
 * successful restore tells App to re-read (zentra:restored) instead of
 * silently leaving stale data on screen.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from '../views/SettingsPage'
import { importAccountData } from '../api'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    getMe: vi.fn().mockResolvedValue({ display_name: 'کاربر تست', user_id: '1' }),
    getLinkStatus: vi.fn().mockResolvedValue(null),
    importAccountData: vi.fn(),
  }
})

const noop = () => undefined

function renderDataSection() {
  return render(
    <SettingsPage collapsed={false} onCollapseChange={noop} section="data" />,
  )
}

function pickFile(json: string) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File([json], 'zentra-data-2026-12-09.json', { type: 'application/json' })
  fireEvent.change(input, { target: { files: [file] } })
  return input
}

const EXPORT_BODY = {
  exported_at: '2026-12-09T00:00:00',
  user_id: 'someone-else',
  profile: { display_name: 'کاربر تست', habits: [{ id: 'h1', name: 'آب' }], days: {}, streaks: {} },
}

beforeEach(() => {
  vi.mocked(importAccountData).mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('import / restore data', () => {
  it('offers the restore action next to the export', async () => {
    renderDataSection()
    expect(await screen.findByText('بازیابی از فایل خروجی')).toBeTruthy()
    expect(screen.getByRole('button', { name: /انتخاب فایل/ })).toBeTruthy()
  })

  it('stages a valid file behind an explicit confirm, and لغو never calls the API', async () => {
    renderDataSection()
    pickFile(JSON.stringify(EXPORT_BODY))

    const confirm = await screen.findByText(/جایگزین می‌شود و این کار قابل بازگشت نیست/)
    expect(confirm).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'لغو' }))
    await waitFor(() => expect(screen.queryByText(/جایگزین می‌شود و این کار قابل بازگشت نیست/)).toBeNull())
    expect(importAccountData).not.toHaveBeenCalled()
  })

  it('restores the parsed payload and tells App to re-read', async () => {
    vi.mocked(importAccountData).mockResolvedValue({ ok: true, habits: 1, days: 0 })
    const restored: string[] = []
    const onRestored = () => restored.push('fired')
    window.addEventListener('zentra:restored', onRestored)

    renderDataSection()
    pickFile(JSON.stringify(EXPORT_BODY))
    fireEvent.click(await screen.findByRole('button', { name: 'تأیید بازیابی' }))

    expect(await screen.findByText('بازیابی انجام شد: 1 عادت و 0 روز تاریخچه.')).toBeTruthy()
    await waitFor(() => expect(importAccountData).toHaveBeenCalledTimes(1))
    expect(vi.mocked(importAccountData).mock.calls[0][0]).toEqual(EXPORT_BODY)
    expect(restored).toEqual(['fired'])
    // The confirm step closes after a successful restore.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'تأیید بازیابی' })).toBeNull())
    window.removeEventListener('zentra:restored', onRestored)
  })

  it('refuses a file that is not JSON, without touching the API', async () => {
    renderDataSection()
    pickFile('{not json')

    expect(await screen.findByText('این فایل JSON معتبر نیست.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'تأیید بازیابی' })).toBeNull()
    expect(importAccountData).not.toHaveBeenCalled()
  })

  it('surfaces the server rejection for a file that is not an export', async () => {
    // `request()` wraps failures as Error with an "API error <status>: " prefix
    // that apiErrorMessage strips — the mock mirrors that exact contract.
    vi.mocked(importAccountData).mockRejectedValue(
      new Error('API error 400: این فایل خروجی زنترا نیست.'),
    )

    renderDataSection()
    pickFile(JSON.stringify({ profile: { habits: 'nope' } }))
    fireEvent.click(await screen.findByRole('button', { name: 'تأیید بازیابی' }))

    expect(await screen.findByText('این فایل خروجی زنترا نیست.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'تأیید بازیابی' })).toBeNull()
  })
})
