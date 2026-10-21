# Zentra Home — daily quest / progression path: what is missing

Status: **documented, not implemented.** The Home-composition phase proceeded
without it, as instructed. This file states precisely what is missing and the
smallest viable design, so it can be picked up later without re-deriving
everything.

## What exists today (verified in code)

- **XP economy** — `backend/domain/xp.py`: `UserXPAccessor.award(amount, reason,
  context_key)` with **idempotency via `context_key`**, plus
  `xp_total` / `xp_by_date` / `xp_events` aggregates and `rules.XP` amounts.
- **Levels** — `backend/domain/levels.py`: `level_from_xp`, `level_progress`,
  Persian titles.
- **Streak** — `checkin_streak` (current/best) on the user record.
- **Per-day metrics** — habits/checklist/focus/calorie activity is recorded per
  day and aggregated in `getOverview` / `getDashboard`.
- **Home UI** — hero ring, completion count, XP bar, momentum (streak/best/week),
  weekly rhythm chart. All real data.

## What is missing (the actual gap)

1. **No quest entity** — nothing in the store, API, or domain represents a
   "daily quest": no id, title, metric, threshold, cadence, or reward rule.
2. **No quest progress source** — nothing computes "how far along is quest X
   today" or surfaces it (`GET /api/quests` does not exist).
3. **No quest reward rule** — `rules.XP` has amounts for habits/focus/etc., but
   no "bonus for completing the set" and no ledger reason string for it.
4. **No reset semantics decision** — the app's day boundary is Tehran-local with
   `DAY_BOUNDARY_HOUR`; a quest day must use the same boundary (and historical
   days must not retro-award).
5. **No UI state model** — completed/claimed/failed states, and whether a quest
   can be claimed after the fact.
6. **A vertical "progression path" visual** (as in the reference collage) needs
   a defined ordered set of nodes (e.g. level milestones), which does not exist.

## Smallest viable design (proposal, not built)

**Derive quests from existing data; persist nothing new except the award.**

- **Endpoint:** `GET /api/quests/today` — computes 3 fixed quests for the
  requested day (Tehran boundary), each from data that already exists:
  1. *تمام عادتها* — complete all of today's habits (target: `total_habits`).
  2. *یک جلسه تمرکز* — log ≥ 1 focus session today (target: `focus_sessions`).
  3. *چک‌لیست کامل* — complete all checklist items (target: `total_checklist`).
  Response: `{ date, quests: [{ id, title, target, current, done }] }`.
- **No persistence for progress** — always computed. A day with no habits shows
  `current: 0, target: 0` and the UI renders it as "not applicable", not 0/0.
- **Reward:** on the action that completes a quest, the backend awards a small
  bonus through the **existing** `UserXPAccessor.award` with a deterministic
  `context_key` such as `quest:{quest_id}:{date}` — idempotency for free, no
  claim button, no new write path, no retro-award for past days.
- **Amount:** one new `rules.XP` constant (e.g. `QUEST_BONUS`), decided with the
  product owner; the UI never invents a number.
- **UI:** a single compact strip under the hero ("مأموریت‌های امروز") fed by the
  endpoint; hidden entirely if all three targets are 0. No progression-path
  visual until level milestones are defined.

**Why not smaller:** a purely client-side "quest" card could be derived from the
dashboard, but the reward would have to be awarded client-side or skipped —
either breaks the XP ledger's integrity guarantee, so the server endpoint is the
minimum honest version.
