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

---

# Stage 2 — Add Habit redesign

## Audit findings (before)

1. **Step 4 was fake.** The wizard collected difficulty, streak protection, XP
   reward, accountability and privacy flags — none exist in `HabitPayload` —
   and `Habits.tsx add()` silently discarded them on submit. Difficulty (step
   3) was discarded the same way. The controls lied to the user.
2. **`times_per_month` missing from the wizard** even though
   `normalize_schedule` (server) and `getScheduleInfo` (client) both support it.
3. **`GET /api/habits` dropped `description/goal/reminder`** — set in the
   wizard, stored, but never returned; the edit card could not prefill them and
   `saveEdit` never sent them, so those fields were write-only, forever.
4. **No Escape-to-close** on the wizard (backdrop click + ✕ only).
5. **Mixed-language label** ("همراه accountability").

## Fixed (after)

- 3-step wizard (identity / schedule / goal+confirm); every field maps 1:1
  onto the server model; fake advanced controls and difficulty removed;
  `times_per_month` offered; Escape closes.
- **Submit footgun fixed:** the step-2 "بعدی" button was replaced in place by
  the step-3 submit button, and Chrome activated the replacement inside the
  same click gesture — the form submitted one step early (reproduced with
  event tracing: submitter = the new submit button, no second click). The
  primary button is now never `type=submit`; submission is an explicit click,
  Enter still submits via the form handler.
- Server: `GET /api/habits` returns `description/goal/reminder`; frontend
  `Habit` type extended; edit card gained the three fields and `saveEdit`
  PATCHes them (symmetric with create).
- Category intentionally stays client-side (no model field); noted in code.

## Verification

- `habitWizard.test.tsx` (5 tests) + edit-symmetry test → full frontend gate
  **218 tests / 24 files, lint, build** all green.
- Backend habit suite: **38 passed**.
- Live E2E against the running dev backend (`e2e-habit.mjs`): create via
  wizard → server roundtrip of description/goal/reminder → edit prefill + save
  → toggle complete → delete with confirm — all verified.

---

# Stage 3 — Focus: preserve and improve

## Audit findings

- **Sound engine: solid, kept as-is.** All nine ambience tracks have a
  browser-generated Web Audio graph (`buildGraph`), so ambience works with no
  asset files at all; the eight mp3s are a quality upgrade played when
  available. The service worker caches `mp3/ogg/wav` cache-first, so a track
  played once works offline afterwards. The empty `url` on the white-noise
  track is by design (generated-only), not a dead control. No change needed.
- **Timer face bug (Stage 1 P2, confirmed real).** `.timer-display` was a
  centered grid, which stacked `mm`, the colon and `ss` on three rows; a
  per-digit `max-width:42%` then re-broke a first flex attempt. The digits now
  live in one nowrap, LTR `.timer-digits` row ("25:00" reads as a clock in
  both directions), with the phase label stacked under it. Verified by
  screenshot at 1440 and 390.
- **No radio feature exists.** The brief listed "online radio" among Focus
  features to preserve; there is no stream player, endpoint or stream URL
  anywhere in the codebase. Adding one requires a licensed stream source —
  flagged as a product decision, not invented.
- Existing focus suites (state machine, draft persistence, review, intent)
  already cover save/review against mocked APIs and were left untouched.

## Verification

- New structural test in `focus.test.tsx` guards the single-row clock.
- Full gate: **219 tests / 24 files**, lint, build all green; focus suites
  (35 tests) pass.
