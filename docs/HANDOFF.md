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
7. **Profile save fixed** (user report «اضافه کردن پروفایل شکسته»): `PATCH /api/me` rejected the app's *own* `/api/avatar/{id}` proxy URL (the edit form echoes what GET serves) with 422 «آدرس تصویر باید با https شروع شود» — so **every** profile save failed for Telegram-photo users, name edits included. Fix: `proxy_echo` accepted + raw Telegram `photo_url` kept (storing the proxy path would break the resolver); `DELETE /api/profile/avatar` now pops `photo_url` too (was a no-op for Telegram photos — /api/me re-served it immediately); dead never-visible `saved` message removed from Profile.tsx. 3 new backend tests in `test_avatar_proxy.py` (**548 passed**).
8. **Add-habit wizard redesigned** (user: «new habit part still sucks» + confirmed "remove category grid"): 1180px spec-sheet → **560px single-column quick add** — name (weighty), rhythm as **names-only chips** (hints dropped), icon+color row, goal, description/reminder behind «جزئیات بیشتر», one-line live strip. Category grid/custom-category/preview-card/insights rail all removed from the wizard (categories remain editable in the edit card; `HabitWizardValue` keeps the 9-key shape, `category:'custom'` default — test contract untouched, `habitWizard.test.tsx` setup only). Two latent bugs found by QA and fixed: **mobile FAB was dead everywhere** (`.mobile-only{display:flex}` 0,1,0 lost to `.btn.mobile-only{display:none}` 0,2,0 in the ≤900px media query — `os.css`), and it then collided with the persistent radio bar (FAB z:40 sat inside the bar's 78→136px band — `motion.css` now clears 78+58+14). Also `.color-opt`/`.icon-opt` got `min-height:0;padding:0`: the global `button` rule (40px/8px 12px) was stretching 24px swatches into ovals and forcing the row to wrap. QA: 560×774, `8 بار در ماه` ×2, weekday gate, disclosure, real submit, Escape, FAB visible+tappable on 390px.
9. **Progress page calmed** (user: «خیلیییی زیادی و سرگیچه‌آور»): 8 tabs → **4** — نمای کلی / تاریخچه / XP و سطوح / تحلیل. Cut فوکوس/مطالعه/تغذیه tabs (duplicates: FocusPage owns «تمام تاریخچه», CaloriesPage owns meals) and استمرار (was already the overview chart's default metric); `getNutritionDay` fetch dropped (6 → 5 requests). Overview lost its 25-row history wall — now one calm column; history lives in the dedicated تاریخچه sheet (RECORD header + «N روز ثبت‌شده» + full-width list + own empty-state CTA). XP keeps its event list beside the chart via `.has-side`, gated on `history.length > 0` so an empty XP account gets no 300px dead track. تحلیل tab still embeds AnalyticsPage (nav.ts:28 documents it as the analytics door; AnalyticsPage's inner tabs cover فوکوس/مطالعه/تغذیه trends — nothing orphaned). Both test contracts untouched: `trendNarrative` source guards + narrative-before-stat-row ordering, `تکمیل عادت‌ها` = `100%` statblock on mount. QA: 4 tabs, history sheet, XP side panel, analytics embed, switcher, mobile 390px. Known nit (pre-existing, not a regression): XP list shows raw backend reason keys like `achievement.first_step` — no frontend reason translator exists yet.
10. **Settings real controls** (user: «کنترل واقعی نیست، فقط لینکه»): main تنظیمات now renders the **appearance gallery on-page** (18 themes + motion/sound/density switches — each view renders the card exactly once, `/appearance` route unchanged with its own header), the account card gained an **inline display-name editor** (ویرایش → input → ذخیره via `PATCH /api/me`; echoes all three identity fields because `update_me` is *not* partial — an omitted `photo_url`/`avatar_icon` pops the stored avatar), and the inert **حریم خصوصی** card + «امنیت و اتصال‌ها» prose card were deleted (no fake controls). Jump chips: حساب/ظاهر/اعلان‌ها/داده‌ها/اتصال‌ها/درباره. `ShieldCheck` import dropped; new `.settings-name-*` CSS in `Profile.css` (0 hex kept). QA: chips, gallery on main, theme pick persists, name save round-trips via API (`نام تازه من`), avatar untouched, `/appearance` route intact, mobile 390px.
11. **Home mobile hero gaps** (user: «hero has big empty gaps (progress card)»): root cause at 390px — the ≤620px rule `justify-items: start` on `.hero-top` **shrink-wrapped `.hero-copy` to max-content (131px of a 304px column)**, so every label/bar hugged one edge and half the card was void (Playwright box probe: `w:131`). Fix: drop `justify-items` (ring keeps its own `justify-self:center`) → copy fills 304px; `.hero-stats` went `repeat(2,…)` → `repeat(auto-fit, minmax(140px,1fr))` so one statblock takes the full row instead of half (4 stats still land 2×2 — the nth-child border rules assume 2 cols). Both edits live inside `@media (max-width:620px)`; desktop untouched. QA: box probe (`w:304`, stats `304px 0px` collapsed track), 390px screenshots scroll 0 + 350.
12. **Habits entry pass** (round-1 complaint, mobile): the view showed three add affordances at once — global topbar `+`, a full-width red «عادت جدید» slab (`os.css:576` makes every `.page-header .btn` full-width ≤900px), and the FAB. The header button now carries `.habits-add` and hides at ≤900px (`.page-header .btn.habits-add{display:none}` in `Habits.css` — specificity beats the os.css rule regardless of sheet order); desktop keeps its compact header button (no FAB above the breakpoint), mobile keeps FAB + topbar + the in-card empty-state CTA. QA: 390px + 1440px screenshots.
13. **Reminders that actually fire** (user pick): three real gaps closed. (a) **Root cause**: `App.tsx addHabit` (the FAB/topbar wizard path) called `createHabit` without `extra` — description, goal AND **reminder were silently discarded** for every habit made through the primary entry; now passed through like Habits.tsx does. (b) **Permission was buried in Settings** — `askReminderPermission()` in `notify.ts`, called from `createHabit`/`updateHabit` (api.ts choke point, covers all paths): prompts only while `default`, only for a real `HH:MM`, fire-and-forget, dispatches `zentra:permission` on a grant. (c) **No delivery without permission** — `useReminders` now ticks regardless of grant: granted → system notification, otherwise → `zentra:reminder` CustomEvent → App renders a dismissible `.reminder-banner` (error-banner pattern, vars only, 0 hex; persists until dismissed — the once-a-day key means an auto-hiding ping would be lost forever). Settings' denied/unsupported copy already promised «اعلان‌های درون‌برنامه‌ای» — now it's true. Dedupe/completed/due-today rules untouched. Tests: +3 (prompt gating, never-re-ask, in-app dispatch) → **268**. QA: asked-at-save=1 (headless reports `denied` by default — harness forces `default`), topbar path stores `17:44` (extra fix), banner text/dismiss/dedupe all pass.
14. **Import / restore data** (user pick): `POST /api/account/import` (api.py, next to export) restores only `habits`/`days`/`streaks` into the **session's own** account. The file is untrusted: the `user_id` inside it is ignored, identity/security fields (display name, `email_auth`, password, admin flags) are never copied from it, shape is validated (400 + Persian detail), and the load-time normalizer repairs per-record details; an `account.restored` audit row is written. UI: «بازیابی از فایل خروجی» row in Settings → داده‌ها (hidden native file input with `aria-label` — `uiInvariants` enforces names on raw inputs), two-step confirm reusing `.delete-confirm` (لغو never sends), success toast → `zentra:restored` → App `load()` (views refetch on remount; no page reload). **Bonus root-cause fix**: Settings' only `<Toast>` rendered *inside* the connections section — any flash was invisible to a caller passing a `section` prop (the notifications permission flow, for one); hoisted to top level. Tests: +4 backend (round-trip, non-export→400 leaves data untouched, crafted file can't touch identity/other users, guest 403) +5 frontend (`settingsData.test.tsx`) → **273**/**552**. QA (14 assertions): old habit replaced, imported present, reminder `08:00` round-trips, bogus `user_id` ignored (source intact), `display_name` untouched, toast «۲ عادت و ۱ روز», cancel sends nothing; screenshots of confirm box + toast.

Earlier (same month, all pushed): friends feature (`87ac86b`, `c6607ce`), Google login UX `d415d84`, frameless window `d9de329`, home wide `44de569`, appearance header `c85720a`, settings jump nav `ba2e2fa`, focus card `7c92c95`, checklist quick-add `b16b698`.

## The user's current asks (in progress)

User's 2026-12-09 second feedback round (4 complaints):

1. ~~Profile adding broken~~ — **done** (shipped #7).
2. ~~Add-habit wizard redesign~~ — **done** (shipped #8): category grid removed from wizard (user's pick), names-only rhythm chips, disclosure for details, FAB un-dead + radio-bar collision fixed.
3. ~~Progress page too much/dizzying~~ — **done** (shipped #9): 8 → 4 tabs, overview history wall moved to the dedicated تاریخچه sheet, duplicate focus/nutrition tabs cut (their pages own the data), analytics stays behind its documented door.
4. ~~Settings has no real controls, mostly links~~ — **done** (shipped #10): appearance gallery + switches on the main page, inline display-name edit, inert privacy/security cards removed.
5. ~~Home page polish, especially mobile~~ — **done** (shipped #11): the hero void was `justify-items:start` shrink-wrapping `.hero-copy` to 131px of 304px at ≤620px; now full-width bars/stats, auto-fit statblocks.
6. ~~Habits page entry/layout pass~~ — **done** (shipped #12): mobile header slab hidden ≤900px (FAB + topbar + in-card CTA remain); desktop keeps the compact button.
7. **Missing-features list** — user picked (2026-12-09): **Reminders** (done, shipped #13) + **Import/restore data** (done, shipped #14). Backlog: 2FA, autostart, Ctrl+Shift+Z, media keys, offline queue, i18n, Android widget, CSV import.

## Alpha readiness audit (2026-12-10, branch `chore/alpha-readiness-audit`, PR #4)

Full alpha-readiness execution per the user's mission brief — work happens on
the audit branch, **never pushed to `main` directly**, nothing deployed,
no release published.

1. **P0 persistence hardening**: new `backend/tests/test_persistence_safety.py`
   (8 tests: stale `.tmp` from a killed process, corrupted store quarantined +
   refuses to start, missing store in an initialized dir, `/data` empty-dir
   init refusal, backup = previous version, 8-thread concurrent saves,
   recovery round-trip + overwrite refusal). It caught **two real bugs in
   `backend/recovery_tool.py`** (the documented restore tool had never been
   tested): reversed `hardlink_to` arguments (recovery could never run —
   always `FileNotFoundError`) and `os.fsync` on a read-only handle (EBADF on
   Windows). Both fixed → backend **560** tests.
2. **`docs/RAILWAY_PERSISTENCE_RUNBOOK.md`**: exact backup → verify → attach
   volume → restore → verify → rollback procedure. Prepared only — **not
   executed** (production changes need the user).
3. **Release workflow blockers fixed** (`.github/workflows/release.yml`):
   PyInstaller's documented exit-1 no longer kills the job (own verification
   step is the hard gate), and `gh release create` is now gated to tag pushes
   or a manual run checked out on `main` — a feature branch can build artifacts
   but can never mint a release.
4. **Security scrub + desktop hardening**: real personal identifiers removed
   from the public repo (Telegram ids/email in `DEPLOYMENT.md`, partial bot
   token in HANDOFF, and the hardcoded `1538326285` fallback in
   `frontend/src/lib/telegram.ts` — plus the dead `config/user.ts` that only
   re-exported it; proven unreferenced). `desktop/main.js`: `shell.openExternal`
   is now scheme-allowlisted (http/https/mailto) and the main window gets a
   `will-navigate` guard so it can never leave `127.0.0.1`. Gates green after.

**Audit findings recorded but NOT yet fixed (next agent, this branch):**

- *Frontend P0s* (from the flows audit): (1) Dashboard shows an infinite
  skeleton when `/api/dashboard` fails for a web session (error banner clears
  without retrying; the retry screen only renders for Telegram-inside) —
  `App.tsx` load failure path; (2) Home goes stale after mutations made in
  Habits/Checklist (App's `dashboard` state only reloads on auth/date/restore,
  never on view change) — needs an `onDashboardChanged` → `load()` seam;
  (3) notification panel stuck on «در حال بارگذاری…» forever if the fetch
  fails (`CommandCenter.tsx` `.catch(() => undefined)`); (4) unread badge
  desyncs after «خواندن همه» (App `unread` and panel `notes` are separate
  sources; a third unused source exists on the overview response).
- *Backend security audit*: incomplete — the explore agent hit its usage
  quota. Re-run it (endpoint inventory, cross-user access, rate-limit gaps,
  timezone/streak handling) before claiming P1 backend done.
- *Android*: `WRITE_EXTERNAL_STORAGE` (maxSdkVersion 28) missing →
  `DownloadManager` throws on API 24–28; `autoVerify` deep link can never
  verify (no `assetlinks.json`); untracked widget files won't compile
  (`@color/zentra_muted` undefined), have no `<receiver>` and no bridge —
  do not commit them as-is.
- *CI*: no secret/dependency scanning yet (dependabot + gitleaks planned);
  CI runs only for PRs targeting `main` (feature-branch pushes get no run).
- *Docs*: QA_MATRIX claims 262/512 tests and a 404 production host;
  AI_STATE header is days stale; KNOWN_ISSUES says Goals/Weekly Review are
  unimplemented though `/api/goals` + `/api/weekly-review` exist. Reconcile
  with real counts (273/560) in one pass.

## Evolution home mission (2026-12-11, NEW — active)

User mission: rebuild Home as **«ZENTRA — Your Evolution»** — a cinematic,
atmospheric 3D scene (real rigged human character, evolving environment
driven by real progress) instead of a dashboard. Branch
**`feat/zentra-evolution-home`** (cut from `main`), R3F/Three/Drei lazy-loaded,
GLB loaded locally with licence docs, WebGL + reduced-motion fallbacks,
existing features/nav/tests preserved, no backend migration. Alpha-readiness
work above is parked on this audit branch; the Evolution work does not build
on it. See `docs/EVOLUTION_HOME.md` when it lands.

## Queue (next, in order)

- **PWA** (manifest + service worker + icons) → **Capacitor APK** (user chose «هر دو»: PWA first) — includes the untracked `android/` widget files → desktop polish → **`v0.1.0-alpha.2` full public release (APPROVED)**: GitHub Releases + download link on the site. Never claim code signing.
- Railway volume attach (blocked, see below).

## Blocked — needs the user

- **Railway volume attach** (the root cause of data/login loss on updates: `production.py` re-seeds `/data` from the image every deploy when no volume is attached). `railway login` timed out 3× — needs the user to click Authorize promptly on the next relaunch. Then attach a volume at `/data` and verify persistence across a deploy. **Exact procedure (backup → verify → attach → restore → verify → rollback): `docs/RAILWAY_PERSISTENCE_RUNBOOK.md` — written 2026-12-10, deliberately NOT executed (needs the user).**
- **Google login** completion needs the user's 2FA approval (security key number 42, Redmi Note 11 Pro).
- **Telegram end-to-end**: the prod bot token stored in Railway is invalid (rotated/revoked) — needs a fresh token from BotFather, entered only in Railway variables.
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

- Frontend: `npm run lint` → `npm run build` → `npx vitest run --testTimeout=30000 --maxWorkers=2` (**273** tests).
- Backend: `python -m pytest backend/tests --basetemp=<fresh dir>` (**560** tests).
- Hex budgets (enforced by `frontend/src/test/designSystem.test.ts`): CSS `App.css:4`, `themes.css:823`, `themes.atmosphere.css:19`, `views/Dashboard.css:8`, `ui.css:5`, `views/Profile.css:2` (+ any file listed there). TS: `App.tsx:2`, `LoginView.tsx:4`, HabitWizard 8, habitCategories 6, habitIcons 12, telegram 1, theme 72, ActivityPage 5 — **every other file must be 0 hex**. New UI must not use emoji-as-icon, native select/date/checkbox, or bare-dash stats.

## Known flakes / quirks

- `focusRedesign.test.tsx` "computes the review exactly" intermittently fails in a full-suite run — do not weaken it.
- PyInstaller exits 1 after "Build complete!" — the artifact check (not the exit code) is the gate.
- `telegram.org/js/telegram-web-app.js` times out in this network; the app handles it via a 20×120ms poll → `outside`. Relevant for the Iran self-host audit.

## Release state

- `v0.1.0-alpha.1` **published**: https://github.com/alexmarstondev/habitflow/releases/tag/v0.1.0-alpha.1 — installer SHA-256 `a3a4abcbeef92757f67ad5f9fb564137d853dc23a4678c78374ed22cd1`. Site link already points there (user-verified).
- `v0.1.0-alpha.2` **approved, not yet cut** (queue above).
- Mechanics: `docs/RELEASE.md`; QA status: `docs/QA_MATRIX.md`; deep history: `docs/AI_STATE.md`; defects: `docs/KNOWN_ISSUES.md`.
