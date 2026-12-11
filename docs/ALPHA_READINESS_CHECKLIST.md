# Zentra — Alpha Readiness Checklist

Last audited: 2026-12-09. Repository: `alexmarstondev/habitflow`. Target: a safe public Alpha release, not feature-complete GA.

## Release blockers — do these first

- [ ] **Back up Production data before any storage/deployment change.** Identify the live JSON store location and produce a verified, restorable backup outside the service container. Exact procedure (backup → verify → attach → restore → verify → rollback): `docs/RAILWAY_PERSISTENCE_RUNBOOK.md` — prepared 2026-12-10, **not executed**.
- [ ] **Make Production storage persistent.** Attach a Railway Volume at `/data` only after the backup is verified. Confirm the application writes its JSON store and backups inside that mount. Follow `docs/RAILWAY_PERSISTENCE_RUNBOOK.md`.
- [ ] **Verify persistence.** Create a test account/record, restart/redeploy, and confirm the record remains. Confirm backup rotation and restore procedure.
- [ ] **Reconcile Production with GitHub.** At audit time Railway was deployed at `ebbd9f2`; GitHub `main` was `f0dae1a` (17 commits ahead). Review the diff, run CI, then deploy deliberately.
- [ ] **Production smoke test.** Check `/api/health`, landing page, login modes, account creation/login, habit CRUD, completion, dashboard, radio stream and now-playing.
- [ ] **Validate credentials without exposing secrets.** Test Telegram bot, Google OAuth, email auth and SMS using provider-side checks and real end-to-end flows. Rotate any credential suspected to have been exposed.
- [ ] **Single-replica guard.** Keep JSON file storage at one replica until a database with safe concurrent writes is adopted.

## CI / engineering quality

- [ ] Run frontend lint, TypeScript build, Vitest and backend Pytest on every push and pull request.
- [ ] Confirm failed tests block merge and do not result in a Production release.
- [ ] Add dependency/security scanning and secret scanning.
- [ ] Add a deployment health check and post-deploy smoke test.
- [ ] Update `docs/QA_MATRIX.md` and `docs/HANDOFF.md` from current evidence; remove stale statements and timestamps.
- [ ] Verify all GitHub links use the renamed owner `alexmarstondev`.

## Web product

- [ ] Test all main flows on desktop and mobile (390px, 360px, tablet and desktop).
- [ ] Test empty, populated, loading, offline and API-error states.
- [ ] Test signup/login/logout, session expiry, account export/delete/import and authorization boundaries.
- [ ] Verify notifications/reminders, timezones, streaks, XP ledger and duplicate-submit behavior.
- [ ] Verify Radio Proxy stream and Now Playing on restricted networks and after reconnect.
- [ ] Validate backups, account isolation and rate limits.

## Windows Alpha

- [ ] Build a new installer from the exact release commit.
- [ ] Test install, upgrade, uninstall, offline startup, data persistence and crash recovery on a clean Windows 10/11 machine.
- [ ] Verify app icon, shortcuts, installer metadata, download link and SHA-256.
- [ ] Publish Release Notes and disclose unsigned installer/SmartScreen warning.
- [ ] Consider code signing before a wider public release.

## Android

- [ ] Run the APK workflow and install on a real device.
- [ ] Test WebView startup, login, file picker, downloads, deep links, back navigation and network-loss recovery.
- [ ] Test notification permission and delivery on Android 13+.
- [ ] Configure production keystore and sign AAB; never commit keystore/passwords.
- [ ] Configure and verify native Google Sign-In and backend OAuth client IDs.
- [ ] Decide whether Play Store distribution is in this Alpha scope.

## Later / not Alpha blockers unless explicitly promised

- [ ] PostgreSQL migration (recommended before multiple replicas or meaningful user growth).
- [ ] Cross-device synchronization between web and desktop.
- [ ] Password reset and email verification.
- [ ] Push notification infrastructure.
- [ ] Windows global shortcut, autostart and media keys.
- [ ] Daily Planner, Goals, Weekly Review and Life Areas.
- [ ] Android home-screen widget.

## Verified at this audit

- [x] GitHub repository accessible; `main` at `f0dae1a`.
- [x] Railway Production service exists and was running; domain `zentraa.up.railway.app`.
- [x] 501 recent HTTP log entries contained no 5xx responses (this is a sampled log window, not a full uptime guarantee).
- [x] GitHub Actions CI run for `f0dae1a` completed successfully; existing CI at audit time did not run Vitest or Pytest on every push.
- [x] Windows installer release workflow and Android APK/AAB workflow exist.
- [x] Radio proxy implementation and tests exist on GitHub `main`; confirm live behavior after the Production deployment catches up.

## Safety notes

- Never attach an empty Railway Volume over `/data` before backing up the current JSON file; the mount hides the image/container contents at that path.
- Never deploy an unreviewed branch to Production.
- Never place tokens, passwords, private keys or raw secret values in GitHub issues, commits, logs or this document.
