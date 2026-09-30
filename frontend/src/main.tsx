import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './themes.css'
import './os.css'
import './motion.css'
import './ui.css'
import './design-system.css'
// Interaction & motion layer: states, press feedback, sheets, grouped rows.
// Loaded last so it composes with the primitives above rather than competing.
import './components/ui/interaction.css'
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
