import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './themes.css'
import './os.css'
import './motion.css'
import './ui.css'
import './design-system.css'
import App from './App.tsx'
import { initializeTelegram } from './lib/telegram'
import { initAppearance } from './lib/theme'
import { initUiSound } from './lib/uiSound'

initAppearance()
initUiSound()
initializeTelegram()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
