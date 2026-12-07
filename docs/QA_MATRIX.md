# QA matrix — Alpha release

Evidence-based status of every release-relevant check. Classification:

- **VERIFIED** — executed and observed passing with the stated method.
- **FIXED BUT NOT DEVICE-VERIFIED** — code is in place and unit/browser
  tested, but the target device/emulator was not available.
- **BLOCKED** — cannot proceed without external input (credentials, hardware,
  network, approval).
- **NOT IMPLEMENTED** — deliberately deferred.

Last updated: 2026-12-06 (آذر ۱۴۰۵).

## 1. Build & tests (local, Windows)

| Check | Method | Result |
| --- | --- | --- |
| Frontend lint | `npm run lint` | VERIFIED |
| Frontend typecheck + build | `npm run build` (incl. `tsc -b --force`) | VERIFIED |
| Frontend unit/UI tests (262) | `npx vitest run --maxWorkers=2` | VERIFIED (with a known intermittent `focusRedesign` worker-load flake; passes on re-run and in isolation) |
| Backend tests (512) | `python -m pytest backend/tests` with explicit `--basetemp` | VERIFIED (only environmental `pytest-of-*` PermissionError without `--basetemp`) |
| PyInstaller one-file backend | build + artifact check | VERIFIED (`zentra-backend.exe` ~36.9 MB; process may exit 1 after "Build complete!" — artifact is the gate) |
| NSIS installer | `npm run pack` | VERIFIED (`Zentra-Setup-0.1.0-alpha.1.exe` ~129.8 MB, exe icon = Zentra mark) |

## 2. Desktop runtime (packaged, Windows 11)

| Check | Method | Result |
| --- | --- | --- |
| Offline boot: bundled backend serves the app | launched `release\win-unpacked\Zentra.exe`, waited for `/api/health` | VERIFIED (healthy in 8.6 s, UI from `app.asar/dist`) |
| Backend binds loopback only | inspect `127.0.0.1` listener | VERIFIED |
| Empty-store seeding, guest login, CRUD, persistence across restart | scripted API flow + file check (users=1, backups written) | VERIFIED |
| Crash restart (3 attempts) | killed backend mid-run | VERIFIED (restarted in ~1 s, attempt 1/3) |
| Orphan reaping / full kill-tree on quit | `taskkill /IM` + `/T /F`; process count after quit | VERIFIED (0 Zentra, 0 backend after graceful quit) |
| File logging (`userData/logs`) | `zentra.log`, `zentra-desktop.log` (1 MB cap) | VERIFIED |
| Clean-install path (fresh machine state) | ran `Zentra-Setup-0.1.0-alpha.1.exe /S`, booted the installed copy, health 200 in 6 s, quit, checked processes + userData | VERIFIED on this machine (not a pristine VM — documented as the remaining gap) |
| SmartScreen behaviour | cannot be forced without a signed/unsigned pair | DOCUMENTED in `docs/INSTALL.md` (not code-signed) |

## 3. Public website (browser QA)

| Check | Method | Result |
| --- | --- | --- |
| Homepage (rebuilt) | browser @ 902 px + 390 px, midnight & duolingo themes | VERIFIED (0 px overflow) |
| Sign-in (rebuilt) | browser @ 460 px + 348 px | VERIFIED |
| Home Page redesign | browser: DOM contract, midnight + duolingo, 390 px | VERIFIED (hero/primary/rail order, 1 primary CTA, 4 quick actions, 0 px overflow, hex budget 5/8) |
| Features / Download / About / Feedback | browser: each route, headings, footer links | VERIFIED |
| SPA navigation between site pages | marker survives click, no reload | VERIFIED |
| Feedback form | disabled while empty → opens pre-filled GitHub issue | VERIFIED (browser + unit test) |
| Download version = installer version | unit test vs `desktop/package.json` | VERIFIED |
| Anonymous entry (`/`, unknown routes) | browser as guest-logged-out | VERIFIED (single front door preserved) |

## 4. Release pipeline

| Check | Method | Result |
| --- | --- | --- |
| Repo public (downloads/issues reachable) | `gh repo view --json visibility` | VERIFIED (`PUBLIC`) |
| GitHub Actions workflow parses & runs | `gh workflow run release.yml -f publish=false` | VERIFIED (run 47685052884, conclusion=success: frontend gates, backend pytest, PyInstaller, NSIS pack, version guard, SHA-256) |
| Artifact upload without publishing | same run, `publish=false` | VERIFIED (`zentra-windows-installer`, 106.5 MB, no release created) |
| Published release end-to-end (anonymous download) | anonymous `Invoke-WebRequest` of the release asset + checksum compare | VERIFIED (123.9 MB downloaded unauthenticated, SHA-256 `a3a4abcb…ed22cd1` matches `SHA256SUMS.txt`; `/releases` and tag page both 200, asset listed) |

## 5. Blocked / deferred (summary)

| Item | Status |
| --- | --- |
| Production host `zentraa.up.railway.app` (Railway 404 + OAuth 403, no `RAILWAY_TOKEN`) | BLOCKED |
| Telegram end-to-end (invalid bot token in chat history — rotate it) | BLOCKED |
| Code signing certificate | BLOCKED (not purchased/configured) |
| Android: device/emulator, signed AAB (`ZENTRA_KEYSTORE_*`), Google sign-in (`GOOGLE_CLIENT_ID`), Firebase push | BLOCKED |
| Android widget (4 untracked files) | FIXED BUT NOT DEVICE-VERIFIED |
| Daily Planner / Goals / Weekly Review / Life Areas | NOT IMPLEMENTED (next batch) |
| Global `Ctrl+Shift+Z`, autostart, media keys | NOT IMPLEMENTED |
| PostgreSQL migration (JSON store in use) | NOT IMPLEMENTED |
