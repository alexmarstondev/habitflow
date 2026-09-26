import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Production/Vite config. Test config lives in vitest.config.ts so a production
// build never depends on test-only packages.
export default defineConfig({
  plugins: [react()],
})
