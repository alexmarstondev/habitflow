# HabitFlow production deployment

## Railway

The single Railway service uses the repository `Dockerfile`:

1. Push this repository to GitHub.
2. Connect the repository to one Railway project and one service.
3. Add one Railway Volume mounted at `/data`.
4. Generate the Railway public domain and use it as `WEBAPP_URL`.
5. Deploy the service. Your local PC is not required afterward.

- Docker build: Node 22 builds `frontend/dist`; Python 3.12 runs the final image.
- Start: `python -m backend.production`

### Automated deploys (GitHub Actions)

`.github/workflows/deploy.yml` deploys every push to `main` (and on demand via
*Run workflow*) with the Railway CLI, using the repository's `Dockerfile`. GitHub runners are not
subject to local network blocks, so this path works even when a developer machine cannot reach
`api.railway.app`.

Repository configuration (Settings > Secrets and variables > Actions):

| Kind | Name | Value |
|---|---|---|
| Secret | `RAILWAY_TOKEN` | Account Settings > Tokens > create a token |
| Variable | `RAILWAY_PROJECT_ID` | Project id (dashboard URL or `railway status`) |
| Variable | `RAILWAY_SERVICE` | Service that runs the web app |
| Variable | `RAILWAY_ENVIRONMENT` | `production` |

The workflow fails fast with a `::error::` annotation when any of them is missing, and uses
`railway up --detach --yes` so it never blocks on a prompt. One replica only. Service variables
(`BOT_TOKEN`, `WEBAPP_URL`, admin ids, `HABITFLOW_DATA_DIR`, …) stay in Railway; the Volume at
`/data` must stay attached — neither is managed by CI.

Railway supplies `PORT` automatically. The production server binds to `0.0.0.0`, serves `frontend/dist`, and runs the existing bot polling application exactly once.

Set these Railway variables:

```text
BOT_TOKEN=<secret>
WEBAPP_URL=https://<railway-domain>
VITE_TELEGRAM_BOT_USERNAME=<bot-username-without-@>

# --- Admin access (roles resolve from env ONLY; never hardcode ids) ---
SUPER_ADMIN_IDS=<your-telegram-user-id>
# email accounts that hold super_admin without a linked Telegram id
# (comma-separated, matched case-insensitively):
SUPER_ADMIN_EMAILS=<your-login-email>
# legacy single-id variables are also honoured as super admins:
ADMIN_ID=
ADMIN_CHAT_ID=
# additional (non-super) admins / moderators:
ADMIN_SECONDARY_IDS=
MODERATOR_IDS=

# --- Admin reports: every report is delivered to ALL destinations ---
ADMIN_REPORT_DESTINATIONS=<telegram-user-id>,<telegram-chat-id>
# legacy single destination still works as a fallback:
ADMIN_REPORT_CHAT_ID=

DEBUG=false
HABITFLOW_DATA_DIR=/data
REMINDER_HOUR=20
REMINDER_MINUTE=0
FINALIZATION_HOUR=23
FINALIZATION_MINUTE=55
USER_TIMEZONE=Asia/Tehran
```

`CORS_ORIGINS` is only needed when a separate development origin calls the API. Production uses the same origin.

## Admin Control Center & email auth

- The web Admin Control Center appears in the sidebar only for users whose Telegram id resolves to a role via `SUPER_ADMIN_IDS` / `ADMIN_SECONDARY_IDS` / `MODERATOR_IDS`, or whose email account is listed in `SUPER_ADMIN_EMAILS` (no Telegram link required). Roles: **super_admin** (everything incl. global feature switches + test reports), **admin** (group + settings management, retries), **moderator** (read-only overview).
- Per-group feature toggles (check-in, summary, leaderboard, XP, penalties, welcome…) override global switches; clearing an override inherits again. Every change lands in the Audit Log.
- Admin reports are multi-destination: each destination keeps its own delivery state (`sent/failed/pending/exhausted`, attempts, error). One failing destination never blocks others; FloodWait is honoured; resends target only non-delivered destinations so no duplicates are produced.
- Email authentication is independent of Telegram: `/api/auth/register` + `/api/auth/email-login` with PBKDF2-SHA256 hashing, per-IP sliding-window rate limiting, and duplicate-account prevention. Telegram users can attach an email+password to their existing account (Settings → اتصال حساب‌ها), and email users can link their Telegram account through a short-lived code generated inside the authenticated MiniApp (`/api/account/links/code` → merge preview → confirm). Merges are audited and leave a recoverable tombstone instead of deleting anything.
- On startup the bot registers a persistent WebApp menu button (“🚀 باز کردن HabitFlow”) via `setChatMenuButton` plus the command list — no manual BotFather step required for the menu entry.

Attach one Railway Volume mounted at `/data`; this is required to retain JSON data across replacement deployments. The app also keeps `habitflow_data.backup.json` on that volume before replacing the main file. The exact backup → attach → restore → verify → rollback sequence is documented in `docs/RAILWAY_PERSISTENCE_RUNBOOK.md` (prepared, not executed).
Keep the service at one replica. Multiple replicas would cause Telegram polling conflicts.

`HABITFLOW_ALLOW_NEW_DATA` defaults to `false` for `/data`. Set it to `true` only for an explicitly approved first initialization of a genuinely new empty volume, then remove it. A missing data file, an initialized volume, or an unexpected path change fails startup instead of creating an empty production store.

At startup, the application resolves `HABITFLOW_DATA_DIR` and logs only its path, file existence, file size, and parsed user count. A missing `habitflow_data.json` in an initialized or non-empty directory is a fatal startup error; it is never replaced with an empty structure. A genuinely new empty directory may initialize once and receives a marker file. Every write keeps the fixed backup and creates a timestamped backup in the same persistent directory.

Before deploying a storage-related change, verify the Railway Volume is still attached to `/data` and inspect `/api/status`. A healthy HTTP response does not prove the volume contains the expected users; recovery must be performed from the volume or a verified backup, never from a Git-tracked runtime file.

## Group accountability & gamification

Groups activate automatically when the bot is added to a Telegram group. **Participation is automatic**: any user who already has a HabitFlow account (interacted privately with the bot) and is detected inside the group counts as an expected participant — no `/join` required. `/join` remains available as an explicit instant opt-in, and `/checkin` doubles as one. Strangers who never interacted with the bot are deliberately excluded from "missed" reporting.

Members check in daily with `/checkin` before the group deadline (default `23:00 Asia/Tehran`, configurable by admins via `/group`). The nightly engine posts the Persian accountability summary, crowns a Daily Champion, applies miss penalties, and consumes Streak Freezes (earned at level 10/20/… milestones, max 3) to protect live streaks.

Seasons rotate automatically every 30 days; top finishers receive permanent badges. A deterministic weekly challenge awards bonus XP once per user/week.

Engineering notes:

- A single minute-tick job (`backend/services/scheduler_engine.py`) drives reminders/summaries for all groups. Summaries are idempotent through `groups.<id>.days.<date>.summary_sent_at`; XP awards are idempotent through per-event `context_key`s; announcement delivery persists per-destination state with a rate budget and overlap guard.
- Schema migrations (`backend/migrations.py`, currently v7) run at startup before handlers load. They are additive-only; the persistence layer snapshots a timestamped backup before persisting a migrated file.
- `/api/auth/test-login` is hard-gated behind `DEBUG=true` and returns 403 in production. Telegram Mini App initData is validated with the correct `HMAC_SHA256(key="WebAppData", data=bot_token)` derivation; `/api/auth/diag` reports connectivity booleans only.
- The frontend ships a 10-theme engine (Midnight, Nord, Cyberpunk, Matrix, Ocean, Sunset, Sakura, Light, Duolingo-inspired, VS Code-inspired). Selection and Reduce Motion persist in `localStorage`; every colour flows from CSS custom properties.

## Local verification

```powershell
.\venv\Scripts\python.exe -m py_compile backend\main.py backend\api.py backend\api_server.py backend\production.py
cd frontend
npm.cmd ci
npm.cmd run build
npm.cmd run lint
```

Run the local API with `python backend/api_server.py`, then open the frontend with `npm.cmd run dev`. Local browser API access requires `DEBUG=true`; production never uses this fallback.

## BotFather

1. Use `/setdomain` and register the Railway HTTPS domain.
2. The persistent WebApp menu button and bot commands are configured automatically at startup via `setChatMenuButton` / `set_my_commands`; the manual `/setmenubutton` step is only a fallback.

## Production verification

```powershell
curl.exe https://<railway-domain>/api/health
curl.exe -I https://<railway-domain>/
curl.exe -I https://<railway-domain>/settings
```

Open the URL in Telegram, toggle a habit, save a note, and confirm `/start` and `/today` in the bot.

## Limitations

The app still stores data in `HABITFLOW_DATA_DIR/habitflow_data.json`. Use the Railway Volume mounted at `/data`; without that volume, Railway's ephemeral filesystem can lose data during replacement/redeploy. Writes are atomic and serialized, and unreadable or corrupted data files are backed up and rejected instead of being replaced with an empty database.

Telegram `initData` is server-side HMAC validated in production. Local browser development requires `DEBUG=true` and uses the configured development user ID.

Troubleshooting: `502` means the service did not bind `0.0.0.0:$PORT`; `npm not found` means Railway is not using the Dockerfile; `409 Conflict` means another polling process or replica exists; invalid init data means BotFather's domain, `WEBAPP_URL`, or `BOT_TOKEN` do not match; persistence problems require checking the `/data` volume mount.
