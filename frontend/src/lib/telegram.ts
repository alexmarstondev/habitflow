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

export function getTelegramInitData(): string {
  const webApp = getTelegramWebApp()
  return webApp?.initData || ''
}

export function initializeTelegram(): TelegramWebApp | undefined {
  const webApp = getTelegramWebApp()
  webApp?.ready?.()
  webApp?.expand?.()

  const theme = webApp?.colorScheme === 'light' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme
  document.documentElement.dataset.telegramTheme = theme

  if (webApp?.themeParams?.bg_color) {
    document.documentElement.style.setProperty('--tg-bg', webApp.themeParams.bg_color)
  }
  if (webApp?.viewportStableHeight) {
    document.documentElement.style.setProperty('--telegram-viewport-height', `${webApp.viewportStableHeight}px`)
  }
  return webApp
}

export function resolveUserId(): number {
  return getTelegramWebApp()?.initDataUnsafe?.user?.id || Number(import.meta.env.VITE_DEV_USER_ID || 1538326285)
}