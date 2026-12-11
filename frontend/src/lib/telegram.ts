export type TelegramWebApp = {
  initData: string
  initDataUnsafe?: {
    user?: {
      id?: number
      first_name?: string
      last_name?: string
      username?: string
      photo_url?: string
    }
  }
  colorScheme?: 'light' | 'dark'
  themeParams?: Record<string, string>
  viewportHeight?: number
  viewportStableHeight?: number
  ready?: () => void
  expand?: () => void
  viewport?: {
    height?: number
    stableHeight?: number
  }
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp
    }
  }
}

export function getTelegramWebApp(): TelegramWebApp | undefined {
  return window.Telegram?.WebApp
}

export function isTelegramWebApp(): boolean {
  return Boolean(getTelegramWebApp())
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData ?? ''
}

export function initializeTelegram(): TelegramWebApp | undefined {
  const webApp = getTelegramWebApp()
  const initData = getTelegramInitData()

  if (import.meta.env.PROD) {
    console.log('[Zentra] Telegram WebApp:', Boolean(webApp), 'initData present:', Boolean(initData))
  }

  if (!webApp) {
    return undefined
  }

  try {
    webApp.ready?.()
    webApp.expand?.()
    // Match the Telegram chrome (header + viewport background) to the app's
    // surface so no white strip is visible above/below the content.
    const tg = webApp as TelegramWebApp & {
      setHeaderColor?: (color: string) => void
      setBackgroundColor?: (color: string) => void
    }
    const surface =
      getComputedStyle(document.documentElement).getPropertyValue('--background').trim()
      || getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
      || '#0b0b0d'
    tg.setHeaderColor?.(surface)
    tg.setBackgroundColor?.(surface)
  } catch (error) {
    console.warn('[Zentra] Telegram WebApp initialization failed.', error)
  }

  if (webApp.colorScheme) {
    document.documentElement.dataset.telegramTheme = webApp.colorScheme
  }

  const viewportStableHeight = webApp.viewportStableHeight ?? webApp.viewport?.stableHeight
  if (viewportStableHeight) {
    document.documentElement.style.setProperty('--telegram-viewport-height', `${viewportStableHeight}px`)
  }

  return webApp
}

export function resolveUserId(): number {
  // Dev override only (VITE_DEV_USER_ID in frontend/.env). Never ship a real
  // Telegram user id as a fallback: this value lands in the public bundle.
  return getTelegramWebApp()?.initDataUnsafe?.user?.id ?? Number(import.meta.env.VITE_DEV_USER_ID || 0)
}