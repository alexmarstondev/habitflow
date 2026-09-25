# Zentra data flow

## Source of truth

Zentra currently persists application data in a JSON store through `backend/main.py`. The active store is `habitflow_data.json`; writes use a lock, temporary file, fsync, backup, and atomic replacement. Production must use a persistent `HABITFLOW_DATA_DIR` volume.

## Flow

```text
User action
  -> frontend API client
  -> FastAPI route
  -> domain/service mutation
  -> JSON store + backup
  -> API response
  -> page state
  -> UI
```

## User-owned domains

- identity/profile and avatar
- habits and daily history
- checklist and notes
- focus sessions, reports, and test results
- XP events, levels, achievements, badges, and seasons
- nutrition entries, foods, targets, favorites, and history
- groups, members, activity, and leaderboard state
- notifications, reports, and account links

## Local-only state

Appearance, reduce-motion, UI sound, sidebar collapse, and recoverable focus drafts use browser storage. They are preferences or drafts, not the source of truth for user history.

## Safety rules for this work

- Do not add destructive migrations.
- Do not reset or overwrite the JSON store.
- Do not duplicate server-owned activity or XP state in local storage.
- Read-only UI work must not change endpoint payloads.
- Verify logout/login, reload, and persistence tests before completion.
