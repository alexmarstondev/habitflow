# Design System Audit

Stage 2 of the master directive — Section 7 ("audit existing implementations,
consolidate into one canonical version each") and Section 8 (shared component
architecture). Read alongside `DATA_INVENTORY.md` (Stage 1).

Regenerate the guardrails with `npm test`; the numeric budgets below are
enforced by `src/test/designSystem.test.ts`.

## 1. Where the shared layer lives

```
frontend/src/
  components/
    ui/                     <- 19 Section 7 primitives + hooks + css
      Button  IconButton  Input  Select  Switch  Tabs  SegmentedControl
      Modal   Toast       Skeleton  PageSkeleton  ProgressBar  ProgressRing
      Avatar  Badge       StatBlock  ChartLine  ListRow  SectionHeader
      Slider  DateField   StreakStrip  CompletionCheck  PageTransition
      useIdempotentMutation.ts   usePrefersReducedMotion.ts
      ui.css  interaction.css
    (feature-owned) HabitWizard/  calories/  IconColorPicker  Brand
                     ErrorState  Illustration  LoadingScreen  ReportModal
```

Section 8's `shared/ui` maps onto `components/ui/` — the existing convention
was kept rather than forcing a rename (Section 8, final paragraph).

**Not found in `components/ui/` and not needed yet:** `Sheet` and `ChartBar`.
`Modal.tsx` already implements the bottom-sheet mode (drag gesture + mobile
positioning), so a separate `Sheet` would be a duplicate. `ChartBar` has no
consumer until Stage 5 (Progress) / Stage 6 (Analytics) — deferred rather than
built as dead code.

## 2. Section 7 primitive checklist

| Section 7 primitive | Canonical file | Status |
| --- | --- | --- |
| Button (variants + loading) | `ui/Button.tsx` | present — `primary/secondary/ghost/danger` + `loading` |
| IconButton | `ui/IconButton.tsx` | present |
| Input | `ui/Input.tsx` (+ `TextArea`) | present |
| Select (custom, not native) | `ui/Select.tsx` | present — ARIA listbox, roving focus, keyboard nav |
| Switch | `ui/Switch.tsx` | present |
| Tabs | `ui/Tabs.tsx` | present |
| Segmented Control | `ui/SegmentedControl.tsx` | present |
| Modal / Sheet | `ui/Modal.tsx` | present — sheet mode built in |
| Toast | `ui/Toast.tsx` | present |
| Empty State | `ui/EmptyState.tsx` | present (relocated this stage) |
| Skeleton loader | `ui/Skeleton.tsx`, `ui/PageSkeleton.tsx` | present |
| Progress bar / ring | `ui/ProgressBar.tsx`, `ui/ProgressRing.tsx` | present (ring relocated this stage) |
| Avatar | `ui/Avatar.tsx` | present (relocated this stage) |
| Badge / Pill | `ui/Badge.tsx` | present |
| Stat block | `ui/StatBlock.tsx` | present |
| Chart wrapper (line) | `ui/ChartLine.tsx` | present (`ChartBar` deferred to Stage 5/6) |
| List row | `ui/ListRow.tsx` | present |
| Section header | `ui/SectionHeader.tsx` | present |

**Duplicates found: none.** There is exactly one implementation of every
primitive — the only inconsistency was *location*, fixed below.

## 3. Consolidation performed (Section 8)

Five primitives sat in `components/` root while the other 14 lived in
`components/ui/`. All five moved, with every importer rewritten:

| File | Importers updated |
| --- | --- |
| `Avatar.tsx` | Dashboard, Leaderboard, Profile |
| `EmptyState.tsx` | 14 views + `test/status.test.tsx` |
| `ProgressRing.tsx` | Dashboard, AchievementsPage + `test/ui.test.tsx` |
| `NumberStepper.tsx` (+ `.css`) | AdminPage, FocusPage, GoalsPage, Habits, HabitWizard |
| `MagneticButton.tsx` | AdminPage |

Result: 16 files updated, 0 stale references (enforced by test).

## 4. Token violations found and fixed

Section 7: "Color usage stays within existing theme tokens; new UI must consume
theme variables, never hardcode hex values."

| Location | Was | Now |
| --- | --- | --- |
| `views/Habits.css:290` (active weekday, text on `--accent`) | `color:#fff` | `color:var(--on-accent)` |
| `views/Habits.css:291` (weekday-5 active) | `background:#22a06b` | `background:var(--success)` |
| `views/Habits.css:292` (weekday-2 active) | `background:#e05252` | `background:var(--danger)` |
| `views/Habits.css:293` (weekday-6 active) | `background:#db9b2b` | `background:var(--warning)` |
| `views/ChecklistPage.css:155` (checked box) | `color: #fff` | `color: var(--on-accent)` |

`--on-accent`, `--success`, `--danger`, `--warning` all pre-exist in
`themes.css` (161 tokens total) and were already consumed elsewhere — no new
tokens were created and no theme palette was modified.

The two `--on-accent` fixes are correctness fixes, not cosmetic: 12 other files
already use that token, and on any theme with a light accent a hardcoded white
made this text invisible (Section 23: "Theme tokens consumed correctly in
both/all existing themes").

## 5. Hardcoded colour still present — justified exceptions

Frozen as per-file budgets in `designSystem.test.ts`; adding to any of these
fails the suite.

| File | Count | Why it is legitimate |
| --- | --- | --- |
| `themes.css` | 819 | token **definitions** — this is where hex belongs |
| `lib/theme.ts` | 72 | theme definition data |
| `lib/habitIcons.ts` | 12 | colour palette data |
| `HabitWizard.tsx` | 8 | per-weekday colour **data** |
| `lib/habitCategories.ts` | 6 | category colour data |
| `views/ActivityPage.tsx` | 5 | fallback palette when a habit has no colour |
| `ui.css` | 5 | Telegram + Google **brand** button colours (not themeable) |
| `App.tsx` | 2 | theme swatch preview (renders the theme's own colours) |
| `App.css`, `views/Profile.css` | 4, 2 | alpha **masks** — need an opaque channel colour |
| `lib/telegram.ts` | 1 | default avatar fallback |
| `views/LoginView.tsx` | 4 | Google logo SVG path fills (brand marks) |

## 6. Native browser controls

- Native `<select>` in JSX: **0** (`ui/Select.tsx` is a custom listbox; the
  only textual match was in its docstring).
- Native `type="date"` / `type="checkbox"`: **0** — `ui/DateField.tsx` and
  `ui/Switch.tsx` are used instead.
- Still native, **not** forbidden by Section 7, reported for later stages:
  `type="number"` ×4 (`components/calories/NutritionOnboarding.tsx`), and
  `type="time"` ×3 (`HabitWizard.tsx`, `views/AdminPage.tsx`). A
  `NumberStepper` exists but is not used in onboarding.

## 7. Tokens and layout

- 161 tokens defined; spacing is on the `--sp-*` scale (Section 7's 8px-based
  scale), radius/typography/shadow are tokenized.
- Section 8's `layout/` (`PageShell`, `DesktopSidebar`, `MobileBottomNav`) is
  **not** extracted: the sidebar and `<nav>` live inline in `App.tsx`
  (567 lines). Section 8 says to map onto the existing convention rather than
  force a rename in one pass, so this is logged as a follow-up, not done here.

## 8. Findings carried to later stages

1. **7 views have no `EmptyState`** — `CalendarPage`, `CaloriesPage`,
   `ChecklistPage`, `ConnectionsPage`, `LoginView`, `SettingsPage`,
   `WelcomePage`. Section 18 makes this a per-screen requirement, so it belongs
   to Stages 5/8/14/16/17, not Stage 2. Not silently fixed (Section 22).
2. **`MagneticButton` is used by exactly one view** (`AdminPage`). It is not a
   duplicate style — it layers cursor-follow motion on top of the shared `.btn`
   system — so it stays; flagged in case Stage 17 wants it folded in.
3. **Native `type="time"`** appears 3 times; consider `DateField` during the
   Settings/Habits polish stages.
