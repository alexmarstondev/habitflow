# HANDOFF — ZENTRA (habitflow)

> The single state file for whoever works on this repo next. Read it before you touch anything; update it in the same step you push, so it never lies. The rules (push-after-step, gates, release approval) live in `AGENTS.md`. Last updated: 2026-12-09, HEAD `db31b62`.

## What this is

ZENTRA — a habit / focus / checklist / nutrition app. React + Vite + TS (RTL Persian, English numerals) frontend, FastAPI backend (JSON-file store in `/data` in prod), Electron shell for the Windows installer, Telegram bot. Alpha stage.

## Git

- Branch `main`, pushed after every step. Remote `https://github.com/arshamsarlak-web/habitflow.git` (redirects to **`alexmarstondev/habitflow`** — the user renamed the GitHub account; `gh` CLI authed as `arshamsarlak-web`).
- Public repo. Railway auto-deploys `main`.

## Shipped this batch (2026-12-09, in order)

1. `ebbd9f2` **Loading screen** — BrandMark 116 + breathing aura + orbiting dashed ring + wordmark; dead aperture/grid CSS deleted; `LazyLogin` fallback uses `<LoadingScreen label="زنترا" />`.
2. `60628e8` **Phone + SMS sign-in** — `backend/services/phone_auth.py` (E.164 `+98` normalize, 5-digit OTP, 5-min TTL, single-use, burn after 5 wrong, SHA-256 only, 60s resend cooldown, providers kavenegar/smsir/debug gated by `enabled()`), endpoints `/api/auth/phone/request|verify`, `modes.phone` flag, `LoginView` two-step phone form. 11 backend tests. No real sending until `SMS_PROVIDER`+`SMS_API_KEY` env vars are set.
3. `aee6fd7` **Telegram mentions** — LoginView footnote (bot reach, conditional on `telegram_bot`) + channel link `https://t.me/zentra_project`.
4. `c854b78` **Scroll-to-top fix** — `App.tsx` `lastViewRef` + effect on `[view]` with `behavior:'instant'` (ref-guarded to skip first mount so refresh keeps restored position). Verified mobile 700 → 0.
5. `db31b62` **Radio proxy** — backend `GET /api/radio/stream/{station}` (StreamingResponse passthrough of `https://ice1.somafm.com/{id}-128-mp3`, allowlist `RADIO_STATIONS`, helper fns `_radio_open_stream`/`_radio_fetch_songs` monkeypatched in tests) + `GET /api/radio/nowplaying/{station}` (`https://somafm.com/songs/{id}.json`); frontend `apiUrl()` exported from api.ts, `lib/radio.ts` now same-origin only. 8 backend tests, 2 frontend tests updated. Verified end-to-end: stream plays (readyState 4), now-playing shows real track.
6. **Sidebar redesign** — `NAV_SECTIONS` cut 16 → **9 doors** (پیگیری 5 + پیشرفت + دوستان + رقابت و افتخار + تنظیمات). Where the 7 delisted views went: profile → identity block (lights up for `/profile`), ظاهر/اتصال‌ها → Settings + ⌘K (navOwner maps them → تنظیمات), activity/calendar/leaderboard/groups → ⌘K palette entries in CommandCenter (the `open-activity` pattern). `MOBILE_NAV` deliberately unchanged (bottom bar is a different surface, still 5 + بیشتر). Collapse button = seam pill (anchored to `.sidebar`, vertically centred, half over the edge, min-height/padding neutralised against the generic `button` rule) — and `.sidebar{z-index:5}` because sticky = own stacking context and DOM-later `.os-content` was painting over it (hover test caught it). Identity gets `.is-active` for `/profile`.

Earlier (same month, all pushed): friends feature (`87ac86b`, `c6607ce`), Google login UX `d415d84`, frameless window `d9de329`, home wide `44de569`, appearance header `c85720a`, settings jump nav `ba2e2fa`, focus card `7c92c95`, checklist quick-add `b16b698`.

## The user's current asks (in progress)

1. **"Add habit" section** (user picked all 3 options, not started): one-screen quick add (name + icon + rhythm up top, advanced behind «بیشتر»), restyle the entry button/section, and a full Habits-page layout pass. Files: `views/Habits.tsx` (637 ln), `components/HabitWizard/HabitWizard.tsx` (+ `.css`, budget 8 hex), add buttons in `App.tsx:683,727`.
2. **Home page polish**, especially mobile: at 390px the hero has big empty gaps (progress card) — see `m_home.png` in the temp QA folder; `Dashboard.css` hero rules + `@media (max-width: 620px)`.
3. **Missing-features list** — delivered to the user 2026-12-09 (import/restore of export, global shortcut, autostart, media keys, reminders, offline queue, 2FA, CSV import, i18n, Android widget). Awaiting their pick of what to build next.

## Queue (next, in order)

- Add-habit section (all 3 options confirmed) → Home polish (user-driven).
- Missing-feature list → user picks → build.
- **PWA** (manifest + service worker + icons) → **Capacitor APK** (user chose «هر دو»: PWA first, then APK).
- Desktop polish → **`v0.1.0-alpha.2` full public release (APPROVED)**: GitHub Releases + download link on the site. Never claim code signing.
- Railway volume attach (blocked, see below).

## Blocked — needs the user

- **Railway volume attach** (the root cause of data/login loss on updates: `production.py` re-seeds `/data` from the image every deploy when no volume is attached). `railway login` timed out 3× — needs the user to click Authorize promptly on the next relaunch. Then attach a volume at `/data` and verify persistence across a deploy.
- **Google login** completion needs the user's 2FA approval (security key number 42, Redmi Note 11 Pro).
- **Telegram end-to-end**: prod bot token `8303087285:...` is invalid — needs a new token from BotFather.
- **SMS real sending**: provider key later (structure is ready and env-gated).
- **websearch quota** dead (HTTP 402); **code signing** not configured (SmartScreen warning documented in `KNOWN_ISSUES.md` / `INSTALL.md`).

## Local dev + QA environment

- **`serve_local.py`** (`C:\Users\Arsham\AppData\Local\Temp\opencode\`) — background, port **4173**, serves `frontend/dist` (prod build; dev server only has a test-login form) and proxies `/api` → `:8000`; it streams chunk-by-chunk (radio needs that — it used to buffer whole responses and the endless stream never arrived).
- **uvicorn** — background, port **8000**, `HABITFLOW_DATA_DIR=C:\Users\Arsham\AppData\Local\Temp\opencode\zdata` (20 local test users).
- **QA scripts** (Playwright, `playwright-core` from frontend node_modules; Chromium at `C:\Users\Arsham\AppData\Local\ms-playwright`): `mobile_nav.mjs`, `nav_scroll.mjs`, `loader_shot.mjs`, `enter_debug.mjs`, `debug_load.mjs`, `dom_info.mjs`, `radio_ui.mjs`, `m_home.mjs`, `radio_smoke.py`.
- **QA flow**: 1440px landing → `.lh-cta--ghost:visible` (use `.first()` — 3 matches at desktop) → `.signin-card` → `.guest-btn` → `.sidebar`/`.bottom-nav` → `.onboard-skip`. Telegram detection adds ~2.4s before sign-in renders — `waitForSelector`, never fixed sleeps.
- **Browser tabs**: localhost QA `tab_2d1ef433-117f-427b-bb00-31588c6f4b06`; production `tab_ee8cc72c-50b0-488d-b0d8-7b6e031d17de`; Google 2FA `tab_a91b6ac7-0952-4040-8138-37d4ab8d9ba1`.
- **Local `/api/auth/modes`** returns `{"telegram":true,"google":false,"email":true,"telegram_bot":true,"phone":false}` — google/phone are env-gated, so they show as off locally.

## Gates (exact commands)

- Frontend: `npm run lint` → `npm run build` → `npx vitest run --testTimeout=30000 --maxWorkers=2` (**265** tests).
- Backend: `python -m pytest backend/tests --basetemp=<fresh dir>` (**545** tests).
- Hex budgets (enforced by `frontend/src/test/designSystem.test.ts`): CSS `App.css:4`, `themes.css:823`, `themes.atmosphere.css:19`, `views/Dashboard.css:8`, `ui.css:5`, `views/Profile.css:2` (+ any file listed there). TS: `App.tsx:2`, `LoginView.tsx:4`, HabitWizard 8, habitCategories 6, habitIcons 12, telegram 1, theme 72, ActivityPage 5 — **every other file must be 0 hex**. New UI must not use emoji-as-icon, native select/date/checkbox, or bare-dash stats.

## Known flakes / quirks

- `focusRedesign.test.tsx` "computes the review exactly" intermittently fails in a full-suite run — do not weaken it.
- PyInstaller exits 1 after "Build complete!" — the artifact check (not the exit code) is the gate.
- `telegram.org/js/telegram-web-app.js` times out in this network; the app handles it via a 20×120ms poll → `outside`. Relevant for the Iran self-host audit.

## Release state

- `v0.1.0-alpha.1` **published**: https://github.com/alexmarstondev/habitflow/releases/tag/v0.1.0-alpha.1 — installer SHA-256 `a3a4abcbeef92757f67ad5f9fb564137d853dc23a4678c78374ed22cd1`. Site link already points there (user-verified).
- `v0.1.0-alpha.2` **approved, not yet cut** (queue above).
- Mechanics: `docs/RELEASE.md`; QA status: `docs/QA_MATRIX.md`; deep history: `docs/AI_STATE.md`; defects: `docs/KNOWN_ISSUES.md`.
