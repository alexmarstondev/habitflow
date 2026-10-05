# ZENTRA — UI & Motion Audit (Phase 0)

Audit date: 2026-09-26 · Repo: `C:\Users\Arsham\Projects\habitflow` · Branch: `main`
**Re-validated against HEAD `9b44670`** (four UI commits landed during the audit:
`992786c` sidebar mark, `c50c070` design foundation, `a1ef935` dashboard/mobile shell,
`9b44670` UI completion). Claims that changed after re-validation are marked **[updated]**.
Scope: `frontend/src/**`. Read-only inspection; no component code written yet.

> This is the Phase 0 deliverable required before any Phase 1+ work. Every claim below was
> verified by reading the file. Two claims from the first automated sweep were **wrong** and
> are corrected here (§1.1, §3.3).

---

## 0. Stack check (required before Phase 1)

```
dependencies : lucide-react, react, react-dom
devDependencies: @eslint/js, @testing-library/*, @types/*, @vitejs/plugin-react, eslint(+plugins),
                globals, jsdom, typescript, typescript-eslint, vite, vitest
```

**Animation library found: NONE.** `framer-motion` / `motion` / `gsap` / `react-spring` /
`auto-animate` are all absent. The project standardises on:

- **CSS transitions + keyframe animations** (`design-system.css`, `motion.css`, `os.css`, `ui.css`, per-view CSS)
- **View Transition API** (`document.startViewTransition`) — added in `d44b3c1` for theme switching
  (`frontend/src/lib/theme.ts:87-113`) and navigation (`frontend/src/App.tsx:282`)

**Consequence:** every `motion.div` / `AnimatePresence` / `layoutId` example in the rebuild
directive must be **ported to CSS** (transitions, `@keyframes`, and `view-transition-*`
pseudo-elements) rather than installing a second animation library. This also matches the
master directive's Appendix A instruction. `layoutId`-style shared-element motion is achievable
with CSS only in the cases that matter (see §4.4).

**Font:** already wired — `--font-sans: 'Vazirmatn', 'Inter', 'Estedad', …` (`themes.css`).
Per the directive's own instruction, **do not add a second font stack.**

### 0.1 Where the token layer actually lives (structural finding)

Token definitions are **not** in a neutral design-system file:

| File | Custom properties **defined** | Notes |
|---|---:|---|
| `themes.css` (`:root, [data-theme]` at L7-8) | **166** | the real token layer: colour, `--radius-*`, `--space-*`, `--shadow-*`, `--surface-*`, `--ring`, `--font-*` families. Per-theme blocks then override a few (e.g. `--radius-sm`: 10px base / 13px duolingo / 3px cyberpunk-2077). |
| `motion.css` | 12 | `--motion-fast/normal/slow`, `--ease-standard/emphasized/spring` (+2 added in Phase 1) |
| `index.css` | 3 | `--font-body`, `--font-display`, `--font-num` |
| `os.css` | 1 | `--ghost` |
| `design-system.css` | 0 → **18** | was a pure consumer; Phase 1 added the type scale + `--focus-ring` |
| `components/ui/ui.css` | 0 | pure consumer |

**Consequence for Phase 1:** the scale tokens the directive asks for are **already largely
present**, and the shared ones live in the `:root, [data-theme]` block — which is theme-neutral
(the per-theme blocks only override). The *frozen* part of `themes.css` is the per-theme
identity blocks, so the shared scale block is editable in principle; Phase 1 still avoided
touching `themes.css` entirely and only **added** new names in the neutral files, so no theme
value or identity was disturbed.

**Naming note for Phase 1:** the codebase already uses `--motion-fast/normal/slow` and
`--radius-card` / `--radius-dialog`, which do **not** match the directive's draft
(`--duration-fast`, `--radius-md`). Consolidating on one family is a decision for Phase 1;
I have not renamed anything.

> **RESOLVED in Phase 1.** The existing names were kept as canonical — `--motion-*` (142+62+24
> usages) and `--radius-xs/sm/control/md/card/dialog/xl/pill`. No parallel `--duration-*` or
> `--radius-md`-style duplicates were introduced, because a second name for the same value is
> exactly the drift this phase exists to remove. The directive's own wording supports this
> ("not enforcing these exact figures"). `--font-size-*` was used for the type scale because
> `--font-display` / `--font-body` already mean *font families* (12 and 0 usages, both live).

---

## 1. Problems found

> **§1 closed in M22–M23** (`5962f11`, `0737c49`, `ef93b21`, `420f6e8`, `65cbb7a`,
> `15229f0`), then re-verified by a full-viewport sweep — 19 routes × 360/390/430/1280/1440/
> 1920 = 117 fresh screenshots, zero overflow, zero stuck loaders, zero console errors.
> Item status:
>
> - **1.1** No bare `.skel` markup remains; every loading state renders `Skeleton`/`PageSkeleton`.
> - **1.2** Every dialog renders the canonical `Modal`. `lib/useFocusTrap.ts` gives the command
>   palette, onboarding and future modals Tab cycling, Escape, focus-in on open and focus restore.
>   NotificationCenter deliberately stays a non-modal popover (no `aria-modal`, no trap).
> - **1.3** One toast implementation (`useToast` + `Toast`); the `motion.css` copy is deleted.
> - **1.4** `role="progressbar"` now exists only inside `ProgressBar`.
> - **1.5** Achievements/Dashboard/Focus use `ProgressRing`; the Calories conic hack is long gone.
>   `Profile`'s `XPRing` stays bespoke and is documented in place — its centre shows level identity
>   (emoji + سطح + title), not a percentage, and it carries the Profile theme's ring strokes.
> - **1.6** `CompletionCheck` has an importer (`ChecklistPage`); the audit's "0 importers" was stale.
> - **1.7** Zero raw tab strips: Admin (section nav, group settings, leaderboard period) and the
>   Groups period strip now render `SegmentedControl`; `role="tablist"` appears only in
>   `SegmentedControl`/`Tabs`; dead `.period-tabs`/`.lb-tabs` CSS deleted. `ActivityPage`'s
>   `range-tabs` wrapper is a layout strip around an existing control, kept as designed.
> - **1.8** All block-level empty states render `EmptyState`; the few remaining caption-style
>   micro-copies (palette/notif/meal/viz/momentum/week) are deliberate, not duplicate components.
> - **1.9** The last dead `select` rules are gone from `design-system.css`, `index.css`, `ui.css`,
>   `FocusPage.css` and `CaloriesPage.css`. The unreachable `[data-theme='cyberpunk-2077'] select`
>   block stays: per-theme blocks are frozen by M11 and never render.
> - **1.10** `type="range"` exists only in `Slider`; the `input[type=time]` rows are intentional
>   admin/HabitWizard inputs.
> - **1.11** Range focus indicator, the suppressed `:focus-visible` and the Admin dialog role were
>   fixed earlier; the focus traps landed in M23.
> - **1.12** Page-level loaders are `PageSkeleton`; `Habits`' refresh spinner is a contextual row
>   spinner; `LoadingScreen` survives only as the App bridge loader (master 9.16).
> - **1.13** Token layer literal-free.
> - **1.14** One source each for API-error messages, day keys, focus minutes, percent and date labels.
> - **1.15** Lucide sizes snapped to the 14/16/18/20/24 scale; every remaining off-scale `size=`
>   prop belongs to a custom component (Avatar, ZentraIcon, BrandMark, CompletionCheck).
>
> The sweep itself found two defects outside this section, both fixed in `15229f0`: a 2px
> horizontal scroll on every shell page at exactly 360px (the topbar's fixed icon row plus the
> search button's automatic minimum size), and dialogs opening without focus moving inside them.

### 1.1 Loading skeletons that render nothing (corrected — highest severity) **[RESOLVED in M23]**
Eight files still render the legacy `className="skel …"` markup, but a precise search finds
**zero CSS rules for `.skel`** (the 21 apparent matches were all `.skeleton`, my new primitive).
The class was retired; the markup was not. `c50c070` added a *new* shaped-skeleton system
(`design-system.css:211-218`) but did **not** migrate these 8 call sites, so the problem persists.

- `views/AchievementsPage.tsx:24` · `AdminPage.tsx:112` · `CaloriesPage.tsx:244` ·
  `ChallengesPage.tsx:16` · `ConnectionsPage.tsx:113` · `GoalsPage.tsx:92` ·
  `Habits.tsx:384` · `Leaderboard.tsx:102`

*Correction: the first sweep claimed "`.skel` has no CSS rule anywhere" and separately implied
those skeletons were fine; both were wrong in different ways. The truth is worse than "duplicate":
these loading states are unstyled and therefore invisible.*

### 1.2 Duplicated dialogs — 10 hand-rolled implementations
`components/ui/Modal.tsx` exists and is correct, yet:

- `views/FocusPage.tsx:970`, `:989`, `:1014` (daily-report dialog duplicates `ReportModal.tsx:41`)
- `components/ReportModal.tsx:41` (no `aria-modal`)
- `views/GoalsPage.tsx:207` · `views/ChecklistPage.tsx:340` (file already imports `Modal`)
- `views/AdminPage.tsx:809` (no `role="dialog"` at all)
- `shell/Onboarding.tsx:44` · `shell/CommandCenter.tsx:72`, `:132` (no focus trap)

### 1.3 Duplicated toasts — 3 parallel implementations, 11 call sites
- `components/ui/Toast.tsx` (canonical, unused)
- `motion.css:325-339` — a second full `.toast` implementation
- `AdminPage.tsx:272,328,401,579,787,816` (6 independent `setTimeout` timers),
  `ChecklistPage.tsx:391`, `Habits.tsx:493`, `FocusPage.tsx:947`, `ConnectionsPage.tsx:111`,
  `SettingsPage.tsx:225`, `CaloriesPage.tsx:267` — all `xp-toast` / `inline-toast`

### 1.4 Duplicated progress bars — 11 sites **[partially improved by c50c070]**
Inline `role="progressbar"` usages dropped from 3 → **2**; the rest are still bespoke bars.

`CalendarPage.tsx:168` · `ChecklistPage.tsx:203` · `Profile.tsx:13` (`ProgressLine`) ·
`GoalsPage.tsx:116` · `Habits.tsx:380` · `Groups.tsx:174` ·
`ChallengesPage.tsx:91` · `CaloriesPage.tsx:277` · `AdminPage.tsx:956,968`

### 1.5 Duplicated progress rings — 4 sites
`Profile.tsx:16-33` (`XPRing`) · `AchievementsPage.tsx:40-48` ·
`CaloriesPage.tsx:275` (conic-gradient hack) · `FocusPage.tsx:863` (hardcoded `691.15` circumference).
`FocusPage`'s is arguably timer-specific and may stay, but must be documented as such.

### 1.6 Duplicated checkmarks — `CompletionCheck` is dead code
`CompletionCheck.tsx` has **0 importers**. Duplicated inline check paths at
`ChecklistPage.tsx:255` and `GoalsPage.tsx:130` (byte-identical SVG path).

### 1.7 Duplicated tab strips — 7 raw button groups
`AdminPage.tsx:89,224,430` · `CalendarPage.tsx:162` · `FocusPage.tsx:848` (has `role="tablist"`
but the buttons lack `role="tab"`/`aria-selected`) · `Habits.tsx:360`.
Vestigial double-strips (a `range-tabs` wrapper around an already-correct `SegmentedControl`):
`AchievementsPage.tsx:55`, `ActivityPage.tsx:236`, `ChallengesPage.tsx:35`.

### 1.8 Duplicated empty states — 15 sites
`AdminPage.tsx` ×7 · `Dashboard.tsx:177` · `Groups.tsx` ×3 · `AchievementsPage.tsx:67` ·
`ChallengesPage.tsx:41` · `ActivityPage.tsx:254,293` · `Profile.tsx:36` ·
`CalendarPage.tsx:168` · `ChecklistPage.tsx:218`

### 1.9 Dead CSS for controls that no longer exist **[updated: 3 → 1]**
`select { appearance: none }` + hand-drawn arrow gradients were duplicated in three files
(`design-system.css`, `index.css`, `views/CaloriesPage.css`). `c50c070` removed two; **one
stale copy remains** (`views/CaloriesPage.css:23`) even though **zero native `<select>` remain
in the app** (verified).

### 1.10 Native controls that remain
| Control | Location |
|---|---|
| `input[type=time]` | `AdminPage.tsx:307,316` · `HabitWizard.tsx:165` |
| `input[type=range]` | `FocusPage.tsx:930` · `GoalsPage.tsx:156` · `Profile.tsx:188,189,190` · `HabitWizard.tsx:173` |

### 1.11 Accessibility defects (Phase 33 material, found now)
- **Range sliders have no focus indicator at all**: `design-system.css` sets
  `input[type="range"]:focus { border: 0; box-shadow: none; }` and replaces nothing.
- **`:focus-visible` explicitly suppressed** with no replacement:
  `views/Profile.css:55-56`, `views/ChecklistPage.tsx:198,263`.
- `AdminPage.tsx:809` dialog has no `role="dialog"`; `CommandCenter.tsx:72,132` have no focus trap.

### 1.12 Full-screen / indefinite blocking loaders
`App.tsx:342,344,345` (brand loader, three gates — acceptable as a *bridge*, per master 9.16) ·
`Groups.tsx:93` (`در حال بارگذاری…` replaces the whole page) · `Profile.tsx:300` ·
`SettingsPage.tsx:161` · `Habits.tsx:497` (`RefreshSpinner`, indefinite) ·
`components/LoadingScreen.tsx:18` (infinite progress bar, no layout match)

### 1.13 Magic values inside the token layer itself
- `components/ui/ui.css:4` — `--on-accent,#fff` (only hardcoded hex in the file)
- `ui.css:9,100,144` — `border-radius:99px` ×3 although `--radius-pill` exists
- `ui.css:151` — `calc(var(--radius-sm) - 3px)` (magic offset inside a token)
- `ui.css:167` + `design-system.css:148,164` — literal `0 0 0 1px color-mix(...)` ring shadows
  duplicated instead of using the established `var(--ring)`

### 1.14 Duplicated business logic (Phase 34 — one source of truth per metric)
| Logic | Independent implementations |
|---|---|
| Persian digit conversion | **4 copies**: `ui/format.ts:4`, `CalendarPage.tsx:12`, `Habits.tsx:134-137`, `ActivityPage.tsx:40` — plus `toLocaleString('fa-IR')` in 7 more files, which adds **thousands separators**, so the same number renders differently per page |
| `fa()` rounding helper | `AnalyticsPage.tsx:31`, `Progress.tsx:29` (byte-identical) |
| Date label formatting | 6 separate `Intl.DateTimeFormat` definitions for the same day label |
| `new Date(\`${date}T12:00:00\`)` | 8 copies |
| ISO date template | 5 copies |
| Habit completion % | **6 formulas**, and only one of them clamps to 100 |
| Focus minutes → hours (`/60`) | 3 copies |
| `API error \d+: ` stripping | 8 copies |

### 1.15 Icon size scale is not a scale
313 `size={…}` usages across **27 distinct values**; **160 are off-scale** (not in
14/16/18/20/24). Largest offenders: `size={15}` (45 uses), `size={13}` (31), `size={12}` (19).
The primitives themselves deviate: `StatBlock.tsx:23` (12), `Select.tsx:109` (15),
`Toast.tsx:19` (15), `DateField.tsx:108,113,115` (15), `EmptyState.tsx:16` (19).

---

## 2. Existing components worth keeping as-is

These are already correct and theme-driven; keep, do not rewrite:

`components/ui/Select.tsx` (custom listbox, roving focus, keyboard, ARIA) ·
`components/ui/Modal.tsx` (Escape, backdrop, focus restore, bottom-sheet on mobile) ·
`components/ui/Switch.tsx` (`role="switch"`) · `components/ui/DateField.tsx` (Jalali grid, no native date input) ·
`components/ui/ProgressRing.tsx` (clamped, Persian digits) · `components/ui/ChartLine.tsx`
(CSS-only draw-in, no re-animation on re-render) · `components/ui/SegmentedControl.tsx` ·
`components/ui/Tabs.tsx` · `components/ui/ListRow.tsx` · `components/ui/StreakStrip.tsx` ·
`components/ui/PageTransition.tsx` · `components/ui/useIdempotentMutation.ts` ·
`components/ui/usePrefersReducedMotion.ts` · `components/Avatar.tsx` ·
`lib/theme.ts` `startViewTransition` path · `motion.css` view-transition keyframes.

---

## 3. Components to refactor (not replace)

1. `components/Avatar.tsx` — refactor to add `ringProgress` + `status`; the spec explicitly warns
   the initials fallback must never render tombstone text (already mitigated upstream by
   `public_display_name`).
2. `components/EmptyState.tsx` — extend to the spec's `icon / title / description / action` API
   (currently `title / description / action`).
3. `components/ProgressRing.tsx` — expose `strokeWidth` and a non-themed variant (Calories needs it).
4. `views/Profile.tsx` `XPRing` + `ProgressLine` — delete, delegate to primitives.
5. `components/ReportModal.tsx` — convert to `Modal`; keep its content.
6. `shell/Onboarding.tsx` + `shell/CommandCenter.tsx` — convert backdrops to `Modal`; these are
   shell-level, so confirm with the owner before refactoring (see §6).
7. `design-system.css` `.btn/.icon-btn/.empty-state/.inline-toast` — keep as the styling behind
   the primitives, but strip the now-dead `select` block.

---

## 4. Components that do not exist yet and must be built

1. **`Surface`** — required by Phase 4; nothing in the codebase has a surface-level abstraction
   (`card` classes are used ad hoc across 20+ files). This is the single biggest lever for
   "wall of bordered cards".
2. **Toast queue/store** — `Toast` exists but is stateless; Phase 2 requires one-visible-at-a-time,
   auto-dismiss with pause-on-hover.
3. **`Spinner`** — the spec's `Button` references it; currently `.btn-spinner` is a local keyframe.
4. **Shared active-indicator for `Tabs`/`SegmentedControl`** — CSS `::after` transform, not `layoutId`.
5. **`cx()` class-merge helper** — referenced by the spec's components; does not exist.
6. **Token layer** (Phase 1) — see §0.1. `--radius-*` and `--space-*` already exist but live
   inside the **frozen** `themes.css`; `--duration-*`, `--shadow-xs..lg` and the `--font-*` type
   scale (`display/h1/h2/h3/body/caption/label/metric`) do **not** exist and must go in a
   non-theme file. Also settle one naming family: existing `--motion-fast|normal|slow` vs the
   directive's `--duration-*`, and existing `--radius-card`/`--radius-dialog` vs `--radius-md`/`lg`.
7. **Range/time input replacement** — 7 native inputs remain and the range has no focus ring.
8. **Per-page skeletons** (Phase 12) — 8 pages still use dead `.skel` markup.

### 4.4 Shared-element motion without framer-motion
`layoutId` has no direct CSS equivalent. The two cases the directive calls out are achievable:
- **Tabs/segmented active indicator**: absolutely-positioned element moved with a
  `transform: translateX()` transition, measured from the active tab.
- **Card → detail**: a shared `view-transition-name` declared on the clicked card and the
  detail header, driven by the existing `startViewTransition` path already in `App.tsx`/`theme.ts`.

---

## 5. Exact files Phase 1+ will touch

**Phase 1 (tokens)** — `src/design-system.css` (add scale tokens), `src/components/ui/ui.css`
(consume them, remove magic values), `src/index.css`, `src/motion.css` (dedupe `.toast`).

**Phase 2 (component system)** — `src/components/ui/{Button,IconButton,Avatar,Surface,Toast,Spinner,Skeleton,EmptyState,Tabs,SegmentedControl,Modal}.tsx`, new `src/components/ui/cx.ts`, `ui.css`, plus `src/components/{Avatar,EmptyState,ProgressRing,ReportModal}.tsx`.

**Phase 3–5 (radius / surface / type)** — `ui.css`, `design-system.css`, `os.css`, `ui.css`(page),
`themes.css` (**tokens only — theme identities stay frozen**).

**Phase 6 (icons)** — all `views/*.tsx`, `shell/*.tsx` for `size=` normalisation.

**Phase 7–13 (motion/modals/loading/theme)** — `motion.css`, `ui.css`, `design-system.css`,
`components/LoadingScreen.tsx`, `lib/theme.ts` (transition only), `App.tsx` (shell-level only).

**Phase 14–18 (per page)** — `views/{Dashboard,ActivityPage,Progress,AnalyticsPage,FocusPage}.tsx` + CSS.

**Phase 19+ (features)** — out of design-system scope; see §6.

---

## 6. Open questions and blockers (need a human answer — do not guess)

1. **CONFLICT — the wolf logo.** This document says the wolf removal was a "mistake" and that the
   mark "must stay" (Phase 14). The master directive §9.1 says: *"The wolf-face icon currently sits
   beside the ZENTRA wordmark in both the sidebar and the top bar — remove it from both."*
   Commit `920a101` has just **restored** the wolf. **Resolution: leave the logo exactly as it is.**
   It is out of scope for this workstream and I will not touch it. Flagging the contradiction so it
   is a decision, not an accident.
2. **Activity/Analytics nav (Phases 15 & 17)** — the document explicitly says this is *undecided*
   and must not be merged into Progress without separate approval. Not touched.
3. **Phase 20 (Calories rebuild direction)** — the document says explicitly: *don't guess; get a
   screenshot and a concrete complaint first.* **Blocked** without that input.
4. **Visual QA (Phase 37, and "visually verify" in the execution rule)** — **no browser or
   screenshot tooling is available in this environment.** I can verify build/typecheck/lint/tests
   and can fetch the live URL, but I cannot honestly claim visual QA. Every phase's
   `VISUAL QA` line will be marked **pending human** unless a browser tool is provided.
5. **Uncommitted work in the tree** (must survive): `.dockerignore`, `.gitignore`,
   `backend/services/personal_os.py` (legacy Focus route now finalizes an open session instead of
   silently dropping it + XP), `backend/tests/test_personal_os.py` (regression test).
   This directive also forbids commit/push/deploy, which aligns.
6. **Shell-level refactors** (`Onboarding.tsx`, `CommandCenter.tsx`) — converting their backdrops to
   `Modal` touches the auth/command surface. The directive says *ask before replacing* when unsure
   whether something is intentional. **Confirm before I touch these two.**

---

## 7. Summary

The app is **not** missing a design system — it has one (`components/ui/`, 24 files, correct
behaviour, theme-token driven). It is missing **adoption** and **token discipline**. The
highest-value work in order:

1. Fix the 8 invisible skeletons (a real bug, not polish) — Phase 12
2. Land the Phase 1 token scale and delete the magic values — Phase 1
3. Build `Surface` + flatten nested cards — Phase 4 (biggest visual win)
4. Retire the 10 duplicate dialogs, 11 toasts, 11 progress bars, 4 rings — Phases 2/4
5. Unify the duplicated metric/format logic behind one source — Phase 34
6. Fix the 2 accessibility defects (range focus, suppressed `:focus-visible`) — Phase 33
7. Normalise the icon scale — Phase 6

Stack answer for the record: **no animation library installed; CSS + View Transition API is the
project's motion system.**
