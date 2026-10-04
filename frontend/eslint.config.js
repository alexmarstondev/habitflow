import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // `dist` is build output. The Python caches are excluded because a stray
  // `.pytest_cache` with a broken ACL under this folder makes ESLint's file
  // walker fail with EPERM before it can lint anything.
  // `components/ui/charts` is vendored Bklit UI (MIT, shadcn registry output)
  // kept byte-faithful to upstream except path/comment tweaks — linting it
  // against this repo's rules only produces noise, so it is exempt.
  globalIgnores(['dist', '**/node_modules/**', '**/.pytest_cache/**', '**/__pycache__/**', '**/*.pyc', 'src/components/ui/charts/**']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
])
