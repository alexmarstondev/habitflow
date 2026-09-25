# ZENTRA Migration Audit

## Baseline
- Persistence: JSON file at `data/habitflow_data.json`; no PostgreSQL tables were found in the repository.
- Data version: `7`.
- Source file was inspected without modifying it.
- No destructive migration, reset, reseed, or data write was performed.

## Inventory
| Area | Stored shape | Current count | Sample / note |
|---|---|---:|---|
| Users | `users` object | 3 | IDs `8175115730`, `5017856862`, `1538326285` |
| Profiles / identity | fields inside user record | 3 | `display_name`, account/auth fields; one historical `Deleted Account` value exists |
| Avatars | optional user fields | 0 | `photo_url`, `avatar_data`, `avatar_icon` are additive fields |
| Habits | `user.habits` list | 3 | `ورزش`, `آلمانی`, `باشگاه` |
| Habit history | `user.days` object | 1 day | `2026-08-22` for user `1538326285` |
| Checklist items | `day.checklist` list | 0 | No checklist records in the seed |
| Focus sessions | `user.focus_sessions` list | 0 | Existing migration container is present |
| Focus reports | `user.daily_reports` object | 0 | Existing migration container is present |
| XP total | `user.xp_total` | 3 users, all `0` | Totals remain authoritative until the event-ledger stage |
| XP events | `user.xp_events` list | 0 | No events seeded |
| Levels | derived from XP fields | 3 | No separate level table |
| Achievements | `user.achievements` object | 0 | No unlocks seeded |
| Challenges / seasons | top-level `seasons` object | 0 groups | Empty |
| Groups / members | top-level `groups` object | 0 | Empty |
| Calories / foods | optional `user.nutrition` container | 0 persisted in seed | Existing service backfills this container lazily |
| Weight history | no dedicated container in seed | 0 | Must remain additive if introduced |
| Settings / preferences | `user.preferences` | 3 | `midnight` theme and motion flag |
| Notifications | `user.notifications` list | 0 | Empty |
| Activity history | derived from source records | 0 | No dedicated activity event table |
| Link codes | top-level `link_codes` object | 0 | Empty |

## Safety Findings
- The data file already contains timestamped backups in `data/`; no new backup was needed because this audit made no changes.
- Existing user records contain additive containers from prior migrations; future work must use `ensure_latest_user_shape` and additive defaults.
- The historical `Deleted Account` display name is data, not a UI formatting issue; it must not be stripped destructively.
- Nutrition data is currently service-backed and not a separate relational food table; any later food-table work must be additive and preserve existing entries.

## Baseline Verification
- Backend: `343 passed` (`python -m pytest -q backend/tests`).
- Frontend typecheck/build: pass (`npm.cmd exec -- tsc -b --pretty false`, `npm.cmd run build`).
- Frontend lint: pass (`npm.cmd run lint`).

## Remaining Issues
- No PostgreSQL schema or ORM was found; the directive's SQL examples are reference patterns only.
- No browser/screenshot runner is available in this environment, so visual QA remains a manual step.
- No persistence files were changed during this audit.

## Continuation Status
- Stage 2 remained complete: the existing shared `ProgressRing` primitive supports safe value clamping, labels, and custom classes; Home reuses it.
- Stage 3 remained complete without a Home rewrite: historical-day actions return to today, future navigation is disabled, Persian weekday labels are corrected, chart values have accessible labels, and action/report failures remain local to Home.
- Stage 4 added a derived, cursor-paginated Activity event feed over existing focus, habit, checklist, nutrition, achievement, and group records. The existing daily contribution rows remain compatible; no duplicate activity table was added.
- Stage 5 was already implemented with real activity, focus, nutrition, XP, and achievement data; no Progress rewrite was necessary.
- Stage 6 added distinct Focus, Study, Habits, Nutrition, and Consistency diagnostics using persisted records only. Missing nutrition history is shown as unavailable rather than synthesized.
- Stage 7 added server-owned Focus setup/active/pause/resume/complete/abandon/test-result routes in the existing `focus_sessions` list, server-computed elapsed/focused durations, refresh recovery, and invariant validation. Legacy `/api/focus/complete` remains compatible.
- Stage 8 calorie and Stage 9 XP systems were verified without replacing their working JSON-backed catalog or event ledger.
- Stage 10 added a bounded current-user leaderboard window while preserving the existing top-slice response.
- Stage 11 added lifecycle filters to real challenge sources; Stage 12 remained server-authoritative.
- Stage 13 added a read-only group detail model over existing group records; existing server-side group authorization remains in force.
- Stage 14 extended Calendar history to 3,650 persisted days; Jalali month navigation and historical reads remain intact.
- Stage 15 preserved server avatar persistence and added mobile camera capture support; crop UI remains a future enhancement.
- Stage 16 login and post-login transition were already implemented against the supported auth methods.
- Stage 17 removed duplicate Connections/Settings panes from Profile; top-level Settings and Appearance remain available. Theme values and tokens were not changed.
- Theme values, the JSON data file, and the Sidebar dedication `تقدیم به M 💜` were preserved.

## Continuation Verification
- Frontend lint: pass (`npm.cmd run lint`).
- Frontend typecheck/build: pass (`npm.cmd run build`).
- Backend: `349 passed` (`python -m pytest -q backend/tests`); 106 existing deprecation/PTB warnings.
- Diff safety: pass (`git diff --check`).
- Persistence regression: Focus state was written, reloaded from the JSON store, and read back with matching completed status; data file content is unchanged.
- Manual responsive/theme-by-theme review remains required because browser automation is unavailable.
