/**
 * Bridge to the Android shell (see android/app/src/main/java/app/zentra).
 *
 * The production web app is also loaded inside a WebView, where Google blocks
 * its OAuth page. When the native bridge is present we hand sign-in to
 * Credential Manager instead: it returns an ID token to the app, the app
 * exchanges it at /api/auth/google/token and reloads us authenticated.
 */

export type ZentraAndroidBridge = {
  signInWithGoogle?: () => void
  notify?: (channel: string, title: string, body: string) => void
  /** Home-screen widget: today's completed/total habits (ZentraWidgetProvider). */
  updateWidget?: (completed: number, total: number) => void
}

declare global {
  interface Window {
    ZentraAndroid?: ZentraAndroidBridge
    __zentraNativeAuthError?: (message: string) => void
  }
}

/** True only inside the Android app, never in a normal browser. */
export function hasNativeGoogleSignIn(): boolean {
  return typeof window !== 'undefined'
    && typeof window.ZentraAndroid?.signInWithGoogle === 'function'
}

/**
 * Ask the native shell to run Google sign-in. Returns false when there is no
 * bridge, so callers can fall back to the browser redirect.
 */
export function startNativeGoogleSignIn(): boolean {
  if (!hasNativeGoogleSignIn()) return false
  window.ZentraAndroid?.signInWithGoogle?.()
  return true
}

/** Raise a permission-respecting local notification inside the Android app. */
export function notifyNative(
  channel: 'habits' | 'focus' | 'achievements',
  title: string,
  body: string,
): void {
  if (typeof window === 'undefined') return
  window.ZentraAndroid?.notify?.(channel, title, body)
}

/**
 * Hand today's habit counts to the Android home-screen widget. No-op outside
 * the app's WebView, and the widget itself falls back to its own 30-minute
 * refresh (or the "open Zentra" hint) when this never arrives.
 */
export function pushWidgetStats(completed: number, total: number): void {
  if (typeof window === 'undefined') return
  window.ZentraAndroid?.updateWidget?.(completed, total)
}
