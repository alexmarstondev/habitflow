import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import './themes.css'
// Per-theme atmosphere: one --wallpaper token per theme plus the overlays that
// keep text legible over any photograph. Loaded after themes.css so the tokens
// resolve, and before os.css so the shell layers can read them.
import './themes.atmosphere.css'
import './os.css'
import './motion.css'
import './ui.css'
import './design-system.css'
// Interaction & motion layer: states, press feedback, sheets, grouped rows.
// Loaded last so it composes with the primitives above rather than competing.
import './components/ui/interaction.css'
import App from './App.tsx'
import { queryClient } from './queryClient'
import { initializeTelegram } from './lib/telegram'
import { initAppearance } from './lib/theme'
import { initUiSound } from './lib/uiSound'
import { startI18n } from './i18n/runtime'
import { initInstallPrompt, initUpdateWatcher } from './lib/pwa'

initAppearance()
initUiSound()
initializeTelegram()
initInstallPrompt()
// Language: fa is the source (no-op beyond <html lang/dir>); en starts the
// DOM translation layer before React commits its first frame.
void startI18n()

// The desktop shell (Electron) hides the native titlebar: the app's topbar
// becomes the window's drag region and reserves the caption-button strip.
// Same bundle on the web — the class never appears there.
if (navigator.userAgent.includes('Electron')) {
  document.documentElement.classList.add('is-electron')
}

// Offline shell + update-reload. Production only, so `npm run dev` is never
// intercepted, and failures are swallowed — a missing service worker must
// never block startup. The watcher starts *before* register(): the first
// claim has to be observed to tell it apart from a replacement (lib/pwa.ts).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  initUpdateWatcher()
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
