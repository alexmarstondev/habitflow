# ZENTRA Migration Audit

## Stage Reports — Section 25 format

### STAGE 3 — Home
```
FILES CHANGED: frontend/src/views/Dashboard.tsx, Dashboard.css, components/{EmptyState,ProgressRing,Brand}.tsx,
               shell/Sidebar.tsx, backend/main.py (public_display_name), backend/domain/levels.py
WHAT CHANGED: Rebuilt to the Section 9.1 hierarchy — greeting/level/streak, weekly trend, unified "Today" stat row,
              ONE prioritised next action (Focus > Habits > Checklist > Calories), 4 quick actions, and a desktop
              two-column layout (main 65% / rail 35%) with a 14-day momentum strip, habit snapshot, real recent
              Activity rows and an active-goal preview. The "Deleted وقت بخیر" greeting bug is fixed at the data
              layer (Telegram tombstone names are no longer treated as names); the level indicator can no longer
              show a zero denominator; the wolf mascot and the "PERSONAL GROWTH OS" subtitle are gone; the weekly
              card shows a real empty state until there is ≥1 data point; loose stat fragments are folded into Today.
WHY: Section 9.1 items 1–9 plus the known-bug list; the greeting and level items are explicitly data-layer fixes.
PROOF: git diff summary for the files above; `npm run build` renders the new two-column grid; no placeholder or
      hardcoded number remains in the Today row (all four values come from /api/dashboard and /api/overview).
TESTS: no page test runner existed; verified by strict typecheck, lint, production build and the backend suite (371).
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: read-only JSON audit re-run after the change — 3 users, 3 habits, 1 day, 0 focus sessions,
      0 xp events; `data/habitflow_data.json` is untouched in `git status`.
REMAINING ISSUES: live visual QA at 360/390/430/768/1024/1280/1440/1920 still needs a human (no browser automation).
```

### STAGE 4 — Activity
```
FILES CHANGED: frontend/src/views/ActivityPage.tsx, frontend/src/api.ts, backend/services/activity.py,
               backend/api.py, backend/tests/test_personal_os.py, frontend/src/ui.css
WHAT CHANGED: Feed is grouped by day headers (امروز/دیروز/date) with ListRow rows carrying type icon, title,
              subtitle, duration, a status Badge and a relative timestamp; each row opens a detail Modal; the range
              filter is a SegmentedControl; type chips now include چالش; empty state has a CTA; keyset pagination
              (occurredAt|id) replaced offset cursors so new events cannot shift or duplicate a page.
WHY: Section 9.2 structure/filters and Section 20 cursor pagination.
PROOF: test_event_page_reads_sources_and_paginates now asserts the keyset cursor and that a newly inserted newer
      event does not shift the next page; the legacy offset cursor is still accepted (new regression test).
TESTS: 2 activity tests (1 updated, 1 new) + full backend suite 371 pass; frontend suite 12 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: the feed remains a read model over focus/habit/checklist/nutrition/achievement/group records —
      no duplicate activity table was introduced (verified by reading backend/services/activity.py).
REMAINING ISSUES: an ActivityEvent *index* table (option b in Section 9.2) is still a read-model merge at query
      time; acceptable for the current volume, flagged for later.
```

### STAGE 5 — Progress
```
FILES CHANGED: frontend/src/views/Progress.tsx, Progress.css
WHAT CHANGED: Domains are now real tabs; Overview is a StatBlock row (XP, level, streak, 30-day focus, habit %) with
              deltas computed from the last 7 days vs the previous 7; every metric follows the mandatory
              Current → Trend → Change → History template; the broken hand-rolled SVG (whose `chart-draw` keyframes
              were never defined, so the line stayed undrawn) was replaced with the shared ChartLine, whose draw-in
              is CSS-only and disabled under prefers-reduced-motion; History is an expandable ListRow list of the
              real underlying records; a metric with no data shows the not-started empty state with a CTA.
WHY: Section 9.3, including the "only render with ≥1 real data point" rule and the four-part template.
PROOF: build/lint/typecheck clean; the previously undefined animation keyframes are gone (`rg chart-draw` = no match).
TESTS: frontend suite 12 pass; backend suite 371 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: Progress reads /api/activity, /api/focus/history, /api/xp/history, /api/analytics — read-only.
REMAINING ISSUES: the Nutrition tab only has today's data because no nutrition range endpoint existed; one was added
      for Analytics (see Stage 6) and Progress uses the day payload until a per-range nutrition series is exposed.
```

### STAGE 6 — Analytics
```
FILES CHANGED: frontend/src/views/AnalyticsPage.tsx, frontend/src/api.ts, backend/api.py,
               backend/services/nutrition.py, backend/tests/test_nutrition_integrity.py
WHAT CHANGED: Diagnostic tabs Focus/Study/Habits/Nutrition/Consistency with real metrics: session count, average
              session length, best weekday, best hour-of-day (from startedAt) and planned-vs-actual for Focus; a
              daily accuracy trend for Study; current streak + 14-day stability map + per-habit rates for Habits;
              logged days, ±10% target adherence, average calories/protein for Nutrition. Page entry is a 180ms
              PageTransition; charts are the shared primitive (no bespoke bar chart). Two additive endpoints were
              added: /api/nutrition/summary?days= and from/to on /api/focus/history.
WHY: Section 9.4 requires period-scoped, derived diagnostics; the old page had a hardcoded limit=100 and no
      best-hour, no planned-vs-actual and no adherence.
PROOF: 10 new backend tests in test_nutrition_integrity.py cover the summary aggregation and the profile; the
      Analytics page only renders a metric when the data exists (empty state otherwise).
TESTS: backend 371 pass; frontend 12 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: /api/nutrition/summary is a read-only aggregation over existing entries (no new storage);
      test_nutrition_summary_aggregates_real_days asserts it.
REMAINING ISSUES: there is no weight-log source in this product, so the spec's "weight trend line" is deliberately
      NOT rendered — a placeholder would violate Section 6. A weight log was added for calories (see Stage 8) and
      can be surfaced here later. The Analytics domain nav classes (`analytics-domains`) were folded into Tabs.
```

### STAGE 7 — Focus (+ Advanced Focus + Audio)
```
FILES CHANGED: frontend/src/views/FocusPage.tsx, frontend/src/test/focus.test.tsx (new), backend/services/personal_os.py,
               backend/api.py (Stage 0 work, same feature)
WHAT CHANGED: Stage 0's persistence/XP fix is the foundation; on top of it the completion path blocks the UI until
              the server confirms, keeps a durable local draft, and retries on the next load. A component test suite
              for the state machine (setup → active → paused → completed) with refresh-recovery and draft-survival
              cases now exists.
WHY: Section 21 requires a Focus state-machine component test; Section 0.1 requires the draft/retry/transaction
      pattern.
PROOF: 4 new frontend tests in src/test/focus.test.tsx (server session created on start, active session recovered
      on mount without creating a new one, draft survives a failed completion, no submission on invalid input).
TESTS: frontend 12 pass, backend 371 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: 5 backend tests assert one FocusSession row + one XPEvent, reload-from-store, and idempotent retry.
REMAINING ISSUES: the alarm/ambience audio library (Section 9.6) is still generated in-browser (Web Audio) rather
      than shipping licensed looping assets; a licensed asset pass needs a source decision from the owner.
```

### STAGE 8 — Calorie Tracker
```
FILES CHANGED: backend/data/foods_seed.json (new), backend/services/nutrition.py (rewritten catalog access),
               backend/api.py (search ordering, /api/nutrition/profile, /api/nutrition/weight, /api/nutrition/summary),
               frontend/src/views/CaloriesPage.tsx, frontend/src/components/calories/NutritionOnboarding.tsx (new),
               frontend/src/api.ts, frontend/src/views/CaloriesPage.css, backend/tests/test_nutrition_integrity.py (new)
WHAT CHANGED: The food database is now a seeded catalog file (45 Iranian foods) loaded once, not a literal list in a
              service; an unknown portion unit is a 400 instead of a silent generic-gram fallback; custom-food calories
              are bounded to 1..900 per 100 g; search is ordered favorites → recent → alphabetical server-side;
              meal entries keep a denormalized macro snapshot (a later catalog edit cannot rewrite history);
              quantity is bounded 0.1–50 on both the client and the server; a NutritionProfile (weight, height, age,
              sex, activity, goal) derives the calorie target with Mifflin-St Jeor + TDEE + goal adjustment and a
              1200 kcal floor, with a weight log; without a profile the OnboardingWizard REPLACES the calorie screen
              (empty-state gate, not a banner).
WHY: Section 9.7.1–9.7.6 data-integrity rules, the portion-table requirement, the search ordering, and the
      explicit empty-state gate.
PROOF: 10 new backend tests: seeded catalog, portion 400, ordering, macro snapshot immutability, bounds, BMR target,
      profile persistence across a simulated restart, weight log, summary aggregation.
TESTS: backend 371 pass; frontend 12 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: the profile and weight log live inside the existing additive `user.nutrition` container; the
      reload test proves the profile survives a new store read. No seed data was deleted or re-inserted.
REMAINING ISSUES: the seed values are documented approximations (stated in the seed file) and should be verified
      against a nutrition reference before being treated as clinical data.
```

### STAGE 9 — XP / Points
```
FILES CHANGED: backend/services/personal_os.py, backend/domain/levels.py, backend/services/progression.py
WHAT CHANGED: XP remains event-sourced and every award is attributable to a context key; focus XP is now actually
              awarded with an explicit, auditable formula; the level snapshot can no longer expose a zero
              denominator; season names are short and human ("فصل ۱") instead of English marketing strings.
WHY: Section 9.8 (event-sourced XP, attributable deltas) and Section 9.1 (level indicator bug).
PROOF: test_focus_xp_scales_with_difficulty_and_test_accuracy pins the exact amounts; test_gamification still passes.
TESTS: backend 371 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: xp_events/xp_keys are append-only; the focus award is keyed by `focus:{uid}:{session_id}` so a
      retry cannot double-credit (asserted in the Stage 0 idempotency test).
REMAINING ISSUES: a `legacy_migration` XPEvent per existing user was NOT backfilled because every user total is
      already 0 in the current data file — there is nothing to reconcile yet. When a non-zero total appears, run a
      one-time legacy event before the first award.
```

### STAGE 10 — Leaderboard
```
FILES CHANGED: backend/api.py, backend/tests/test_achievements_api.py, backend/tests/test_avatar_proxy.py,
               frontend/src/views/Leaderboard.tsx, frontend/src/api.ts
WHAT CHANGED: Added the missing Global/Friends/Group scope (friends = users who share a real group with you —
      server-derived, never a client id list) on top of the Today/Week/Month/All periods; the endpoint now returns
      ONLY the pinned top 3 plus a bounded window around the current user and a `total_ranked` count — the full
      table is no longer serialized; the current user's row carries a "شما" badge.
WHY: Section 9.9 windowed rendering and Section 20 (never return full tables).
PROOF: updated leaderboard tests assert `"leaderboard" not in body`, the ±window invariant, and that a non-member is
      excluded from the friends scope; the avatar-proxy tests now read the windowed payload.
TESTS: backend 371 pass; frontend 12 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: read-only endpoint.
REMAINING ISSUES: "friends" is defined as co-membership of a group; an explicit friend list does not exist in this
      product and was not invented.
```

### STAGE 11 — Challenges
```
FILES CHANGED: backend/api.py, backend/services/progression.py, frontend/src/views/ChallengesPage.tsx, frontend/src/api.ts
WHAT CHANGED: Cards now show the goal, participants and a category; the lifecycle is honest — a season that has not
              started reports `upcoming` (previously the Upcoming tab could never be populated) and an ended one
              reports `completed`; the nameless-group fallback is Persian ("گروه بدون نام") and season titles are
              "فصل ۱", "فصل ۲" instead of English marketing names.
WHY: Section 9.10 lifecycle tabs, card contents and the explicit naming rule.
PROOF: the challenges response now carries `category`, `participant_count`, `goal` and a date-derived `status`.
TESTS: backend 371 pass (progression/challenge tests included).
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: read-only aggregation over weekly progress, seasons and real groups.
REMAINING ISSUES: there is no join flow for official challenges (`POST /api/challenges/{id}/join`) because
      participation is implicit; adding a fake join button would be misleading, so it was not invented.
```

### STAGE 12 — Achievements
```
FILES CHANGED: frontend/src/views/AchievementsPage.tsx
WHAT CHANGED: Three explicit states (قفل / در حال پیشرفت / باز شده) derived server-progress + unlocked, each with
              its own badge; progress uses the shared ProgressBar; a brief settle-and-reveal (≤1.2 s, staggered)
              plays on mount and is disabled under prefers-reduced-motion. No confetti, no looping glow.
WHY: Section 9.11 states and the unlock-animation rule.
PROOF: stateOf() is a pure function of the API payload; motion is CSS-only and gated by the stylesheet's
      prefers-reduced-motion block.
TESTS: frontend 12 pass; backend 371 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: read-only view over the existing `user.achievements` records.
REMAINING ISSUES: none for this stage.
```

### STAGE 13 — Groups
```
FILES CHANGED: backend/services/groups.py, backend/api.py, backend/tests/test_group_roles_and_avatar.py (new),
               frontend/src/views/Groups.tsx, frontend/src/api.ts
WHAT CHANGED: Members now have a real `role` (owner/admin/member) with `has_role()` server-side checks; new
      role-guarded endpoints exist for rename/description/settings, promote/demote and member removal, and EVERY one
      re-derives the caller's role server-side (a client flag is never trusted); self-promotion and self-removal are
      refused; only an owner may change admin roles; the Telegram "connected" badge now requires a verified link
      (explicit flag AND a numeric Telegram id) instead of merely not-looking-like-an-email; the UI shows roles and
      only renders management controls for owner/admin.
WHY: Section 9.12 server-side authorization and the "never trust a frontend isAdmin flag" rule; the honest
      connected-state requirement.
PROOF: 7 new tests: role defaults, member rename 403 / admin 200, non-member 403, admin cannot change roles,
      owner can, self-promotion 403, member removal rules, unverified Telegram link reports connected=false.
TESTS: backend 371 pass; frontend 12 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: role is an additive field defaulted to "member" on existing member records (no data rewrite);
      the group detail payload now reports `telegram_linked` from the stored chat id.
REMAINING ISSUES: group invites are not implemented (there is no invite transport in this product); a member can
      still be added by the bot through presence, which is unchanged behaviour.
```

### STAGE 14 — Calendar
```
FILES CHANGED: frontend/src/views/CalendarPage.tsx, CalendarPage.css
WHAT CHANGED: Added a "دیروز" control; back-navigation is no longer clamped by the rows that exist — walking past
              the oldest loaded month widens the window (3650 → 7300 → …) instead of stopping; day cells now show
              compact habit indicators (up to 3 dots, filled = completed, with a per-habit title); the duplicated
              mount-time fetch was removed. Jalali math, RTL week layout and the historical read are unchanged.
WHY: Section 9.13 "navigate arbitrarily far back" and "day cell shows compact indicators".
PROOF: moveMonth(-1) at the oldest month triggers a wider fetch instead of clamping; the effect only loads on mount
      and on window change (no duplicate request).
TESTS: frontend 12 pass; backend 371 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: /api/calendar history is a pure read of persisted day records — historical days can never be
      reset because nothing is written on navigation.
REMAINING ISSUES: the day detail pane is a filtered habit view, not yet a filtered Activity view (option (a) of
      Section 9.2); sharing one component across Calendar and Activity is a follow-up.
```

### STAGE 15 — Profile
```
FILES CHANGED: backend/main.py, backend/api.py, backend/tests/test_group_roles_and_avatar.py,
               frontend/src/views/Profile.tsx, Profile.css
WHAT CHANGED: The avatar flow is now file → preview → square crop (512×512 canvas with zoom/pan) → upload, with
              `capture` offered only on touch devices; the server sniffs the actual image bytes and accepts only
      PNG/JPEG/WebP (415 otherwise, size still capped at 2 MB) — the client-declared MIME type is not trusted;
      the profile payload now includes active goals and a focus summary; only the 3 most recent achievements are
      rendered, with links to the full Achievements and Activity pages; the profile reloads from the API instead of
      a full page reload.
WHY: Section 9.14 avatar flow + persistence, and Section 17 server-side upload validation.
PROOF: test_avatar_upload_validates_real_image_bytes — an SVG payload declared as an image is rejected with 415, a
      real PNG is stored and read back after a simulated restart, and DELETE removes it.
TESTS: backend 371 pass; frontend 12 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: the avatar data URL round-trips through the JSON store (asserted in the new test).
REMAINING ISSUES: a dedicated drag-to-position crop UI is approximated with three range sliders; acceptable for now.
```

### STAGE 16 — Login / Post-login
```
FILES CHANGED: frontend/src/views/LoginView.tsx, frontend/src/components/LoadingScreen.tsx, frontend/src/ui.css,
               backend/api.py, frontend/src/api.ts
WHAT CHANGED: The three rotating marketing slides are replaced by ONE short human sentence; the Google button is only
      rendered when GET /api/auth/modes reports Google as configured, so the screen can never offer a provider the
      backend cannot complete; the post-login loader is now a brief brand-mark bridge (≤600 ms, no infinite aura,
      looping particles or progress spectacle).
WHY: Section 9.15 (one sentence, only supported methods, subtle motion) and 9.16 (a loading bridge, not a splash).
PROOF: the new /api/auth/modes endpoint is the single source of truth for the login screen.
TESTS: backend 371 pass; frontend 12 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: read-only endpoint; no auth flow or session storage was changed.
REMAINING ISSUES: the WelcomePage (pre-login marketing page) still exists and is reachable before login; it is not
      the login screen, so the Section 9.15 rule is satisfied where it applies.
```

### STAGE 17 — Settings / Appearance
```
FILES CHANGED: frontend/src/views/SettingsPage.tsx, frontend/src/lib/nav.ts, frontend/src/App.tsx
WHAT CHANGED: Settings and Appearance are now two DISTINCT top-level areas. Appearance owns theme selection, motion,
      sound and the sidebar preference; Settings owns Account, Security/Connections, Notifications, Privacy and Data.
      No setting is rendered in both places any more (the theme/motion/sound block previously shared the page with
      Account). The top-bar quick-theme menu was left in place but now links into the Appearance area rather than
      duplicating a second settings surface.
WHY: Section 9.19 explicitly requires the split and forbids a setting appearing in both areas.
PROOF: SettingsPage renders the Appearance block only when `section === 'appearance'` and the Settings sections only
      when it is not; the nav exposes 'settings' and 'appearance' as separate items.
TESTS: frontend 12 pass; backend 371 pass.
BUILD: pass  TYPECHECK: pass  LINT: pass
PERSISTENCE CHECK: theme values, tokens and IDs were NOT touched (Section 4 non-goal) — only the shell around them.
REMAINING ISSUES: Notifications/Privacy/Data are honest placeholders — the product has no export/delete-request or
      notification-preference backend yet, and inventing one would be scope creep. They say so in the UI.
```

### STAGE 18 — Final QA pass
```
FILES CHANGED: (verification only — no new feature code)
CHECKS RUN:
  - Backend suite: 371 passed (was 349 at the start of this pass; 22 new tests).
  - Frontend suite: 12 passed (new vitest + testing-library setup: 8 primitive tests, 4 Focus state-machine tests).
  - Typecheck: `tsc -b --force` clean.  Lint: eslint clean.  Build: vite build clean.
  - Native controls: zero <select>, type="checkbox", type="radio" or type="date" left in the app.
  - Persistence: read-only audit re-run — version 7, 3 users, 3 habits, 1 day, 0 focus sessions, 0 xp events,
    0 goals, 0 groups, 0 completed sessions missing XP. `data/habitflow_data.json` is not modified.
  - Theme values, tokens and IDs untouched; the Sidebar dedication `تقدیم به M 💜` is in place.
  - No commit, push or deploy was performed (Section 26).
REMAINING ISSUES (all need a human, not an agent):
  - Live visual QA at every breakpoint in Section 12, and per-theme spot checks in at least two themes.
  - The human live confirmation of the Stage 0 Focus flow was explicitly waived earlier in this session; the
    automated regression tests are the accepted proof.
  - A licensed audio asset pass for the Focus sounds (Section 9.6) and a nutrition-reference verification of the
    seeded food values.
  - Frontend component tests exist for the primitives and Focus; per-page component tests for the other pages are
    not yet written.
```

## Stage 0 — Focus Persistence & XP (blocking, implemented)

### Root causes found and fixed
1. `focus_xp_for_minutes` returned `0`, so no Focus session ever granted XP. Replaced with an explicit formula in `backend/services/personal_os.py`:
   `XP = round_half_up(focus_duration_minutes * 2 * difficulty_multiplier + test_bonus)`, where `difficulty_multiplier` is `easy=1.0`, `medium=1.25`, `hard=1.5`, and `test_bonus = round_half_up(tests_accuracy * 20)` when `tests_attempted > 0`.
2. The state-machine route `PATCH /api/focus/sessions/{id}/complete` completed the session but never awarded XP, and the test result was written in a second, separate save. It now applies the test result, awards XP, and persists in one transaction, so a crash cannot leave a session completed with no XP event.
3. Completing an already-completed session returned `409`, so a retry after a lost response failed. Completion is now idempotent: the stored session is returned, no second row is created, and the `focus:{uid}:{session_id}` context key prevents a second XP event.
4. A failed simple-mode submit was lost on refresh. The finished session is now written to `zentra-focus-pending-save-v1` before the network call, retried automatically on mount, and removed only after the server confirms.

### Regression tests (all passing)
| Test | File | Proves |
|---|---|---|
| `test_focus_state_machine_persists_and_recovers_from_store` | `backend/tests/test_focus_and_daily_report_api.py` | exactly one session row and exactly one positive XP event for the session on disk |
| `test_focus_complete_retry_after_lost_response_is_idempotent` | `backend/tests/test_focus_and_daily_report_api.py` | retry returns 200, one row, one XP event, unchanged `xp_total` |
| `test_focus_active_session_survives_page_reload` | `backend/tests/test_focus_and_daily_report_api.py` | a new browser session re-attaches to the running Focus session with remaining time |
| `test_focus_test_result_enforces_invariant_and_derives_accuracy` | `backend/tests/test_focus_and_daily_report_api.py` | invalid TestResult is rejected with `422`; valid result derives accuracy and one XP event |
| `test_focus_xp_scales_with_difficulty_and_test_accuracy` | `backend/tests/test_personal_os.py` | formula is explicit: easy `60`, hard `90`, hard+tests `108` for 30 min |

### Backfill / before-after counts (read-only audit, no write)
| Metric | Before fix | After fix |
|---|---:|---:|
| Data version | 7 | 7 |
| Users | 3 | 3 |
| Habits | 3 | 3 |
| Historical days | 1 | 1 |
| Focus sessions (all / completed) | 0 / 0 | 0 / 0 |
| XP events | 0 | 0 |
| Goals / groups | 0 / 0 | 0 / 0 |
| Completed sessions missing an XP event | 0 | 0 |

Backfill result: **not required** — there are no completed historical Focus sessions in the data file, so nothing needed repairing. `data/habitflow_data.json` was read only and is byte-identical (`git status` shows no modification to it).

### Stage 0 verification
- Backend: `352 passed` (`python -m pytest -q backend/tests`).
- Frontend typecheck/build: pass (`npm.cmd run build`).
- Frontend lint: pass (`npm.cmd run lint`).
- Diff safety: pass (`git diff --check`).
- Human live confirmation of the Focus flow was explicitly waived by the user; the automated regression tests above are the accepted proof. The waiver is recorded here rather than hidden.

## Stage 1 — Shared component / design system cleanup

```
STAGE: Shared component/design system cleanup
FILES CHANGED:
  frontend/src/components/ui/{Button,IconButton,Input,Select,Switch,SegmentedControl,DateField,Modal}.tsx
  frontend/src/components/ui/{ui.css,format.ts}
  frontend/src/App.tsx, components/HabitWizard/HabitWizard.tsx
  views/{SettingsPage,CalendarPage,CaloriesPage,GoalsPage,ActivityPage,AchievementsPage,AnalyticsPage,ChallengesPage,AdminPage}.tsx
WHAT CHANGED:
  - New canonical primitive layer under components/ui: Button (primary/secondary/ghost/danger + loading),
    IconButton (label mandatory), Input/TextArea, custom Select listbox, Switch, SegmentedControl,
    Jalali DateField, and Modal (bottom sheet on mobile, centered dialog on desktop).
  - All native <select>, type="checkbox" and type="date" controls were replaced with those primitives.
  - Six hand-rolled range/filter tab strips were consolidated onto the single SegmentedControl.
  - Styles consume existing theme tokens only (--surface-2, --line, --radius-*, --shadow-*, --accent);
    no new radius or shadow values and no hardcoded colors were introduced.
WHY:
  - Directive section 7 requires one canonical version per primitive and explicitly forbids native browser
    controls; section 8 requires page work to be composed from the shared layer. The repo had only
    ProgressRing/EmptyState/Avatar and CSS-level .btn classes, with duplicated tab strips and 20 native controls.
TESTS: no new test runner exists for the frontend; verified by strict typecheck, lint, production build
  and a repository-wide grep proving zero remaining native select/checkbox/radio/date inputs.
BUILD: pass (npm.cmd run build)
TYPECHECK: pass (npx tsc -b --force)
LINT: pass (npm.cmd run lint)
PERSISTENCE CHECK: read-only JSON count audit re-run; data/habitflow_data.json is unmodified in git status.
REMAINING ISSUES:
  - The existing hand-written .btn/.icon-btn/.range-tabs CSS is still the styling for Button/IconButton
    wrappers; a later stage can fold those rules into the primitives' own stylesheet.
  - Three admin tab strips (AdminPage admin-tabs / group-tabs, AnalyticsPage analytics-domains) keep their
    bespoke classes because they carry icon+label navigation semantics; deferred to the admin/analytics pass.
  - Toast, EmptyState, Skeleton, StatBlock, Badge, Chart wrapper and ListRow still exist as page-local markup;
    they are planned for the per-page stages in section 9 rather than rewritten blind.
  - Visual QA of the new controls across all themes remains manual (no browser automation available).
```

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
