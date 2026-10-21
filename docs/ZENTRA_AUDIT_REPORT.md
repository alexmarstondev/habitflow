# Zentra product-wide audit — Stage 1

Method: an automated Playwright sweep loaded **every route** (16 in-shell routes ×
1440/1024/390 × `midnight`/`academia` = 85 page loads, plus pre-login
`/#login` and `/landing` at desktop + mobile) and measured per page:

- horizontal overflow (`scrollWidth − clientWidth`)
- elements extending past the viewport
- buttons and inputs without an accessible name
- images without `alt`
- `dir` attribute, console errors, HTTP ≥ 400 responses

Route first-folds for all 16 in-shell routes were also captured per
viewport/theme (48 screenshots) and reviewed as contact sheets in both themes
at desktop and mobile widths.

## Verified clean (no action needed)

- **RTL:** `dir="rtl"` on every route, pre-login included.
- **Horizontal overflow: 0 px everywhere** — 85 in-shell loads + 4 pre-login
  loads. Elements reported "past the viewport" are decorative SVG/chart bleed
  inside `overflow: hidden` containers and do not scroll.
- **Unlabeled buttons: 0.** **Images missing `alt`: 0.**
- Pre-login login/landing: no overflow, no unlabeled inputs.
- Console `ERR_FAILED` and `/api/auth/session` 401s are sweep-harness artifacts
  (aborted font/telegram requests; pre-auth session probes before login).

## Fixed in this stage (P1 — accessibility)

15 raw `<input>`/`<textarea>` elements had no accessible name. Fixed by adding
Persian `aria-label`s:

| Location | Control |
| --- | --- |
| `App.tsx` (dev login) | test identifier field |
| `shell/CommandCenter.tsx` | palette search field |
| `shell/Onboarding.tsx` | first-habit field |
| `views/ChecklistPage.tsx` | add-item field |
| `views/FocusPage.tsx` | session-name field, review notes, 5 session-edit fields |
| `views/ConnectionsPage.tsx` | username field |
| `views/SettingsPage.tsx` | email + password fields |
| `views/AdminPage.tsx` | welcome editor, user search, tag message |
| `views/Habits.tsx` | habit rename field |
| `views/Profile.tsx` | hidden avatar-upload field |

**Regression guard:** new invariant in `frontend/src/test/uiInvariants.test.ts`
— every raw `<input`/`<textarea` in product sources must carry
`aria-label`/`aria-labelledby` (or a `<label>` within the JSX window). The
browser sweep missed dialog/overlay controls (closed during the sweep); the
source invariant covers them.

## Prioritized open issues (found, not yet fixed)

- **P2 — Admin panel tab labels are English** (`Users`, `Groups`, `Commands`,
  `Overview`, `System Health`, …) inside a Persian UI. Internal tool; wording is
  a product decision. Suggested default: translate tabs, keep IDs English.
- **P2 — Focus timer renders stacked digits** (`25` over `00`). Verify intent
  in Stage 3 before touching (may be the designed face).
- **P3 — Sparse empty states** on checklist/groups/leaderboard leave large
  voids. Honest (no fake data) but composition could tighten later.
- **P3 — Sparse charts** on analytics for near-empty accounts: data-driven,
  not a rendering defect.
- Not measured in this stage: contrast ratios per theme, focus-trap behavior in
  every modal (covered by existing `focusTrap.test.tsx`), and populated-data
  states (needs a real populated account — still blocked).

## Commands executed

- `node …/sweep.mjs` → 85 route-loads, report saved to `sweep-report.json`
- `node …/stage1-shots.mjs` → 48 screenshots
- `node …/stage1-sheet.mjs` → 3 contact sheets (dark/light × desktop/mobile)
- `node …/prelogin-sweep.mjs` → login + landing clean
- `npx vitest run src/test/uiInvariants.test.ts` → 9/9 pass
