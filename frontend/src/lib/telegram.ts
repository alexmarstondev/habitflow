export type TelegramWebApp = {
  initData: string
  initDataUnsafe?: { user?: { id?: number } }
  colorScheme?: 'light' | 'dark'
  themeParams?: Record<string, string>
  viewportHeight?: number
  viewportStableHeight?: number
  ready?: () => void
  expand?: () => void
}

export function getTelegramWebApp(): TelegramWebApp | undefined {
  const telegram = (window as Window & { Telegram?: { WebApp?: TelegramWebApp } }).Telegram
  return telegram?.WebApp
}

export function initializeTelegram(): TelegramWebApp | undefined {
  const webApp = getTelegramWebApp()
  webApp?.ready?.()
  webApp?.expand?.()
  if (webApp?.colorScheme) {
    document.documentElement.dataset.telegramTheme = webApp.colorScheme
  }
  if (webApp?.viewportStableHeight) {
    document.documentElement.style.setProperty('--telegram-viewport-height', `${webApp.viewportStableHeight}px`)
  }
  return webApp
}

export function resolveUserId(): number {
  return getTelegramWebApp()?.initDataUnsafe?.user?.id || Number(import.meta.env.VITE_DEV_USER_ID || 1538326285)
}

/** Returns the raw Telegram WebApp initData for server-side validation. */
export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData || ''
}