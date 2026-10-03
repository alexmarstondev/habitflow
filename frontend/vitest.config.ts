import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Test-only config (Section 21). Kept separate from vite.config.ts so the
// production Docker build does not need the test dependencies.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // CSS must be processed so Section 7's colour budgets in
    // designSystem.test.ts can read real stylesheet text.
    css: true,
  },
})
