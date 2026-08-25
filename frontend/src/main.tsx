import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './os.css'
import App from './App.tsx'
import { initializeTelegram } from './lib/telegram'

initializeTelegram()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
