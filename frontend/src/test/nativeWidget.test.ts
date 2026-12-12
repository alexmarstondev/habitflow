import { afterEach, describe, expect, it, vi } from 'vitest'
import { pushWidgetStats } from '../lib/native'

/**
 * The Android home-screen widget is fed from here. The bridge only exists
 * inside the app's WebView, so in every other environment (browser, desktop
 * shell, tests) the call must vanish silently — a throw would break the
 * App.tsx dashboard effect that drives it.
 */
describe('native widget bridge', () => {
  afterEach(() => {
    delete window.ZentraAndroid
  })

  it('forwards the counts when the Android bridge is present', () => {
    const updateWidget = vi.fn()
    window.ZentraAndroid = { updateWidget }
    pushWidgetStats(3, 5)
    expect(updateWidget).toHaveBeenCalledTimes(1)
    expect(updateWidget).toHaveBeenCalledWith(3, 5)
  })

  it('is a no-op without the bridge instead of throwing', () => {
    expect(() => pushWidgetStats(1, 2)).not.toThrow()
    expect(window.ZentraAndroid).toBeUndefined()
  })
})
