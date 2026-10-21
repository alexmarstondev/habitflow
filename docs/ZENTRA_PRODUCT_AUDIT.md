# ZENTRA Product Audit (Phase Zero)

Status: verified against the working tree at commit `aec86f9` (clean).
Method: read the actual code, ran both test suites, inspected the live API and
the rendered UI. Nothing below is inferred from a route or button existing.

---

## 0. Confirmed stack and infrastructure

### Frontend
- **Framework:** React `19.2`, TypeScript `~6.0`, Vite `8.2`.
- **Routing:** path-based, hand-rolled. `VIEW_BY_PATH` in `frontend/src/App.tsx`
  maps paths to views; login/welcome are hash-based. No React Router.
- **Styling:** hand-written CSS with token layers — `design-system.css`,
  `themes.css`, `os.css`, `ui.css`, `motion.css`, `App.css`. **Tailwind is not
  used** (no config, no `@tailwind`); `tailwind-merge`/`clsx` are only class
  helpers.
- **Charts:** `@visx/*` + `d3-shape` (not Recharts).
- **Animation:** `motion` + `animejs`; count-up via `@number-flow/react`.
- **Icons:** `lucide-react`.
- **Data:** `@tanstack/react-query` + `frontend/src/api.ts`.
- **Tests/lint:** Vitest `5` + Testing Library; ESLint `10`. Scripts:
  `test`, `lint`, `build` (`tsc -b && vite build`).

### Backend
- **Framework:** FastAPI `0.141`, Uvicorn `0.52`.
- **Bot:** `python-telegram-bot[job-queue] 22.8` (polling).
- **Dates:** `jdatetime`, `tzdata`; schedule timezone Asia/Tehran.
- **Database:** **none.** There is no SQLAlchemy, psycopg, SQLite, Redis or
  Mongo. Persistence is a single JSON file, `habitflow_data.json` (path from
  `HABITFLOW_DATA_DIR`), with atomic temp-file + `os.replace`, an `RLock`,
  timestamped backups and additive migrations. This is the authoritative answer
  to "which database": a **JSON file store**, single-replica only.
- **Auth:** Telegram `initData` HMAC-SHA256 against `BOT_TOKEN`; a session
  cookie backed by an **in-memory** store (lost on process restart);
  email/password with PBKDF2-HMAC-SHA256 (260k iterations, per-user salt);
  Google OAuth only when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set;
  `test-login` only when `DEBUG=true`.

### Android / mobile
- **No Android, iOS or Capacitor wrapper exists.** No `android/`, `capacitor.config.*`,
  `AndroidManifest.xml`, Gradle project or native dependency. The spec's Android
  section is therefore a from-scratch integration, not a redesign.

### Push / offline
- **No push notifications**, service worker or Workbox. There is no device-token
  handling. Notifications in the product are in-app records only.

### Tests and CI
- Frontend: **208 passed / 23 files**.
- Backend: **493 passed**.
- CI `.github/workflows/deploy.yml` is **verify-only** (install, build, lint,
  echo). It states Railway deploys from the connected GitHub source.
- `gh secret list` and `gh variable list` are empty.

### Deployment
- `Dockerfile` + `railway.toml` (`python -m backend.production`, pre-deploy
  `python -m backend.bootstrap_data`).
- Railway CLI is installed but its OAuth session is expired (`403`), no
  `RAILWAY_TOKEN` is set, and no project/service is linked here.

### Git
- Clean tree at `aec86f9`, in sync with `origin/main`.

---

## 1. Routes (actual, from `VIEW_BY_PATH`)

`/` dashboard, `/habits`, `/activity`, `/leaderboard`, `/analytics`,
`/checklist`, `/focus`, `/challenges`, `/achievements`, `/connections`,
`/groups`, `/calendar`, `/progress`, `/landing`, `/calories`, `/profile`,
`/settings`, `/appearance`, `/admin`. Login/welcome via `#login` / `#welcome`.

---

## A. Verified existing functionality

- Habit CRUD with **real recurrence**: daily, weekdays, X/week, X/month,
  interval (`backend/domain/schedules.py`, `habit_streaks.py`); bot conversation
  collects it (`ADD_HABIT_SCHEDULE` state).
- Schedule-aware streaks (current vs best, monotonic best) and XP ledger with
  `context_key` dedupe.
- Focus sessions with **server-side lifecycle**: create, active, pause, resume,
  abandon, complete, test-result (`/api/focus/sessions*`); planned vs actual,
  quality, notes, reminders, analytics.
- Achievements, levels, XP, leaderboards (today/week/month/all-time), groups,
  challenges, calendar/history, nutrition/calories.
- Telegram initData validation, email auth, Google OAuth (conditional), guest,
  account linking (`services/telegram_linking.py`, tested).
- 18 themes via `data-theme` + CSS variables; all verified accent-matched.
- Admin console with env-driven roles; non-admin 403, anonymous 401. Reachable
  in DEBUG via `DEBUG_ADMIN_IDS` (inert in production).
- Atomic JSON persistence, backups, corruption quarantine, migrations,
  `/api/persistence/status`.
- Auth/admin/session/permissions/persistence/focus/groups/scheduler covered by
  493 backend tests.

## B. Existing functionality that is broken or visually wrong (verified)

- **Home hero illustration is effectively invisible.** `welcome-mountains.svg`
  is mounted in `.home-header` but masked/faded so heavily that the rendered
  Home shows only a dark gradient. The reference's defining visual is missing.
- **Home composition diverges from the reference**: one large "Today" card plus
  four circular tiles, instead of the reference's ring-metric row + mission card
  + progression path.
- **Focus composition diverges**: a large soundscape panel dominates; the
  reference is a centered timer with a compact sound strip.
- **No Android shell** despite the brief requiring an Android-app feel.
- **Populated-data states unverified**: the test account is near-empty, so
  leaderboard/groups/challenges/charts render empty states. Nothing was faked.

## C. Missing functionality

- Android/Capacitor wrapper, safe areas, splash/icon, back-button handling,
  deep links, push notification permissions.
- Push notifications / service worker / device tokens.
- Email verification and password reset endpoints and UI.
- Daily-quest model and a vertical progression path backed by real data.
- Populated demo/seed data for visual QA of filled states.

## D. Requires external credentials or product decisions

- Production deploy (Railway token/login; nothing configured).
- Live-device Telegram login (needs a real Telegram client + bot).
- Google OAuth end-to-end (needs client id/secret).
- Email delivery for verification/reset (needs an SMTP/provider decision).
- Android packaging/signing (keystore, Play Console).
- Cosmic photo licence confirmation.

## E. Recommended implementation order

1. **Home daily-progression experience** (hero, real XP/streak, daily quests
   derived from real rules, habit list, weekly consistency).
2. **Focus composition** to match the centered-timer reference, preserving all
   session/audio logic.
3. **Mobile-first shell** (bottom nav, safe areas) as the base for Android.
4. **Android wrapper** (Capacitor) with splash/icon/back-button/deep links.
5. **Route-by-route polish** against the reference, with real data only.
6. **Systematic responsive pass** at 1440/1024/768/390/360.
7. **Full regression + docs**, then explicit blockers.

## F. Home-composition brief vs. this product (scope correction)

The Home-composition brief describes an **editorial publication homepage**
(featured articles, category navigation, recent articles, publication masthead).
This product has **no article, category or publication model anywhere** in the
data store or API — `docs/ZENTRA_VISUAL_ASSET_AUDIT.md` already recorded the
same mismatch for the asset brief. The brief's intent was mapped onto the real
product, inventing nothing:

| Brief's term            | Real counterpart on Home                                            |
| ----------------------- | -------------------------------------------------------------------- |
| Hero / masthead         | Personal welcome header with the mountain artwork, real greeting, day |
| Featured content        | The "Today" hero (ring, completion, XP, today's real items)          |
| Category navigation     | The four quick-action shortcuts (focus/habits/checklist/calories)    |
| Recent articles         | Recent activity feed (real events only)                              |

No article or "publication" content was added, and none exists to reuse.
