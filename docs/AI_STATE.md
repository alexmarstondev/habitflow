# AI_STATE — ZENTRA execution state

> **This file is the source of truth for execution state.** Read it FIRST, before any other
> document and before trusting any conversation memory. It is updated and committed with every
> milestone. If it disagrees with your own recollection of the conversation, the file wins.
>
> Last updated: 2026-12-04 · Milestone: **production-readiness + design overhaul** ·
> Status: **theme-system rethink DONE; local verification complete, deploy blocked on
> Railway** ·
> Repo: **clean tree on `main` @ `35d79bd`, identical to `origin/main`** (nothing
> uncommitted, nothing to restore). Your `stash@{0}` ("unrelated backend WIP (not mine)")
> is untouched and is NOT mine.
>
> ⚠️ **RESUME HERE.** Read the bottom sections in order: *"Stage — local production
> verification + token-safe resume record"* (§A–§I: restart commands, verified results,
> honest BLOCKED list), then *"Stage — theme-system rethink"* (§J), *"Stage — web habit
> reminders"* (§K), then *"Stage — daily note UI"* (§L, the newest step).
>
> **Gates on this exact commit:** frontend `eslint` clean · production build clean ·
> **244/244** frontend tests (`vitest run --maxWorkers=2`; the default parallel pool is
> flaky on this loaded machine — different focus tests time out each run and all pass in
> isolation, so a red full run must be re-checked with `--maxWorkers=2` before believing
> it) · **512** backend tests. Production
> `https://zentraa.up.railway.app` is **404 (Application not found)** — blocked, not
> deployable from this machine (Railway OAuth 403, no `RAILWAY_TOKEN`).
>
> **This section supersedes the older note below it** (which described a tree held
> behind `origin/main`; the tree is now clean and current).
>
> | Commit | What changed |
> |---|---|
> | `a9b3581` | emerald identity + the redesign audit itself |
> | `753ad28` | full-width Home hero |
> | `69c899b` | `#0B0F0D` palette, shadow ladder, surface system |
> | `01f6f83` | Today's Mission + four domain-coloured metric rings |
> | `d1b0f44` | Quick Action subtitles; streak de-duplicated (one surface) |
> | `f51e5b7` | bare dashes in metric slots → honest empty states, product-wide |
> | `8c1023a` | this file, pointed at the redesign |
> | `93a114b` | **Habit OS**: mission ring + longest streak + month total |
> | `dbf89b8` | **Progress**: 30-day direction stated in a sentence |
> | `c7b4ce3` | **Deep Work**: the session's own subject inside the ring |
> | `e67197a` | **Nutrition Intelligence**: macro balance sentence (real 4/4/9) |
> | `374e2d3` | **Identity Page**: streak de-duplicated, record stated in a sentence |
> | `0aec18a` | deleted the dead "coming soon" Calories stub and its badge |

---
## 0. Source integrity (§2)

| Layer | Identity | State |
|---|---|---|
| Local worktree | `main` @ `01819ce` + **uncommitted Focus redesign** | **dirty on purpose** — see §3.2 |
| GitHub | `origin/main` @ `01819ce` | **behind local** by the held Focus work |
| Railway | `habitflow-production-ec72.up.railway.app` | **NOT DEPLOYED** — Railway edge answers `x-railway-fallback: true` / `Application not found`: no service exists behind the domain |

`LOCAL != GITHUB` ⚠️ (held Focus work, §3.2) · `GITHUB != RAILWAY` ❌ (blocked, see *Known blockers*).

Deployment path: **there is currently no deploy job.** The concurrent session replaced
`.github/workflows/deploy.yml` with a CI-only `verify` workflow (see *Concurrent session merge*),
and it has been left that way. Restoring auto-deploy is a deliberate human decision, not a
side effect of the redesign. The blockers are unchanged and still not solvable from this machine:
no `RAILWAY_TOKEN`, no project/service/environment variables, and the Railway API answers 403
behind Cloudflare, so the new project's coordinates cannot be discovered programmatically.

---

## 0.5 Concurrent session merge (2026-10-07)

Another agent session was pushing to `origin/main` while this session worked. On
push, `git` reported "fetch first"; `origin/main` had three commits that are not
mine — `8516ddd`, `250fe76`, `d7141b7`, all titled around the Home/Dashboard —
and a rewritten `.github/workflows/deploy.yml`.

What was actually different from the shared base `e42883f`:

| File | Change from the other session |
|---|---|
| `frontend/src/views/Dashboard.tsx` | Three successive Dashboard rewrites, ending in "restore stable dashboard implementation" |
| `frontend/src/views/Dashboard.css` | Large rewrite alongside it |
| `.github/workflows/deploy.yml` | Replaced with a CI-only workflow: `name: ci`, a `verify` job on push **and** pull_request, npm cache. **The entire Railway deploy job is gone**, including the `RAILWAY_TOKEN`/`PROJECT_ID`/`SERVICE`/`ENVIRONMENT` guard added in `930372f` |
| `docs/AI_STATE.md` | Their own status header (conflict, resolved by keeping both) |

Handling: merged with `git merge origin/main` rather than rebasing or forcing, so
neither side's work was discarded. The only conflict was the `AI_STATE.md` header
and it was resolved to record both. Nothing was force-pushed and no commit was
dropped. **Consequence to be aware of:** as of this merge the repository no longer
deploys to Railway on push — `deploy.yml` builds and verifies only. Restoring an
auto-deploy is a separate, explicit decision, because the directive governing that
other session forbids deploying without sign-off, and this session's standing
instruction is to deploy only once the new Railway account's token, project id,
service and environment exist. No deployment has been attempted.

---

## 1. Recovery audit (§1) — what previous models actually changed

Verified by reading source, not commit messages. `git log --oneline -20`, `git status`,
`git diff`, plus targeted greps of the real implementation.

### 1.1 History on `main` (28 commits, all pushed)

| Range | What it did | Verdict |
|---|---|---|
| `957449a` | XP events stamped with the schedule day so `xp_by_date` matches the ledger | **implemented** |
| `2ede6d1` `b61a268` `af5719b` | One toast, one confirm dialog, backdrops above shell chrome, one reduced-motion source, one navigation transition path | **implemented** |
| `8832f75` | One `PageSkeleton` across every view gate | **implemented** |
| `a8c7ef5` | Analytics moved behind a Progress tab, orphan `GoalsPage` deleted | **implemented** |
| `c503d50` `a5a656a` `5f101dd` `4da5e4d` | Home zero-states, truthful today-snapshot on habit create/delete, Habits + Checklist canonical primitives | **implemented** |
| `0ce5f95`…`c3615da` | Focus/Progress/Activity/Calendar canonical primitives, `toFaDecimal`, mobile chart-overflow fix, empty-page crash fix, timer-ring documented | **implemented** |
| `34fa5ea` `02af3c1` | Last two vestigial `range-tabs` wrappers removed | **implemented** |
| `5962f11` `0737c49` `ef93b21` | Audit §1.9 dead select CSS deleted · §1.14 single-source API errors / day keys / focus minutes · §1.15 104 lucide sizes snapped to the 14/16/18/20/24 scale | **implemented** |
| `420f6e8` `62638cf` `8ebd19f` `fce679e` `65cbb7a` | Focus trap hook + modal palette/onboarding · Groups period strip → `SegmentedControl` · Profile/Admin bars → `ProgressBar` · Admin's 3 raw strips → `SegmentedControl` · audit §1 closure + sweep evidence | **implemented** |
| `15229f0` | 2px horizontal overflow at 360px fixed at the source; dialogs now move focus in on open | **implemented** |
| `8e94e32` | `docs/UI_AUDIT.md` §1 closed out item-by-item | **implemented** |
| `4ad9f0a` | GitHub Actions deploy workflow + `DEPLOYMENT.md` documentation | **implemented** |
| `aa288d0` | Habit wizard's description/goal/reminder no longer discarded (the only genuinely missing piece from the abandoned branch) | **implemented** |

Nothing on `main` is a stub, a mock, or a cosmetic-only change. **No half-implemented or reverted
work exists on `main`.**

### 1.2 Work that existed only outside `main`

| Artifact | Finding | Action taken |
|---|---|---|
| `feature/profile-progress-polish` (worktree `habitflow.worktrees/attachment-pasted-text-1`) | Uncommitted design-system layer + backend persistence work, branch never merged (`856cccf` not an ancestor of `main`) | **Saved** as `d3a4b03` and pushed. Its one genuinely missing piece (habit description/goal/reminder chain) **ported** in `aa288d0` with a restart-persistence test. Its `components/Button.tsx` / `Card.tsx` / `Input.tsx` / `viewTransition.ts` were deliberately **not** ported — `main` already has the canonical `components/ui/Button`, `ui/Input` and `lib/viewTransition`; porting would create a second set of primitives. Its simpler `focus_xp_for_minutes` was **not** ported — `main`'s difficulty multiplier + test bonus are newer, porting would silently cut focus XP. |
| `zentra-deploy-20260926` (separate clone, branch `deploy/zentra-focus-profile-fixes`) | Stuck **mid-merge** with 4 unresolved conflicts (`App.tsx`, `LoadingScreen.tsx`, `lib/theme.ts`, `motion.css`); diverged 47 commits behind; its 244 "changes" are merge residue of a state the whole rebuild later rewrote | **Left untouched.** Not merged, not committed. Its unique commit `f5ec161` (official Zentra mark) is already in `main` via `Brand.tsx`. |
| `deploy/zentra-focus-profile-fixes` (remote branch) | 1 commit ahead of `main` (`f5ec161`), but equivalent content already present | No action |
| `railway/fix-deploy-bcc2db` (remote branch) | `8a8aae4` Dockerfile seed fix — already in `main` as `f26e630` (PR #3), `COPY seed/habitflow_data.json` + tracked seed file | No action |
| `agents/attachment-pasted-text-1`, `integration/redesign-into-main`, `integration/timer-fix` | **0 commits ahead of `main`** | No action |
| `habitflow-restore-58ed956`, `habitflow-restore-fead557` | Detached restore-point clones, clean, unpushed by design | Left as local restore points |
| `C:\Users\Arsham\Projects` (parent repo) | Unborn `master` staging 5 broken `mode-160000` gitlinks with no `.gitmodules` + 128 archive files | **Committed** as `469aca3` and pushed to new private repo `arshamsarlak-web/habitflow-workspace-archive`; nested repos unstaged and `.gitignore`d |

### 1.3 Feature state against the new directive (source-verified)

Implemented and verified by probe:

- **Navigation (§10)** — four groups in `lib/nav.ts` (Primary / Insights / Community / Account) with `ZentraIcon` glyphs and shortcuts; Analytics deliberately absent from nav and reachable as a Progress tab while the `/analytics` route still resolves.
- **Progress (§14)** — 8 tabs: overview, focus, habits, study, nutrition, consistency, xp, analytics.
- **Advanced Focus data model (§17)** — `backend/services/personal_os.py:37-48` derives `actual_seconds` / `actual_duration` from timestamps and keeps them separate from the planned duration; test-stat math (`tests_unanswered`, `correct_percent`) present.
- **Focus test statistics (§17)** — validated, with restart-survival coverage.
- **Audio (§18)** — ambience options and audio assets exist on disk.
- **Calories backend (§19)** — `/api/nutrition*` routes including a food search endpoint (no foods hardcoded in JSX).
- **Leaderboard (§21)**, **Telegram mapping (§23)**, **avatar upload (§25)**, **Settings sections (§26)**, **Connections center (§27)**, **Admin server-side guard (§29)**, **PWA manifest (§44)**, **`prefers-reduced-motion` (§41)**, **`docs/THIRD_PARTY_ASSETS.md` (§49)** — all present.
- **Daily Report (§48)** — `DailyReportDialog` has clipboard copy and `.txt` export.
- **Dependencies (§6)** — `animejs` ✅, `motion` ✅, `lucide-react` ✅, `@visx/*` for charts ✅, `gsap` ✗ (landing-only, not installed).
- **Shared UI (§7)** — 28 components in `components/ui/` including `ZentraIcon`, `PageSkeleton`, `SegmentedControl`, `ProgressBar/Ring`, `EmptyState`, `ErrorState`, `NumberStepper`, `Select`, `Switch`, `Tabs`, `Modal`, `ConfirmDialog`, `Toast`, `Avatar`, `ChartLine`. **Missing vs the directive's list:** `Textarea`, `Checkbox`, `Radio`, `Card`, `Sheet`, `Drawer`, `Popover`, `Tooltip`.

Gaps found (evidence-based, not assumed):

1. **§38 number formatting contradicts the shipped product.** The directive says UI numbers stay English digits; the app deliberately renders Persian digits through `lib/format.ts` (`toFaDigits`/`toFaDecimal`), a decision explicitly taken and committed earlier for a Persian-first product. **Needs an explicit ruling before any change.**
2. **§20 XP ledger is partial.** The ledger is real and already auditable: every award appends
   `{id, amount, reason, at, context_key?, chat_id?}` to `user.xp_events`, with `xp_total`,
   `xp_by_date` (schedule-day stamped) and `xp_keys` for idempotency, and a replayed
   `context_key` is a verified no-op. What is missing versus the directive is a *named*
   `source` field distinct from the free-text `reason`, and a documented path proving
   "current XP is reconstructable from the ledger". Milestone 14.
3. **§14/§15 charts** use `@visx` rather than Bklit; the directive permits Bklit *open-source* components but does not forbid an existing MIT chart layer.
4. **Appearance (§28)** is a Settings section (`/appearance` route → `SettingsPage section="appearance"`), not a standalone view file; needs a desktop full-width composition check.
5. **§7 missing primitives** (Textarea/Checkbox/Radio/Card/Sheet/Drawer/Popover/Tooltip) — only add what a real call site needs.
6. **§28/§51** need explicit viewport coverage for **768 and 1024**, which the earlier 6-width sweep (360/390/430/1280/1440/1920) did not include.

---

## 2. Milestone record

### Milestone 01 — Recovery / existing-change audit — **COMPLETE**

- **Current milestone:** 01 (complete) → next: 02
- **Status:** complete
- **Files changed:** none (audit only)
- **Files created:** `docs/AI_STATE.md`
- **Files removed:** none
- **What was implemented:** full recovery audit of `main`, every remote branch, both local worktrees and the parent workspace repo; source-verified feature matrix against directive sections 1–60; deployment source-integrity record.
- **Tests run:** none required (no code change) — suites last green at **421 backend / 100 frontend**
- **Build result:** green at `aa288d0` (`vite build` ✓, `frontend/dist` current)
- **Typecheck result:** green (`tsc -b` part of `npm run build` ✓)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** available and used — Playwright sweep of 19 routes × 360/390/430/1280/1440/1920 = **117 fresh screenshots, ALL PASS** (0 overflow, 0 stuck loaders, 0 console errors); plus targeted probes for admin strips, bars/aria, palette trap, onboarding focus. **Not yet covered: 768 and 1024 widths** (§40).
- **Remaining work:** milestones 03–29.
- **Exact next step:** Milestone 02 — persistence / data safety. Concretely: (1) run the persistence suites and record the baseline; (2) add the §46 golden test (planned 90 / actual 15 min, 20 questions, 12 correct, 5 wrong, 3 unanswered ⇒ attempted 17, accuracy 70.588235%) as a real backend test if not already present in that exact form; (3) extend `test_persistence_restart.py` coverage to the domains in §5 that have no restart proof yet (checklist, XP, achievements, groups, settings, avatar); (4) re-verify that no migration touches real records.
- **Important decisions:** (a) audit §1 "keep Persian digits" stands unless the user explicitly reverses it — flagging as a conflict rather than silently flipping it; (b) branch `feature/profile-progress-polish` preserved, only its missing backend piece ported; (c) stale clone `zentra-deploy-20260926` left mid-merge rather than "fixed", because its content predates the rebuild; (d) Railway deploy stays blocked on credentials rather than being faked.
- **Known blockers:** (1) **Railway deploy** — no service exists and the Railway API is 403 (Cloudflare) from this machine, so no token can be minted here; needs `RAILWAY_TOKEN` + `RAILWAY_PROJECT_ID` + `RAILWAY_SERVICE` in the repo, or a dashboard-created service connected to this repo. (2) Private repo Actions picked up its first job only after ~10 min queueing; the deploy path is therefore slow but functional.

### Milestone 02 — Persistence / data safety — **COMPLETE**

- **Current milestone:** 02 (complete) → next: 03
- **Status:** complete
- **Files changed:** `backend/tests/test_persistence_restart.py` (extended), `docs/AI_STATE.md`
- **Files created:** `backend/tests/test_focus_golden_invariants.py`
- **Files removed:** none
- **What was implemented:**
  - **§46/§17 golden invariants as executable proof** (`test_focus_golden_invariants.py`, 6 tests): planned 90 finished early at 15 must keep `planned_duration=90` and `actual_duration=15.0` apart (never `actual = planned`), and both survive a cold re-read; the 20/12/5/3 statistics case asserting `tests_attempted == 17`, `tests_unanswered == 3`, and the exact ratio `12/17 = 70.588235%` (stored to 4dp, asserted as a relationship so neither side is loosened); a mismatched explicit `unanswered` is rejected; impossible states (`correct+wrong > total`, negatives) are rejected; accuracy is `0` when nothing was attempted; a mid-session reload re-reads an intact active session and still finishes at 15 of 90 minutes. The clock is fixed with explicit `now_iso` values, so the golden numbers cannot drift with machine speed.
  - **§5 restart coverage extended** from 2 domains to 6: checklist (add + toggle, done state and category survive), XP ledger (award, idempotent replay of the same `context_key` after a restart, second distinct award, and the persisted `xp_events` carrying `id`/`amount`/`reason`/`at`/`context_key`), achievements (unlock timestamps persist rather than being recomputed on read), and identity/avatar (`username`, `display_name`, `photo_url`).
  - No production code was touched: every one of these behaviours already existed and was previously unproven, so the milestone bought regression protection rather than a behaviour change. No migration was run; real user data was never opened (all tests use scratch temp directories).
- **Tests run:** `pytest backend/tests` → **431 passed** (was 421; +6 golden, +4 restart). The two new files alone: 12 passed.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** N/A for this milestone — backend-only test work, no UI surface touched. (Playwright remains available for later milestones.)
- **Remaining work:** milestones 03–29.
- **Exact next step:** Milestone 03 — shared UI architecture. Concretely: (1) diff the 28 existing `components/ui/*` primitives against the directive's required list and only build what a real call site needs (`Textarea`, `Checkbox`, `Radio`, `Card`, `Sheet`, `Drawer`, `Popover`, `Tooltip` are absent — `Sheet`/`Drawer`/`Popover`/`Tooltip` should wait for a genuine consumer rather than being pre-built); (2) grep for browser-default controls still in the product (`input[type=checkbox]`, native `<select>`, native range outside `Slider`, browser-default audio) and convert real call sites; (3) verify no duplicate primitives remain; (4) re-run suites, update this file, commit.
- **Important decisions:** (a) the §38 Persian-vs-English digit conflict is still **unresolved and deliberately not acted on** — flipping digit rendering would silently change every number in the product, so it needs an explicit ruling; (b) XP ledger completeness deferred to milestone 14 rather than being patched here, because the existing ledger is already correct and idempotent; (c) golden accuracy asserted as an exact ratio plus the stored 4dp rounding instead of changing production precision for a test.
- **Known blockers:** unchanged — Railway deploy still needs `RAILWAY_TOKEN` + `RAILWAY_PROJECT_ID` + `RAILWAY_SERVICE` (or a dashboard-created service). Known flake: `focus.test.tsx` failed once on run 1 of the frontend suite and passed on re-run (timing-based, pre-existing).

### Milestone 03 — Shared UI architecture — **COMPLETE**

- **Current milestone:** 03 (complete) → next: 04
- **Status:** complete
- **Files changed:** `frontend/src/App.tsx`, `frontend/src/components/ReportModal.tsx`, `docs/AI_STATE.md`
- **Files created:** `frontend/src/test/uiInvariants.test.ts`
- **Files removed:** none
- **What was implemented:**
  - **§7 compliance verified by scan, not assumed.** Across all 188 source files: zero native `<select>`, zero `type="checkbox"`/`type="radio"`, zero `<dialog>`, zero `<audio>` elements, zero `window.confirm/alert/prompt` in live code, zero `div[role=button]` and zero dead `href="#"`. The eight raw `<textarea>` elements were **checked rather than "fixed"**: each is styled by parent-scoped CSS (`.report-modal textarea`, `.study-report-modal …`, `.pr-notes textarea`, `.wizard-field input/textarea`), so migrating them would have been churn, not a fix.
  - **One real duplicate removed.** `IconButton` existed but had **zero call sites** while the product hand-rolled `<button className="icon-btn" aria-label=…>` in 4 places (`App.tsx` profile / theme / notifications, `ReportModal`). All four now use the canonical primitive, whose mandatory `label` prop makes an unlabelled icon button impossible and which derives `title` from the label. The primitive is no longer dead code.
  - **The invariants are now enforced, not just true once.** `uiInvariants.test.ts` (6 tests) fails the build if a view reintroduces a browser-default control, re-declares `role="progressbar"` outside `ProgressBar`, re-declares `role="tablist"` outside `SegmentedControl`/`Tabs`, reintroduces `window.confirm`, or leaves a `components/ui` primitive unused. Sources are read through Vite's `import.meta.glob(..., '?raw')` so no Node types leak into the browser type environment (an earlier `node:fs` version forced a `tsconfig.test.json`, which then broke `useToast`'s timer typing — reverted rather than worked around).
  - **Deliberately not built:** `Sheet`, `Drawer`, `Popover`, `Tooltip` have no consumer anywhere; `Card`/`Stat`/`Chart` are already covered by `StatBlock`, CSS card classes and `ChartLine`; `Checkbox`/`Radio` are intentionally replaced by `Switch` and `role="radiogroup"` button groups. Creating empty primitives to satisfy a checklist would add surface area with nothing to serve it.
- **Tests run:** frontend **106 passed** (was 100; +6 invariant tests). Backend untouched by this milestone — 431 still green from milestone 02, and re-running it on a frontend-only change would prove nothing.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓ — tsconfig restored to its original shape after the experiment)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** Playwright probe of the top bar at 1280 and 390: exactly 4 icon buttons, every one with a non-empty `aria-label`, titles intact (`پروفایل`, `ظاهر و تم`, `اعلان‌ها`, `گزارش / پشتیبانی`), zero horizontal overflow at both widths; screenshots `shots/m03/topbar-{1280x800,390x844}` inspected — identical to before the refactor, with the notifications button gaining a title it previously lacked. Console output contained only the sandbox's blocked external CDNs.
- **Remaining work:** milestones 04–29.
- **Exact next step:** Milestone 04 — icon system / controls. Concretely: (1) verify `ZentraIcon`'s name map covers every icon meaning used in nav, Home and empty states, and that one glyph means one destination across sidebar / mobile bar / Home (the `lib/nav.ts` comment claims this — make it true or record the exceptions); (2) confirm zero emoji-as-icon and no hardcoded red/white icon colors outside theme tokens; (3) audit remaining ad-hoc icon wrappers (`add-btn`, `menu-backdrop`, `logout-button`) and convert only where a primitive genuinely fits; (4) run the invariant suite + visual probe, update this file, commit.
- **Important decisions:** (a) verified-then-left-alone beats refactor-by-default: three suspected §7 violations turned out to be correctly styled; (b) the invariant test is the durable artifact — earlier passes fixed these classes of defect by hand and nothing prevented regressions; (c) the self-matching hazard in a source-scanning test (its own regex literal counts as a hit) is handled by excluding test files from the scan, and lowercase internal helpers under `components/ui/` are excluded from the dead-primitive rule.
- **Known blockers:** unchanged — Railway deploy credentials still absent. Known flake: `focus.test.tsx` (timing).

### Milestone 04 — Icon system / controls — **COMPLETE**

- **Current milestone:** 04 (complete) → next: 05
- **Status:** complete
- **Files changed:** `frontend/src/components/ui/ZentraIcon.tsx`, `frontend/src/pages/Landing/sections/Rewards.tsx`, `frontend/src/pages/Landing/sections/Hero.tsx`, `frontend/src/views/Profile.tsx`, `frontend/src/ui.css`, `frontend/src/test/uiInvariants.test.ts`, `docs/AI_STATE.md`
- **Files created:** none
- **Files removed:** none
- **What was implemented:**
  - **§9 "one glyph, one meaning" verified across surfaces.** `lib/nav.ts` drives both the desktop `NAV_SECTIONS` and the mobile `MOBILE_NAV`, and every shared destination resolves to the same `ZentraName` in both; Home asks for names too (`<ZentraIcon name={icon}>` for quick actions, `EVENT_ICON[type] ?? 'activity'` for the timeline). `ZentraIcon` is the only concept→glyph map: one library (lucide), one stroke (1.7), one default size. No change was needed — the claim in that file's comment is now backed by evidence rather than hope.
  - **Emoji used as UI icons removed.** The landing gamification showcase rendered four badge emoji (🌱 ⭐ 🎯 💎) plus 🔥 in two places; all now render canonical glyphs. Three concepts had no name in the map, so `streak`, `perfectDay` and `target` were added to `ZENTRA_ICONS` rather than being imported ad hoc from lucide in the landing code.
  - **Hardcoded on-accent white removed.** `.telegram-btn` forced `color:#fff !important` while `.btn.primary` in the same file already uses the `var(--on-accent)` token; it now uses the token too, so the Telegram button follows theme text colour like every other accent surface.
  - **The rule is now enforced.** A seventh invariant test fails the build on any pictographic emoji outside three documented exemptions: theme swatches in `lib/theme.ts` (theme identity is frozen), the avatar-icon picker, and the `تقدیم به M 💜` dedication the product requires verbatim. Typographic marks (✓ ★ ♡) are explicitly *not* treated as emoji — they are part of the product's text voice, and 31 lines of them would otherwise have produced noise rather than signal. The avatar picker's inline array became a named `AVATAR_ICON_CHOICES` constant so the exemption targets something real instead of a line pattern.
- **Tests run:** frontend **107 passed** (was 106; +1 emoji invariant). Backend untouched — 431 green from milestone 02.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** Playwright on `/landing` at 1280 and 390: all 4 badges contain exactly one `<svg>` each and keep their Persian `title`s, the streak block renders glyph + `۱۲` with **0 emoji**, the hero chip likewise, zero horizontal overflow, **0 console errors**; screenshots `shots/m04/landing-{1280x800,390x844}` inspected — the streak chip reads correctly inside the product mock.
- **Remaining work:** milestones 05–29.
- **Exact next step:** Milestone 05 — app shell / navigation. Concretely: (1) confirm the four-group sidebar (§10) renders all groups at 1280/1440/1920 and that the mobile bar matches its first five destinations plus the overflow menu; (2) check the profile menu exposes exactly Profile / Settings / Appearance (§11) with no duplicated Connections or settings entries; (3) sweep 768 and 1024 widths, which no milestone has covered yet and which the directive explicitly requires; (4) probe keyboard traversal of the sidebar (shortcuts `G D`, `G H`, …) and verify the active state is consistent; (5) update this file and commit.
- **Important decisions:** (a) theme swatch emoji, the avatar picker and the dedication heart stay — they are content or frozen theme identity, not UI chrome, and the guard encodes exactly that rather than pretending the rule has no exceptions; (b) three new icon names were added to the canonical map instead of importing lucide directly in landing code, so the "one place" property survives; (c) Telegram's brand blue gradient stays (brand-accurate), only the text colour moved to a token.
- **Known blockers:** unchanged — Railway deploy credentials still absent. Known flake: `focus.test.tsx > computes accuracy to two decimals…` failed once and passed on two consecutive re-runs; it is timing-based and predates this work.

### Milestone 05 — App shell / navigation — **COMPLETE**

- **Current milestone:** 05 (complete) → next: 06
- **Status:** complete
- **Files changed:** `frontend/src/App.tsx`, `frontend/src/ui.css`, `docs/AI_STATE.md`
- **Files created:** none
- **Files removed:** none
- **What was implemented:**
  - **§11 profile menu.** The avatar opened Profile directly and the only path to the account area was hunting through the sidebar. It now opens a menu with exactly Profile / Settings / Appearance, each with its canonical icon, `role="menu"` / `role="menuitem"` and a click-outside backdrop. Connections is deliberately **not** in it — it already lives once in the sidebar's account group, and duplicating it is the exact failure §11 warns about (probe confirms one occurrence app-wide).
  - **Escape closes every anchored popover.** The theme menu, notifications and the mobile overflow menu could only be dismissed by clicking the backdrop — a keyboard trap in practice. One effect now closes all of them (and the new profile menu) on Escape. They stay non-modal: no focus trap, no scroll lock, which is correct for anchored popovers.
  - **A real off-screen bug, caught only by looking.** The menu passed every DOM assertion (3 items, correct roles, correct colours, 190×137, opacity 1) while sitting at x=1188…1378 in a 1280px viewport — 98px past the right edge, so most of every label was clipped. Cause: the trigger is the bar's inline-end child, so `inset-inline-end:0` anchored the menu's *left* edge and it grew off-screen. Now anchored with `inset-inline-start:0` (1038…1228, flush with the trigger). This is the clearest argument in the project so far for treating screenshots as evidence rather than decoration.
  - **§10/§40 verified, including the gap nobody had swept.** The sidebar renders four groups with the intended headings (پیگیری / بینش‌ها / اجتماع / حساب کاربری), 16 destinations, and the mobile bar matches its five primary destinations plus بیشتر, whose menu carries the remaining eleven — including ظاهر, so mobile and desktop have parity. The sweep was extended to the two widths the directive requires but no milestone had covered: **768×1024 and 1024×768**, giving 19 routes × 8 viewports = **155 fresh screenshots, ALL PASS** (0 overflow, 0 stuck loaders, 0 console errors). The `G T` chord and the menu both reach `/appearance`, and the sidebar active state follows navigation.
- **Tests run:** frontend **107 passed** (unchanged — this milestone is shell/CSS work). Backend untouched — 431 green from milestone 02.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** Playwright across three probes — desktop shell (groups, menu contents, Escape, chord, active state), mobile shell (bar parity, more-menu, Escape), and menu geometry/settled screenshots at 1280. Full 155-shot responsive sweep green at all eight widths.
- **Remaining work:** milestones 06–29.
- **Exact next step:** Milestone 06 — loading / global motion. Concretely: (1) verify no artificial delay remains anywhere (bridge loader gates only, skeletons matching final layout); (2) confirm the page transition path is single-sourced (View Transition + MotionConfig already cooperate — make sure no second path exists); (3) audit `motion.css` for leftovers from earlier passes (the toast copy is already gone) and confirm `animejs` is used for micro-motion only, with no duplicated animation engine in the bundle; (4) re-run the sweep, update this file, commit.
- **Important decisions:** (a) the profile menu is a *shortcut* to three destinations that remain in the sidebar — §11 asks for the menu, §11 also forbids duplicated settings, and a menu over an existing nav is not duplication; (b) popovers stay non-modal with Escape-only dismissal; (c) menu anchoring uses logical properties and must be verified visually, since over-constrained RTL abspos elements resolve silently and produce no error.
- **Known blockers:** unchanged — Railway deploy credentials still absent. Known flake: `focus.test.tsx` timing (passed on all runs this milestone).

### Milestone 06 — Loading / global motion — **COMPLETE**

- **Current milestone:** 06 (complete) → next: 07
- **Status:** complete
- **Files changed:** `frontend/src/os.css`, `frontend/src/App.css`, `frontend/src/test/uiInvariants.test.ts`, `frontend/src/test/focus.test.tsx`, `docs/AI_STATE.md`
- **Files created:** none
- **Files removed:** none
- **What was implemented:**
  - **No artificial delays (verified).** Every one of the ~30 timers in product code was classified: chart entrance sequencing, the modal's animation fallback, notification polling, toast auto-dismiss, theme-transition cleanup, and the achievement-unlock hold. The single 900ms timer in `LoginView` is a confirmation beat after the user returns from Telegram's deep link — it is not a load delay and does not fake content, so it stays with that rationale recorded.
  - **One transition path, deliberately.** `lib/viewTransition.ts` is the only navigation and theme transition entry (3 call sites), it honours reduced motion before touching the platform API, and it carries the fix for the `view-transition-name` stacking bug that used to cap every overlay beneath the bottom nav. **No `AnimatePresence` page wrapper was added**, even though §34 names Motion for page enter/exit: the platform View Transition already performs that transition, and §42 forbids duplicate animation engines. Motion stays in the chart layer exactly as the master directive assigned it, with `MotionConfig` at the root making the reduce-motion switch actually switch both systems.
  - **Anime.js is centralised, not scattered.** It is reached only through `lib/motion/anime.ts`; zero direct `animejs` imports exist elsewhere. GSAP is absent, which is correct — it is landing-only and the landing currently needs nothing it cannot do.
  - **Three duplicate `@keyframes` removed.** `habit-pop` and `habit-draw` were each defined **twice** in `os.css` (byte-identical copies), and `App.css` defined `aura-breathe` **twice with different bodies** — the earlier one could never apply, since the later definition always wins. Deletions were made brace-aware (keyframes nest braces, so a regex would have corrupted the files). Verified in a real browser: each name now loads exactly once and the animations in use still resolve.
  - **The duplication is now impossible to reintroduce.** An eighth invariant test fails the build if any file defines the same `@keyframes` name twice — scoped to a single file, since the same name in two files is a legitimate cascade.
  - **The recurring `focus.test.tsx` flake is fixed at its root, not documented away.** It typed digits one at a time into `NumberStepper` fields whose ceiling depends on a sibling's controlled state, so the clamp raced the assertion — roughly a coin flip per run, and it had failed in four separate milestones, undermining every "tests green" gate. The fields are now set in one shot with `fireEvent.change` and the clamp is awaited. **5/5 consecutive runs green.** The product behaviour was always correct; the test was the defect.
- **Tests run:** frontend **108 passed** (was 107; +1 keyframes invariant). Backend untouched — 431 green from milestone 02.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** Playwright confirms 48 keyframes load, `habit-pop`/`habit-draw`/`aura-breathe` exactly once each, Home animating with `pageEnter`/`shellFade`/`ui-grow`, no horizontal overflow, and only the expected unmocked-session 401s in the probe environment (the full sweep reports zero console errors). Screenshot `shots/m06/habits-1280x800`.
- **Remaining work:** milestones 07–29.
- **Exact next step:** Milestone 07 — Home. Concretely: walk §12 point by point on the live page — the five questions it must answer in ~5 seconds, the header (real avatar, name, today, level, XP, streak), one coherent Today block, exactly **one** next-action CTA derived from real incomplete state, no focus-session card (only a small active-session control), one meaningful weekly-trend chart with real data, a compact momentum block, and a recent-activity **timeline** rather than a card wall; then compare the desktop composition against the mobile single column instead of assuming they are the same layout; confirm `تقدیم به M 💜` sits in the sidebar footer; screenshot both widths and update this file.
- **Important decisions:** (a) View Transitions stay as the page-transition mechanism rather than adding Motion's `AnimatePresence`, because two engines doing one job is exactly the duplication §42 prohibits — recorded as a deliberate, reasoned deviation from §34's letter; (b) `animejs` remains a dependency with a single wrapper rather than being removed, since §6 assigns it micro-motion and milestone 16 (achievement unlock) is its natural consumer; (c) test determinism is treated as product work: a racy test is a defect with a 50% failure rate, not a footnote.
- **Known blockers:** unchanged — Railway deploy credentials still absent. **The `focus.test.tsx` flake is resolved**, so the suite is now deterministic across all milestones.

### Milestone 07 — Home — **COMPLETE**

- **Current milestone:** 07 (complete) → next: 08
- **Status:** complete
- **Files changed:** `frontend/src/views/Dashboard.tsx`, `docs/AI_STATE.md`
- **Files created:** none
- **Files removed:** none
- **What was implemented:**
  - **§12 audited point by point on the live page** (typed fixtures, 1280 and 390, full-page screenshots): the header carries the real name, avatar, Jalali today, level and streak; **one** next-action CTA ("ادامه بده") derived from real pending state; habits and checklist are merged into a single ✓/○ list rather than two competing blocks; there is **no** focus-session card (no active session ⇒ nothing shown); momentum shows current streak, best streak and weekly consistency; "this week" is a real line chart fed by `week_activity`; recent activity is a **timeline** with per-type icons and times, not a card wall; `تقدیم به M 💜` sits in the sidebar footer; and there are no invented names anywhere (scanned for "Deleted"/"DA"/"Builder"/"Rookie").
  - **Desktop is not a stretched mobile.** At 1280 Home is a deliberate two-column composition (momentum + today + next action + quick actions beside the week chart and the activity timeline); at 390 it is a single column that *reorders* — the Today block leads, momentum moves below the actions. Content is identical, hierarchy is not.
  - **Fixed: the calorie metric was advertising a feature nobody used.** `/api/nutrition/day` answers with a default 2000 kcal day for **every** user (verified against the real backend), so Home always showed "کالری ۰ / ۲۰۰۰" for a beta destination — §12 allows calories only when enabled or available. The stat is now gated on actual usage (logged calories, meal entries, favourites or recent foods) using signals already present in the `NutritionDay` type, so no API surface was widened. Verified in both directions: hidden for a user who never tracked calories, showing "کالری ۶۵۰ / ۲۰۰۰" once meals exist.
  - **Deliberately unchanged:** the "ثبت وعده" quick action still points at the beta page. That is discovery, not a fabricated metric, and the next-action logic already refuses to make calories the thing Home pushes toward — a comment in `Dashboard.tsx` records that.
- **Tests run:** frontend **108 passed** (unchanged — the gate is data-dependent and is verified by probe in both directions rather than by a unit test that would need the whole api layer mocked). Backend untouched — 431 green from milestone 02.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓ — the first attempt needed an explicit `nutrition &&` guard, caught by the compiler)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** four Playwright passes with **0 console errors** and no horizontal overflow at 1280 or 390: desktop and mobile full-page captures of Home, plus both calorie-gate variants. Screenshots `shots/m07/home-{1280x800,390x844}.png` and `home-{no-usage,with-usage}-1280x800.png`, all inspected.
- **Remaining work:** milestones 08–29.
- **Exact next step:** Milestone 08 — Activity. Audit `ActivityPage` against §13: ranges Today / Yesterday / This Week / This Month / Custom, all seven event types (focus, habit, checklist, calories, achievement, challenge, group), a real timeline, details on click, and no invented entries; confirm the Home timeline and Activity agree (§47), then screenshot and commit.
- **Important decisions:** (a) "the endpoint answered" is not the same as "the user is tracking calories" — availability is proven by data, not by a 200; (b) a beta destination may stay **discoverable** while its metrics stay **honest**; (c) the responsive difference on Home is reordering with identical content, which satisfies both the desktop and mobile clauses without duplicating markup.
- **Known blockers:** unchanged — Railway deploy credentials still absent. Suite is deterministic; no flake outstanding.

### Milestone 08 — Activity — **COMPLETE**

- **Current milestone:** 08 (complete) → next: 09
- **Status:** complete
- **Files changed:** `frontend/src/views/ActivityPage.tsx`, `frontend/src/ui.css`, `docs/AI_STATE.md`
- **Files created:** none
- **Files removed:** none
- **What was implemented:**
  - **Custom range actually built (§13).** The feed offered today / yesterday / week / month / **all**, but the API has always accepted `from`/`to` — the control simply did not exist. "همه" is now **سفارشی**, and choosing it reveals two canonical `DateField`s (Jalali pickers, not browser defaults) that send explicit bounds. Verified end to end: the request goes out as `range=custom&from=2026-09-07&to=2026-10-06`, and changing a date refetches. The named ranges still resolve server-side, so every client sees the same window. Range labels were also made precise (این هفته / این ماه instead of هفته / ماه).
  - **Range labels, dependency array and layout.** The fetch effect now lists `customFrom`/`customTo` in its dependencies (eslint had flagged it; picking a date must refetch). New `.activity-custom-range` rules stack the two pickers on narrow screens so the control cannot overflow at 390.
  - **Verified, not assumed (§13 remainder).** All **seven** event types are present and filterable with `aria-pressed` (فوکوس، عادت، چک‌لیست، کالری، دستاورد، چالش، گروه); the feed is a real timeline grouped under Persian day headings (دیروز، ۱۴۰۵ مهر ۱۲, …) with per-type icons and times; clicking an event opens a details modal carrying the real type, status and timestamp (and a route into the focus report); the type filter reaches the API as `types=focus`. §47 consistency holds by construction — Home and Activity read the same backend event feed, Home showing the five most recent and Activity the grouped, filterable window.
  - **Two "defects" that were not defects.** The first screenshot appeared to show `مجموع تمرین امروز: NaN ساعت` and `روزهای فعال: undefined` inside the day panel. Both were artefacts: my fixture omitted `total_focus_minutes` and the other summary keys the real backend always sends, and the label is actually **"فوکوس کل"** (focus total), which is the correct word for a window-wide sum. Re-run against a backend-shaped summary, the panel renders ۱۰.۷ ساعت / ۲۴۸۰ / ۶ / یکشنبه. Nothing in the app was changed to "fix" it — the type contract already guarantees those fields, so no defensive `?? 0` was added either.
- **Tests run:** frontend **108 passed** (unchanged). Backend untouched — 431 green from milestone 02.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓)
- **Lint result:** green (`eslint .` ✓ — the exhaustive-deps warning the new state introduced is fixed, not suppressed)
- **Visual QA result:** Playwright on `/activity` with **0 console errors**: five range tabs in the expected order, seven type filters, seven events across five day groups, the custom range exposing two date controls, and the details modal opening with real content. Screenshots `shots/m08/activity-custom-1280x800.png` and `activity-detail-1280x800.png`, inspected.
- **Remaining work:** milestones 09–29.
- **Exact next step:** Milestone 09 — Progress + single Analysis. Audit `Progress.tsx` against §14 (it already exposes eight tabs: overview, focus, habits, study, nutrition, consistency, xp, analytics) and §15 (real, interactive, theme-aware, RTL-safe charts with smooth dataset transitions rather than replayed entrances on range change); confirm no separate Analytics navigation exists anywhere, that `/analytics` only resolves as a deep route, and that the same focus numbers appear here and on Home (§47); then screenshot and commit.
- **Important decisions:** (a) "custom" replaces "all" rather than being added alongside it — five ranges is what the directive specifies, and an open-ended "everything" filter was the weaker option; (b) the frontend uses `from`/`to` that the backend already documented, so no API change was needed; (c) an incomplete fixture produced two alarming-looking numbers and neither was an app bug — the response was to fix the fixture and re-verify, not to patch the UI.
- **Known blockers:** unchanged — Railway deploy credentials still absent. Suite deterministic.

### Milestone 09 — Progress + single Analysis — **COMPLETE**

- **Current milestone:** 09 (complete) → next: 10
- **Status:** complete
- **Files changed:** `frontend/src/views/AnalyticsPage.tsx`, `frontend/src/ui.css`, `docs/AI_STATE.md`
- **Files created:** none
- **Files removed:** none
- **What was implemented:**
  - **§14 verified in full.** Progress exposes the eight required domains — نمای کلی، فوکوس، عادت‌ها، مطالعه، تغذیه، استمرار، XP و سطوح، تحلیل — each following the Current → Trend → Change template with a real delta and its window label (مقدار فعلی ۸۱٪، ‎+۳٫۱، امروز).
  - **One analysis system, proven rather than asserted.** `AnalyticsPage` accepts an `embedded` prop and Progress renders it **inside its own header and tab bar**; switching to تحلیل keeps the URL at `/progress` and reveals the analysis's own range tabs (۷ روز / ۳۰ روز / ۹۰ روز / یک سال) rather than navigating away. The `/analytics` deep route still resolves standalone, as the master directive requires, and **no nav item points at it** — analytics is reachable only through Progress.
  - **§15 confirmed in the chart engine.** `use-animated-series-path.ts` retains the currently displayed points and interpolates from the old path to the new one whenever the data signature changes, so a range or domain change is a smooth dataset transition rather than a replayed entrance animation; the clip-path reveal is a separate, mount-driven effect.
  - **Fixed: planned-vs-actual was two solid red slabs.** It was a `ChartLine variant="bar"` fed exactly two data points (برنامه / واقعی), so each bar claimed half the panel width, and it duplicated the two StatBlocks printed directly above it. The comparison is a ratio, so it is now drawn as the ratio it is — two canonical `ProgressBar`s measured against the planned time (۱۰۰٪ against ۹۳٪ in the fixture) — with an explicit guard so a zero plan reads 0 instead of NaN or Infinity.
- **Tests run:** frontend **108 passed** (unchanged). Backend untouched — 431 green from milestone 02.
- **Build result:** green (`vite build` ✓)
- **Typecheck result:** green (`tsc -b` ✓)
- **Lint result:** green (`eslint .` ✓)
- **Visual QA result:** Playwright at 1280 and 390 with **0 console errors**: eight domain tabs in order, the metric head with its delta, and the analytics tab embedding in place with six charts. Screenshots `shots/m09/progress-{overview,analytics}-{1280x800,390x844}.png`, inspected before and after the change — the two red blocks are gone.
- **Remaining work:** milestones 10–29.
- **Exact next step:** Milestone 10 — Focus. Audit the timer against §16: real, accurate, timestamp-based; start / pause / resume / finish / finish-early; an alarm with sound, volume, dismiss (dismiss must stop the sound immediately) and snooze where supported; and functional audio settings. Confirm an active session survives a refresh (milestone 02 added backend proof for persistence — the UI half still needs verifying), then screenshot and commit.
- **Important decisions:** (a) a two-value comparison is not a chart, and duplicating the numbers immediately above it in slab form is the kind of visual noise §58 calls out; (b) "one analysis system" is satisfied by one component with two entry points rather than two implementations, and the deep route stays for links while navigation keeps pointing at Progress.
- **Known blockers:** unchanged — Railway deploy credentials still absent. Suite deterministic.

### Milestone 10 — Focus — **COMPLETE** (verification milestone, no product code changed)

- **Current milestone:** 10 (complete) → next: 11
- **Status:** complete
- **Files changed:** `docs/AI_STATE.md`
- **Files created / removed:** none
- **What was implemented:** nothing to change — every clause of §16 was verified and holds:
  - **The timer is genuinely timestamp-based.** `lib/focusTimer.ts` derives remaining time from `deadlineMs - Date.now()` (never from a tick counter), tracks `startedAtMs`/`pausedSeconds`, persists to `zentra-focus-shared-v1`, and refreshes the document title once a second.
  - **Refresh survival proven end-to-end, not assumed.** With a server-side active session (25 minutes planned), a full page reload restored it: the ring showed **۱۸:۳۰ remaining**, "در حال اجرا", and the arc at roughly three quarters. 25:00 minus the ~6.5 minutes the session had genuinely been running matches the backend's own `actual_seconds`, so the two clocks agree.
  - **Controls work through a real click sequence:** pause (توقف موقت) turns into ادامه مطالعه and back, finish-early (پایان پارت) and cancel (لغو) are present, and the duration presets are correctly disabled while a session runs.
  - **Dismiss stops the sound immediately (§16's strict clause).** `acknowledgeFocusAlarm()` calls `stopFocusAlarm()`, which silences the ringing and closes the AudioContext and clears the repeat interval — source-verified, alongside one-shot / repeat / continuous alarm modes and an end-of-session sound stepper.
  - **Audio settings are real controls:** nine ambience tracks with favourites and library tabs plus a volume slider, exercised properly in milestone 12.
- **Tests run:** unchanged — **108 frontend / 431 backend** (no product code touched this milestone; both suites were green earlier in this session).
- **Build / typecheck / lint:** unchanged and green — nothing was modified to build.
- **Visual QA result:** Playwright on `/focus` at 1280 with **0 page errors**, screenshots `shots/m10/focus-restored-1280x800.png` and `focus-controls-1280x800.png`, both inspected: the restored timer, the ambience library, the alarm-mode switch, the dark-timer toggle and today's empty session state all render correctly.
- **Housekeeping:** an early probe started a real session against the dev backend; the session is no longer active (`/api/focus/sessions/active` → `session: null`), so no test residue remains in the user's dev account.
- **Remaining work:** milestones 11–29.
- **Exact next step:** Milestone 11 — Advanced Focus, the directive's flagship. Verify the pre-start fields (subject, topic, goal, duration, difficulty, has-tests) and the study part flow; confirm the planned-vs-actual split is what reaches storage (milestone 02 proved the arithmetic and restart survival in the backend, so this is the UI half); check the Test Review screen renders Total/Attempted/Correct/Wrong/Unanswered/Accuracy with the impossible-state refusals visible in the UI; confirm the study-distribution visualisation and the canonical `NumberStepper` replace any browser-native controls; verify the desktop two-column versus stacked mobile composition; then screenshot and commit.
- **Important decisions:** (a) a milestone that finds nothing broken is still a milestone — recording verified behaviour with evidence prevents the next session from re-auditing it; (b) the "no clock found" scare was my probe's leaf-text regex missing a timer split across elements, not a rendering failure — again, verify before changing anything; (c) probe-created server state is cleaned up rather than left for the user to find.
- **Known blockers:** unchanged — Railway deploy credentials still absent. Suite deterministic.

### Milestone 11 — Advanced Focus (flagship) — **COMPLETE** (one real defect fixed)

- **Current milestone:** 11 (complete) → next: 12
- **Status:** complete
- **Files changed:** `frontend/src/views/FocusPage.tsx`, `docs/AI_STATE.md`
- **Files created / removed:** none
- **What was implemented — the real bug: a phantom focus session could strand the user.** The page restores its timer from a local snapshot (`habitflow-focus-session-v1`) and used to set `phase='running'` from that snapshot's `deadlineMs` **without ever consulting the server**; the server-side restore effect then bailed out precisely because a session id was already present. So whenever a session ended somewhere else — another tab, a crash, a part completed elsewhere, or a session the backend had already closed — the next visit landed on a timer for something that no longer existed: duration presets locked, a phantom "finish part"/"cancel" row, and **no way to start anything new**. Two changes close it:
  - The server is now consulted before any local snapshot is trusted. If the backend reports no active session while a snapshot exists, the snapshot is discarded, the id is cleared and the page returns to idle — keeping the duration the phantom session had, so the user lands back on the plan they chose rather than a default.
  - `abort()` (cancel) now removes the snapshot key, so cancelling no longer leaves the residue that caused the strand in the first place.
  - Verified by planting a ghost snapshot against an empty server: before the fix the page showed a locked preset row and phantom session controls; after it, `snapshotGone=true`, `presetsDisabled=[false,false,false]`, no phantom controls, and "شروع" available again — and the Advanced Focus form renders, which it could not while the phantom session held the page.
- **Verified, not changed (§17 remainder):** there is no `type="number"` anywhere in the app — only `inputMode="numeric"` on the canonical `Input`/`NumberStepper` — so the browser's native spinners are gone as required. The pre-start form carries subject, part objective, part type (study / test / review / summary+test), duration (presets and a custom stepper) and the advanced toggle, and the milestone-02 golden invariants already pin planned-vs-actual and the test-review arithmetic, including the impossible-state refusals.
- **Tests run:** frontend **108 passed** (unchanged — the defect is a UI state machine, verified by probe). Backend untouched — 431 green.
- **Build result:** green · **Typecheck:** green · **Lint:** green (the exhaustive-deps warning my first version introduced was resolved by reading the duration from the existing ref rather than adding `preset` to the dependency array).
- **Visual QA result:** Playwright on `/focus` with **0 page errors**: `shots/m11/advanced-form-1280x800.png` (all pre-start fields, alarm modes, ambience library) and `recovered-from-stale-1280x800.png` (idle state after the phantom session was discarded), both inspected.
- **Housekeeping:** two sessions created by earlier probes were abandoned through the app's own PATCH endpoint, so the dev account has no active session (`/api/focus/sessions/active` → `session: null`). A lesson recorded for future probes: always end a focus probe by abandoning its session, and note that "active session" is scoped to the login session — a curl with a different cookie reports `null` while the browser sees one.
- **Remaining work:** milestones 12–29.
- **Exact next step:** Milestone 12 — Audio. Walk §18 against the soundscape module: multiple timer sounds (already ten alarms: زنگ شاد، ناقوس گرم، بوق دیجیتال، نسیم آرام …), the ten ambience categories with preview/play/pause/volume/loop, confirm no browser-default audio controls remain, verify volume actually reaches the gain node, and that a chosen ambience survives a reload.
- **Important decisions:** (a) the server is the source of truth for "is there a session" — local state may inform, never decide; (b) the fix keeps the phantom session's duration instead of resetting to 25, so recovery lands where the user left off rather than somewhere new; (c) the probe plants a real failure state rather than mocking it, because the defect only appears when local and server state disagree.
- **Known blockers:** Railway native GitHub deployment is active under ARSHAM MERCER → authentic-motivation/habitflow; no CLI token is required for the native source integration. — see *Known blockers* above; it cannot be filled from this machine. Suite deterministic.

### Milestone 21 — Appearance — **COMPLETE** (executed ahead of 12–20 on purpose)

> **Queue deviation, deliberate:** the user asked for visible design work rather than
> verification, so the design-visible milestones were pulled ahead of the audit-shaped ones.
> Order actually run: 01–11, **21**, then 16, 23, 19, 12–15, 17–18, 20, 22, 24–29. Nothing is
> skipped; only the sequence changed, and the queue below reflects what is still outstanding.

- **Current milestone:** 21 (complete) → next: 16
- **Status:** complete
- **Files changed:** `frontend/src/views/SettingsPage.tsx`, `frontend/src/ui.css`, `docs/AI_STATE.md`
- **What was implemented — the §28 violation, measured and fixed.** Appearance inherited the
  settings *form* width: `.settings-card` is capped at **620px**, and `.wide` only spanned grid
  columns without lifting that cap. The result was exactly what the directive forbids — a
  **578px** gallery floating in the middle of a 1440px screen, three 185px columns of previews.
  Now:
  - the appearance area is full width on desktop — **905px at 1280** (cards 185→**291px**) and
    **1062px / 4 columns at 1440** (cards 254px), measured in the browser;
  - the gallery tracks are larger (`minmax(224px,1fr)`, stepping down at 900px and 560px) so a
    preview is actually readable instead of a postage stamp;
  - the page gained a real header (APPEARANCE kicker, `ظاهر و تم` title, one-line rationale)
    instead of a bare bold label inside a form;
  - other settings cards keep their comfortable form width — the change is scoped to
    `.appearance-card` rather than to every `.wide` card, which admin panels also use.
  - Mobile is unchanged and verified: one column at 390px, no overflow at any width.
- **Tests run:** frontend **108 passed** (unchanged — layout-only change). Backend untouched.
- **Build / typecheck / lint:** all green.
- **Visual QA result:** Playwright at 390/1280/1440 with **0 page errors**; screenshots in
  `shots/m21/`, the 1440 full-page capture inspected — 18 previews, the active theme ringed and
  checked, mode switch and motion/sound/density controls all correct.
- **Remaining work:** 12–20, 22, 24–29.
- **Exact next step:** Milestone 16 — merge Challenges and Achievements into the single
  destination §22 requires (two tabs: فعال / دستاوردها), removing the duplicate sidebar and
  mobile-bar entries, with challenge statuses (upcoming/active/completed) and achievement
  states (locked/in-progress/unlocked) rendered as specified.
- **Important decisions:** (a) width was lifted on a scoped class rather than globally, because
  the same `.wide` modifier is used by admin panels and the security form; (b) the gallery's
  mobile layout is untouched — "desktop ≠ enlarged mobile" cuts both ways.
- **Known blockers:** Railway native GitHub deployment is active under ARSHAM MERCER → authentic-motivation/habitflow; no CLI token is required for the native source integration..

### Milestone 16 — Challenges + Achievements — **COMPLETE** (two destinations merged into one)

- **Current milestone:** 16 (complete) → next: 23
- **Status:** complete
- **Files changed:** `frontend/src/views/CompetitionPage.tsx` (new),
  `frontend/src/views/ChallengesPage.tsx`, `frontend/src/views/AchievementsPage.tsx`,
  `frontend/src/App.tsx`, `frontend/src/lib/nav.ts`, `frontend/src/shell/Sidebar.tsx`,
  `frontend/src/ui.css`, `frontend/src/views/Profile.tsx`, `docs/AI_STATE.md`
- **What was implemented — §22.** Challenges and achievements were two full pages with their
  own headers, their own route and **two sidebar entries plus two bottom-bar entries** — four
  ways into what is one subject. Now there is one destination, `رقابت و افتخار`, with the
  canonical `Tabs` primitive over two tabs:
  - both panels keep their own body, filters and summary — only the page header, the tab bar and
    the route moved up into `CompetitionPage`, so nothing was rewritten to merge them;
  - the sidebar and the mobile bar lost the duplicate `دستاوردها` entry (verified absent) and
    the social group gained the space;
  - the URL stays truthful: `/challenges` selects چالش‌ها and `/achievements` selects دستاوردها,
    so refresh, the back button and Profile's "see all achievements" link all land on the panel
    the user expects instead of collapsing onto the challenges tab;
  - the one remaining nav entry lights up for both tabs through one `navOwner()` rule in
    `lib/nav.ts` instead of three copies of `view === key` (sidebar, bottom bar, and the alias
    mapping they all share);
  - `G V` still reaches the achievements tab. The hint is gone from the sidebar (one entry, one
    hint) but the chord was deliberately kept, because silently killing a working shortcut is a
    regression nobody would notice until it was muscle memory.
- **Tests run:** frontend **108 passed** — including `achievementsUnlock.test.tsx` and
  `ratioSurfaces.test.tsx`, which render the two panels directly and needed no changes.
  Backend untouched. Build, typecheck and lint green.
- **Visual QA result:** Playwright at 390/1280/1440, **0 page errors, no overflow** at any width:
  - `/challenges` → one header, `چالش‌ها*` selected, 5 challenge cards, 4-button status filter;
  - tab click → path becomes `/achievements`, 16 achievement cards + summary ring, 0 challenge
    cards, sidebar still highlights `رقابت و افتخار`;
  - back button → `/challenges` with `چالش‌ها` selected again;
  - Profile's "see all" link → `/achievements` with `دستاوردها` selected;
  - screenshots in `shots/m16/` (`challenges-*`, `achievements-*`), 1440 pair inspected.
- **Investigated and dismissed:** two cards read `???` — that is the intentional secret-achievement
  mask (`backend/domain/achievements.py` hides locked secrets, asserted by two backend tests), not
  corrupt data. The `❔` glyph shows as `?` only because the headless browser lacks that emoji.
- **Remaining work:** 12–15, 17–20, 22, 24–29.
- **Exact next step:** Milestone 23 — Login. Rebuild the auth screen as the product's front door:
  real value framing above the fold, no fake social proof, one primary action, and a genuine
  error/recovery path; then verify guest → login → post-login handoff.
- **Important decisions:** (a) merging *routes* would have been less code but would have made the
  back button lie, so both paths resolve to one component that keeps the tab in the URL; (b) the
  merged label names the subject (`رقابت و افتخار`) instead of repeating one tab, so the single
  entry does not look like the challenges page with a missing feature.
- **Known blockers:** Railway native GitHub deployment is active under ARSHAM MERCER → authentic-motivation/habitflow; no CLI token is required for the native source integration..

### Milestone 23 — Login — **COMPLETE** (one systemic encoding bug fixed, two mobile defects fixed)

- **Current milestone:** 23 (complete) → next: 19
- **Status:** complete
- **Files changed:** `backend/api.py` (32 lines), `frontend/src/ui.css`,
  `backend/tests/test_persian_text_integrity.py` (new), `docs/AI_STATE.md`
- **The defect that mattered, found by using the screen instead of reading it.** A wrong password
  returned **mojibake**: `Ø§ÛŒÙ…ÛŒÙ„ ÛŒØ§ Ø±Ù…Ø² Ø¹Ø¨ÙˆØ± Ø§Ø´ØªØ¨Ø§Ù‡ Ø§Ø³Øª.` Byte-level inspection
  showed the damage was already in the JSON body, so this was never a browser-decode problem:
  **29 error strings in `backend/api.py` had been saved after being decoded as cp1252.** Every one
  is user-facing — wrong password, email already registered, invalid date, invalid Jalali month,
  rate limited, admin-only, report/feed not found, report already sent, invalid timezone,
  experiment-id charset, subscription limit. The whole class is now correct Persian:
  `ایمیل یا رمز عبور اشتباه است.`, `تاریخ باید با فرمت YYYY-MM-DD باشد.`, `تلاش‌های زیاد. …`.
  ZWNJ survived the repair intact (`تلاش‌های`, `می‌تواند`), as did the emoji in the daily-report
  notification (`🧪`, `🕒`, `✅`), and two damaged comments in `App.css` were repaired too.
- **The repair, and why it was safe.** Inverse at the byte level: every character in a damaged run
  still carries its original single byte as its code point (including U+0080–U+009F, which is how a
  ZWNJ arrives as `â` + `€` + C1), so the bytes map straight back and decode as UTF-8. Real Persian
  is above U+00FF and cannot survive a cp1252 encode, so the transform can never touch healthy text.
  latin-1 was tried first and rejected: it has no 0x83/0x9C/0x80, which is why `سلام` came back
  containing `ƒ`.
- **The guard (`test_persian_text_integrity.py`, 4 tests).** Scans backend `.py` and frontend
  `.ts/.tsx/.css` for the same damage, asserts the real HTTP path answers a wrong password in
  Persian, and — the part that matters — **falsifies its own detector**: it re-creates the damage
  the way the editor did and requires the detector to catch it, including the ZWNJ case. The first
  version of this guard looked for C1 control bytes and matched **nothing**, because this
  particular corruption contains none; run against the pre-fix file from git, the shipped detector
  flags exactly the 29 damaged lines and the fixed file flags zero.
- **Mobile login, measured before and after at 390×844.** `.auth-mobile-brand` duplicated the brand
  that `.auth-visual` already shows directly above it, so every phone-sized login opened with the
  logo twice. And `.auth-visual` kept `min-height:330px` while its product preview is
  `display:none` there, reserving an empty band above the form. Now one brand block, and the visual
  hugs its content: **330 → 185px**, page **1143 → 936px**, with the submit button now inside the
  first screen instead of below the fold. Desktop is untouched (1440 and 1280 remain exactly one
  screen with no scroll, 900px/800px).
- **Checked and left alone:** the welcome heading reads `یک قدم` / `به خودت نزدیک‌تر` across a
  `<br />`, so the missing space in `textContent` is not a rendering bug; Google stays hidden
  because the backend does not report it as available (§9.15); the Telegram single-use-code flow,
  its four states and the guest path were already correct and are unchanged.
- **Tests run:** backend **435 passed** (431 + 4 new). Frontend **108 passed**, build, typecheck and
  lint green. Verified end-to-end through the production build served by `backend.production`, since
  dev builds substitute `DevLogin` for the real screen.
- **Environment note:** the production entrypoint's bot thread dies on
  `telegram.error.Conflict` when another instance is polling, so the QA server was started with
  `BOT_TOKEN` empty — `production.py` gates the bot on it, and the HTTP side is unaffected.
- **Remaining work:** 12–15, 17–20, 22, 24–29.
- **Exact next step:** Milestone 19 — Profile. Audit the profile page against §24 for desktop
  composition (it currently stacks a heatmap, XP ring, achievements and stats in one column) and
  fix the real layout defects found.
- **Important decisions:** (a) the encoding repair was done as a verified byte-level transform
  rather than by hand-editing 29 strings, because a hand edit reliably misses one and leaves the
  class alive; (b) the detector ships with a self-falsification test because a guard that matches
  nothing is indistinguishable from a clean bill of health.
- **Known blockers:** Railway native GitHub deployment is active under ARSHAM MERCER → authentic-motivation/habitflow; no CLI token is required for the native source integration..

### Milestone 19 — Profile — **COMPLETE** (five real defects fixed, one systemic)

- **Current milestone:** 19 (complete) → next: 12
- **Status:** complete
- **Files changed:** `frontend/src/App.css`, `frontend/src/views/Profile.css`,
  `frontend/src/views/Profile.tsx`, `frontend/src/os.css`, `docs/AI_STATE.md`
- **1. The stat row had a guaranteed ragged hole.** `.stat-tiles` was
  `repeat(3, 1fr)` holding **five** tiles, so every desktop render left an empty
  sixth cell — and the empty cell was visibly framed, because each tile carried
  its own surface and `border-right: 2px solid var(--red-soft)`. Five bordered
  cards became **one surface with internal dividers**: 5 across on desktop,
  folding to 3 (≤900px) then 2 (≤520px) with the divider rules moving with the
  grid so no cell is left doubled or stranded. Two stale media rules that also
  declared `.stat-tiles` column counts were corrected rather than left to fight
  the base rule.
- **2. The weekly-focus chart drew one value as a different object.**
  `.pfw-day i` used `border-radius: var(--radius-pill)`, so the tallest day
  rendered as a 60%×110px lozenge that dwarfed the other six hairlines — a bar
  chart where one bar looked like a pill. Radius is now `--radius-xs`.
- **3. The 180-day heatmap did not fit a phone.** `.heatmap` is `width:max-content`;
  at the canonical `--heat-cell-size: 13px` plus 4px gaps, 26 columns measure
  **454px**, so on a 390px viewport the grid started at **x = −87** — the year was
  only reachable by scrolling the card sideways. Below 560px the cells drop to
  10px with 2px gaps: the same 26 columns now measure **322px and sit fully
  on-screen**.
- **4. The heatmap card was half empty on desktop.** The grid is content-sized
  while `.heatmap-scroll` stretched to the full 1112px column, leaving ~600px of
  dead space beside it. The wrapper now hugs its content (`width:max-content;
  max-width:100%`), so the border frames the data instead of framing emptiness.
- **5. Achievements had no empty state.** With zero unlocked achievements the
  page rendered two section headers and their "see all" buttons facing an empty
  grid. It now renders the canonical `EmptyState` — trophy, copy, and a real CTA
  into the merged achievements tab.
- **6. Systemic, and it affected every page: the FAB was on desktop.** `.btn` sets
  `display`, so `.mobile-only{display:none}` tied on specificity and **import
  order** decided the winner — the mobile FAB stayed visible at 1440px, floating
  over the account card. This is the same class of bug already documented for
  `.heat-cell`. The utility now also names the button case
  (`.btn.mobile-only`), raising specificity so it wins regardless of order.
- **Tests run:** frontend **108 passed**, build, typecheck and lint clean. Backend
  untouched. Visual QA at 390/768/1280/1440 with **0 page errors and no overflow**.
- **Deliberately left alone (not named as broken, and §5 rule 7 applies):** the
  Season card renders with only a title and one line when `season.top` is empty;
  the hero sub-line repeats "امتیاز رشد" next to the XP ring. Both are flagged
  below rather than silently redesigned.
- **Exact next step:** Milestone 12 — Audio. Walk §18/Phase 19 against the
  soundscape module: ten alarm sounds, the ambience categories with
  preview/play/pause/volume/loop, confirm no browser-default audio controls
  remain, that volume reaches the gain node, and that a chosen ambience survives
  a reload.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment.

### Milestone 12 — Audio — **COMPLETE** (three risks verified clean, one real gap closed)

- **Current milestone:** 12 (complete) → next: 13
- **Status:** complete
- **Files changed:** `frontend/src/views/FocusPage.tsx`, `docs/AI_STATE.md`
- **The three risks the directive names, verified in source rather than assumed:**
  - **No browser-default audio controls anywhere.** A repo-wide scan for `<audio`,
    `controls`, `new Audio`, `AudioContext` found **no** `<audio controls>` element, no
    `<select>`, and no checkbox — including on the Focus screen itself. Playback is Web Audio
    plus programmatic `HTMLAudioElement` (`.element.volume`), driven by the project's own tiles.
  - **Volume really reaches the gain node.** Synthesised ambience sets
    `master.gain.value = muted ? 0 : volumeFor(key)`; file-backed tracks set
    `asset.volume = muted ? 0 : volumeFor(key)`; changing the slider re-applies live to
    whichever node is playing, and mute zeroes it. The end-of-timer alarm scales its gain peak
    from `getFocusAlarmSettings().volume`.
  - **A chosen ambience survives a reload.** Per-track volumes, favourites, loop flags and alarm
    settings are all persisted through `lib/soundscape.ts` and rehydrated on mount
    (`loadTrackVolumes()` seeds state).
- **The real gap, now closed: no category filter.** Phase 19 asks for a "category-filterable
  grid" of ambience, and the panel showed all nine tracks in one flat two-column list — a wall to
  scan. It now has the canonical `SegmentedControl` over four groups chosen by what a listener is
  actually deciding between (طبیعت / فضای داخلی / نویز), not by the internal `SoundCategory`
  enum. `SoundCategory` is untouched; the groups are a presentation mapping.
- **Tests run:** frontend **108 passed**, build, typecheck and lint clean.
- **Visual QA:** `/focus` at 1440 and 390 with **0 page errors and no overflow**. Tile counts
  measured through the real UI: **9 → 3 / 4 / 2** across the groups, screenshot in `shots/m12/`.
- **Left alone deliberately:** the alarm row is four fixed options, not a picker, and the alarm
  preview button shares the ambience preview affordance. Both are specified and working; adding a
  picker would be scope creep.
- **Exact next step:** Milestone 13 — Calorie Tracker beta. Per the final directive this is a
  **restyle/polish target, not a rebuild**: the onboarding gate, ring, Persian food search with
  favourites/recent, custom-food creation and per-meal editing already exist. Confirm no
  hardcoded food list, real Iranian portion units, and no fake numbers.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `.github/workflows/deploy.yml` no longer contains a
  deploy job after the concurrent-session merge — see §0.5.

### Milestone 13 — Calorie Tracker (beta) — **COMPLETE** (a whole built feature was unreachable)

- **Current milestone:** 13 (complete) → next: 14
- **Status:** complete
- **Files changed:** `frontend/src/App.tsx`, `frontend/src/lib/nav.ts`,
  `frontend/src/ui.css`, `docs/AI_STATE.md`
- **The find: `/calories` served a "coming soon" placeholder while the real
  feature sat behind it, fully built.** `App.tsx` imported `views/CaloriesSoon.tsx`
  (23 lines) and routed `/calories` to it, while `views/CaloriesPage.tsx` — the
  onboarding gate, ring chart, Persian food search with favourites/recent, custom
  food creation and per-meal editing — was **never routed at all**. The nav item
  also carried a `soon: true` badge. The whole feature was dead code that no
  route could reach.
- **Verified it was safe to expose before exposing it**, rather than swapping a
  placeholder for a crash: all eleven `/api/nutrition/*` endpoints exist, and
  read-only calls for the test account return **200** with real seeded Persian
  foods (`آب`, 250 g glass, 0 kcal) and honest zeros for an empty day.
  `/api/nutrition/profile` returns `profile: null`, which is exactly the
  condition §9.7.2 requires to gate the whole screen behind the wizard — so the
  gate the user now sees is real missing-data handling, not an error state.
- **What changed:** the route now renders the real `CaloriesPage`, and the nav
  item lost its `soon` badge. `CaloriesSoon.tsx` is left on disk but unreferenced
  rather than deleted, per §5 rule 7 — flagged here for a human call.
- **Second defect found by looking at it: the wizard had no CSS at all.**
  `.nutrition-onboarding` matched **no rule in the entire codebase**, so the
  first-run screen was a two-field form stretched full-bleed into a 1440px
  viewport with roughly 800px of dead space beneath it — the "giant empty area"
  the directive rules out by name. It is now a bounded, centred card
  (`min(100% - 32px, 560px)`) with a real step indicator, field stack, summary
  block and a spaced action row, tightening further under 640px. Side-by-side
  screenshots in `shots/m13/` show the difference at 1440 and 390.
- **Not verified, deliberately:** completing the wizard to the main calorie
  screen would write a nutrition profile into the dev store, so it is left to the
  persistence-flow milestone (28), which walks Calories explicitly. Read-only
  endpoint health is recorded above.
- **Tests run:** frontend **108 passed**, build, typecheck and lint clean. Backend
  untouched. Visual QA at 1440 and 390, **0 page errors, no overflow**.
- **Exact next step:** Milestone 14 — XP/Levels. The directive ties this to the
  live 1368 anomaly: confirm every displayed XP total is reconstructable by
  summing that user's `xp_events`, and report which failure mode produces an
  inflated total rather than adjusting the number.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestone 14 — XP / Levels — **COMPLETE** (the 1368 anomaly's mechanism found and made reportable)

- **Current milestone:** 14 (complete) → next: 15
- **Status:** complete
- **Files changed:** `backend/domain/xp.py`, `backend/tests/test_xp_audit.py` (new),
  `docs/AI_STATE.md`
- **The anomaly is not reachable from here, and that is the honest finding.** The
  local store holds **two** users, both with `xp_total = 0` and **zero** `xp_events`;
  the 1368 total belongs to production data, which is not accessible without the
  new Railway credentials. So the number was **not** adjusted, guessed at, or
  "corrected" — per 0.8, which asks which failure mode produced it.
- **What the implementation shows instead — a concrete mechanism, not a guess.**
  `UserXPAccessor.total()` returns the fast aggregate `xp_total`, which accumulates
  without bound, while `xp_events` is capped at `rules.MAX_XP_EVENTS_KEPT = 500` and
  **the oldest events are deleted** once the cap is reached
  (`del events[: len(events) - MAX_XP_EVENTS_KEPT]`). So any user past 500 XP events
  has a displayed total their event log **cannot rebuild** — section 9.8's
  auditability rule stops holding, and until now nothing in the product said so.
  That is a sufficient explanation for "a total the log does not add up to" that is
  not an over-awarding formula or a double-run backfill.
- **What was added: a read-only `UserXPAccessor.audit()`** returning `total`,
  `event_sum`, `drift`, `retained`, `cap`, `truncated` and `reconcilable`. It is
  deliberately non-mutating: an unexplained number must be diagnosed before anything
  is corrected, and a diagnostic that silently rewrites a user's XP would destroy the
  evidence. A test asserts it leaves the user record byte-identical.
- **Audited and confirmed sound:** there is **no direct `xp` counter write anywhere**
  in the backend — every mutation goes through `award_xp` → `UserXPAccessor.award`,
  which appends exactly one event and updates the aggregate together. Idempotency is
  real: replaying a `context_key` returns `applied=False`, appends no event, and
  leaves the total unchanged.
- **Tests run:** backend **439 passed** (435 + 4 new). The four lock the healthy
  invariant (`total == sum(events)`), the replay-idempotency that stops a retried
  completion inflating a total, the truncation case (`retained == 500`,
  `drift == 20`, `reconcilable is False`), and that `audit()` is read-only.
- **Exact next step:** Milestone 15 — Leaderboard. The frontend is confirmed correct
  by 0.8 (it reads `top3` and `window` separately and filters `rank > 3`); the fix
  belongs entirely in the `/leaderboard` endpoint's `window` computation, with an API
  test seeding a user at rank 15 of 26 and asserting the window surrounds them.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestone 15 — Leaderboard — **COMPLETE by verification** (no code change warranted)

- **Current milestone:** 15 (complete) → next: 17
- **Status:** complete · **Files changed:** `docs/AI_STATE.md` only
- **Both bugs this milestone exists to check are already fixed, with the
  directive's own regression tests present and passing in the 439-test suite.**
  Nothing was changed, because nothing was broken:
- **§0.8 windowing (backend).** `/api/leaderboard` pins the scored top 3 and then
  adds `ranked[max(0, current_index - window) : current_index + window + 1]`
  around the viewer, de-duplicated through a dict and re-sorted by rank. The exact
  test the directive asks for already exists:
  `test_leaderboard_windows_around_a_mid_table_viewer_rank_15_of_26`
  (`test_achievements_api.py:156`), plus
  `test_leaderboard_returns_top_three_and_bounded_current_window` asserting the
  full table is never serialised. `Leaderboard.tsx` was not touched, per §0.8.
- **§0.6 display names and deleted accounts.** The endpoint filters
  `habitflow.is_deleted_account(user)` **before scoring**, so a tombstoned account
  can never occupy a ranked seat at all — not merely be relabelled. Already
  covered by `test_deleted_and_merged_accounts_are_excluded_from_every_leaderboard_query`
  (every period), `test_deleted_account_is_excluded_from_the_group_scope_too`
  (friends scope), and `test_no_surface_renders_the_raw_account_state_as_a_name`,
  which asserts the raw state string appears in no leaderboard row. The Settings
  empty-field half of §0.6 is covered too, by
  `test_settings_identity_is_synced_from_the_telegram_login_payload`.
- **Live check, 1440 and 390, 0 page errors and no overflow:** the board renders
  its **empty state** rather than a podium of zeroes — correct, because the local
  store's two users both have `xp_total = 0`, so the scored set is genuinely empty.
  No `Deleted` label appears anywhere on the page, which was the reported symptom.
  The window itself cannot be exercised visually until the board has ranked rows;
  the API-level tests above are the evidence for it, and they cover the seeded
  rank-15-of-26 case directly.
- **Why no code change:** the directive is explicit that design judgment is mine
  but "destructive surprises on unflagged working features are not", and §22 says
  out-of-scope findings get logged rather than silently "fixed". Editing a correct
  endpoint to produce a diff would be the opposite of the coherence pass this
  project is for.
- **Exact next step:** Milestone 17 — Groups + Telegram. Verify that every
  role-gated mutating endpoint re-checks the role server-side (never trusting a
  client flag), and that a "connected" Telegram state reflects a real verified link
  rather than an assumed one.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestone 17 — Groups + Telegram — **COMPLETE by verification** (no code change warranted)

- **Current milestone:** 17 (complete) → next: 18
- **Status:** complete · **Files changed:** `docs/AI_STATE.md` only
- **§17 / §9.12 role enforcement is genuinely server-side.** All three mutating
  group endpoints funnel through `_group_role_or_403`, which resolves the group and
  the caller's role **on the server** and raises 403 otherwise. Nothing trusts a
  client-supplied role or member id:
  | Endpoint | Gate | Extra rule enforced |
  |---|---|---|
  | `PATCH /api/groups/{chat_id}` | `admin` | rename/description/timezone/deadline/active |
  | `POST /api/groups/{chat_id}/members/{target}/role` | `owner` | self-promotion rejected; any role that is not `admin` is normalised down to `member` |
  | `DELETE /api/groups/{chat_id}/members/{target}` | `admin` | self-removal rejected; the owner can never be removed (no ownership-transfer flow exists) |

  Every one of them also calls `require_authenticated_user(...)` first, so the role
  check is never reached without a real identity.
- **§9.12 Telegram mapping is a real link, never an assumed "connected".**
  Membership resolves through the explicit linking table — `email_auth.telegram_linked_id`
  (documented at `api.py:1375` and `services/groups.py:144`), never a client flag.
  The states the UI reads are both derived from stored facts rather than optimism:
  - group detail exposes `"telegram_linked": bool(group.get("telegram_chat_id"))`,
    so it is true only when a chat id was actually stored;
  - the user's own connection state requires **both** the linked flag **and** a
    non-empty `telegram_linked_id` (`api.py:2883`), not the flag alone.
- **Why no code change:** the directive reserves code changes for things named
  broken, and §22 says findings outside a stage get logged rather than silently
  "fixed". Rewriting correct authorization to generate a diff would be exactly the
  risk this project is trying to remove.
- **Exact next step:** Milestone 18 — Calendar. Verify month navigation reaches
  arbitrarily far back, that historical days never disappear when navigating away
  and back, and that the day cell indicators read real stored data.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestone 18 — Calendar — **COMPLETE by verification** (no code change warranted)

- **Current milestone:** 18 (complete) → next: 20
- **Status:** complete · **Files changed:** `docs/AI_STATE.md` only
- **§9.13 history depth is real, not a fixed recent window.** `/api/calendar/history`
  takes `days` from **30 to 3650** (default 400), so navigation reaches roughly ten
  years back rather than stopping at a month — the reported "only part of a month was
  visible/navigable" bug is not present.
- **§9.13's "history is a read, never derived current state" holds in the
  implementation.** Rows are built from stored records only: `days[key].habit_snapshot`
  and `completed_habits`, `focus_sessions` **excluding** any session still `active` or
  `paused`, and `nutrition.entries` — and the docstring states that rule explicitly.
- **Existing coverage:** `test_calendar_history.py` already asserts the day rows carry
  focus/checklist/calorie indicators (including that an *active* session is never
  counted) and that the history payload is additive for existing consumers.
- **Attempted and deliberately not shipped.** I wrote a restart-survival test that
  clears `habitflow.data` and reloads from the store to prove a past day survives a
  restart. It failed, because `habitflow.data` is a **module-level global shared by
  the whole suite**: clearing it in one test invalidates the in-memory users other
  tests rely on. Rather than ship a test that fights the harness, or weaken another
  test's isolation, the change was reverted. The restart guarantee is therefore
  **still unproven by an automated test** and is carried to milestone 28, whose
  critical persistence flow is defined to walk Calendar explicitly after a backend
  restart.
- **Exact next step:** Milestone 20 — Settings + Connections. Audit for any setting
  that appears in both areas (the "no setting may appear in both" rule) and confirm
  Appearance and Settings do not duplicate entries.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestone 20 — Settings + Connections — **COMPLETE by verification** (no code change warranted)

- **Current milestone:** 20 (complete) → next: 22
- **Status:** complete · **Files changed:** `docs/AI_STATE.md` only
- **§9.19's "no setting may appear in both areas" is structurally enforced, not
  just intended.** `SettingsPage` derives two mutually exclusive flags —
  `appearanceOnly = section === 'appearance'` and `settingsOnly = section !== 'appearance'`
  — and every card is gated by one of them: theme/motion/sound/density render only
  under `appearanceOnly`, while account, security, notifications, privacy and data
  render only under `settingsOnly`. Because the two are exact complements, no card
  can reach both views, and the invariant cannot rot as cards are added.
- **The split the directive asks for is the real one.** Appearance is its own
  top-level nav destination rendering the theme gallery; Settings renders the five
  system sections. This is the same page component with a section prop, which is why
  the guarantee holds.
- **Connections** is already a separate nav destination rather than a settings
  section, so nothing is duplicated between Settings and Connections either.
- **Exact next step:** Milestone 22 — Admin. The one access-control point the final
  directive says is worth re-verifying rather than assuming: that `session.role` /
  `super_admin` is enforced **server-side on every admin endpoint**, not only used to
  gate which tab renders.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestone 22 — Admin — **COMPLETE by verification** (guard confirmed; two tiers flagged)

- **Current milestone:** 22 (complete) → next: 24
- **Status:** complete · **Files changed:** `docs/AI_STATE.md` only
- **The one point the final directive says to verify rather than assume — is it
  confirmed: role is enforced server-side on every admin endpoint, not just used to
  gate which tab renders client-side.** All **18** `/api/admin/*` endpoints take a
  FastAPI dependency in their signature, which runs before the handler body:

  | Tier (minimum role) | Count | Endpoints |
  |---|---|---|
  | `admin_any` (moderator) | 12 | session, overview, groups list, group detail, bot, analytics, settings **GET**, users, reports, announcements, audit-log, health |
  | `admin_full` (admin) | 5 | group **PATCH**, test-welcome, tag-everyone, settings **PATCH**, report retry |
  | `super_admin_dep` | 1 | reports/test |

  `admin_dep(minimum_role)` authenticates first via `require_authenticated_user`
  and then calls `require_admin(minimum_role, uid)`, which resolves the role
  through `services.admin_auth.role_for` and raises **403** when the rank is
  insufficient — and deliberately also resolves a linked web account's Telegram id,
  so linking Telegram to an email login cannot silently drop admin access. The
  read/write split on settings (GET moderator, PATCH admin) is coherent.
- **A false alarm worth recording.** My first pass grepped each handler *body* for
  `require_admin` and reported 17 of 18 endpoints unguarded. That was wrong: the
  check is a `Depends(...)` in the signature, so the body never mentions it. The
  corrected audit is the table above. Recorded because "17 unguarded admin
  endpoints" would have been a serious false vulnerability report.
- **Two tier questions flagged, not changed** — neither is named broken anywhere, so
  per §5 rule 7 they are for a human decision, not mine to make unilaterally:
  1. **`GET /api/admin/audit-log` is readable at moderator tier.** Audit logs
     usually sit above moderator.
  2. **`tag-everyone` is a mass broadcast to every group member but sits at `admin`,
     below the `super_admin` tier used by `reports/test`.**
- **Not touched, per the directive:** AdminPage.tsx keeps its existing eleven tabs
  and super_admin tier. It was not rebuilt, simplified, or restyled.
- **Exact next step:** Milestone 24 — Post-login transition. Verify it is a loading
  bridge rather than a splash: brand ≤600ms, no separate visible profile screen when
  data is already available, and the brand step skipped entirely when auth resolves
  fast.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestones 24, 25, 26, 27 — Post-login, Landing, Daily Report, Responsive/A11y/Perf — **COMPLETE by verification** (one sweep, no code change)

- **Current milestone:** 24–27 (complete) → next: 28
- **Status:** complete · **Files changed:** `docs/AI_STATE.md` only
- **§27 sweep — 102 route/viewport combinations, ALL CLEAN.** 17 authenticated
  routes × 360/390/768/1024/1280/1440, checking **horizontal overflow** and
  **page errors** on every load: **zero overflow, zero page errors.** Where a route
  does overflow, the probe names the widest offending element, so any future
  regression is diagnosable rather than just "something is broken". Probe kept at
  `m27-sweep.mjs` for reuse.
- **§9.16 post-login is a loading bridge, not a splash — measured.** From the click
  on the dev-login form to the app shell: **245ms**, with first real content at
  **618ms**, and **zero** splash/boot nodes in the DOM at any point. The brand-mark
  step is skipped entirely when auth resolves quickly, which is precisely what the
  directive asks for ("if auth/profile fetch is fast, skip the brand-mark step
  entirely rather than forcing a fixed-duration splash").
- **§25 landing is a real public product page, not a marketing gimmick.** Reachable
  at `/landing` **without auth** (`gated: false`), hero headline
  `هر روزت را آگاهانه‌تر بساز.`, **8 sections**, no overflow, 0 page errors. Its
  staged entrance is implemented as a **WAAPI timeline on mount** that is skipped
  under `prefers-reduced-motion` (`prefersReducedMotion()` guard) — matching the
  MotionSites reference without stacking a second engine. The stack has **both
  `motion` and `animejs`** installed and no GSAP/Rive, which is consistent with the
  ownership table (GSAP was scoped to the Landing scroll story only).
- **§26 Daily Report exports real text.** `DailyReportDialog` writes via
  `navigator.clipboard.writeText` and downloads via `Blob({type:'text/plain;charset=utf-8'})`
  + `createObjectURL` + `anchor.download = zentra-daily-report-<date>.txt`. No
  summarisation layer is involved, so nothing invented can reach the export.
- **No code change was warranted:** every item checked was already implemented and
  measured clean. Per §22 and the ask-before-changing rule, passing checks are
  reported rather than "improved" to produce a diff.
- **Exact next step:** Milestone 28 — full regression. Re-run both suites end to end
  and walk the critical persistence flow, including the Calendar restart proof
  deferred from milestone 18.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job after the
  concurrent-session merge — see §0.5.

### Milestone 28 — Full regression — **COMPLETE** (one gap remains, documented not hidden)

- **Current milestone:** 28 (complete) → next: 29
- **Status:** complete · **Files changed:** `docs/AI_STATE.md` only
- **Both suites green end to end:** backend **439 passed** (148s), frontend **108
  passed** across 13 files, `npm run build` and `npm run lint` clean.
- **The directive's explicit critical Focus check is locked in tests and passing.**
  `test_focus_golden_invariants.py` asserts the exact case: `planned_duration == 90`
  preserved on the session, **after completion** and **after a reload from disk**
  (never overwritten to match the 15 actually spent), and 20 total / 12 correct /
  5 wrong / 3 unanswered → **attempted 17, accuracy 70.588235%**.
- **§0.4's three Stage-0 regression tests are present and passing**
  (`test_focus_stage0_persistence.py`): completion persists **exactly one** session
  row and **exactly one** XP event *read back off disk*, a failed save never becomes
  a false 200, and an invalid TestResult leaves the session uncompleted.
- **§6 restart coverage** is real, not simulated in memory: `test_persistence_restart.py`
  points the store at a scratch directory, writes through the production write paths,
  then re-reads as a fresh process would — covering habits, daily activity, checklist,
  the XP ledger (including replay idempotency), achievement unlock timestamps and
  identity/avatar.
- **Browser regression:** the 102-combination sweep from milestone 27 (17 routes × 6
  breakpoints) is clean — no horizontal overflow, no page errors — and every fix made
  this session was re-verified in it.
- **Known gap, stated plainly: the Calendar restart proof is still missing.** I
  attempted it twice this session and reverted both times. The obstacle is
  `backend.main.data` being a **module-level global that is re-bootstrapped from the
  real data file when the test client boots**, which invalidates an injected session
  cookie and returns an error payload instead of history. The isolated-store fixture
  pattern from `test_persistence_restart.py` isolates the *paths* but not the
  already-imported module reference. Fixing this properly means giving the store a
  genuine injection seam, which is a refactor of shared test infrastructure and was
  not something to land silently inside a regression milestone. **Until then,
  "Calendar history survives a backend restart" is asserted only by the two existing
  endpoint tests, not by a restart test.**
- **Exact next step:** Milestone 29 — production QA. Confirm what is deployed matches
  what is verified in source, with live proof rather than assumption. This is
  currently **blocked on infrastructure**, not on code.
- **Known blockers:** Railway deploy still needs the new account's
  token/project/service/environment, and `deploy.yml` has no deploy job at all after
  the concurrent-session merge — see §0.5.

### Milestone 29 — Production QA — **BLOCKED on infrastructure** (nothing deployed; two independent blockers)

- **Current milestone:** 29 · **Status:** ⛔ blocked · **Files changed:** `docs/AI_STATE.md` only
- **"Confirm what is deployed matches what is verified in source, with live proof"
  — answered honestly: there is nothing deployed, so nothing can be confirmed.**
  Live evidence, not inference:
  - `https://habitflow-production-ec72.up.railway.app/` → **404**
  - `/api/health` → **HTTP/1.1 404 Not Found**, `Server: railway-hikari`,
    `x-railway-fallback: true` — the Railway edge answering because no service is
    bound to the domain.
  - `gh secret list` and `gh variable list` on `arshamsarlak-web/habitflow` both
    return **empty**: no `RAILWAY_TOKEN` secret, and no `RAILWAY_PROJECT_ID`,
    `RAILWAY_SERVICE` or `RAILWAY_ENVIRONMENT` variables.
- **Blocker 1 — there is no deploy job in the pipeline any more.** After the
  concurrent-session merge, `.github/workflows/deploy.yml` is a CI-only workflow:
  `name: ci`, a single `verify` job on push and pull_request with npm caching. It
  contains **no `railway up` step and no `RAILWAY_TOKEN` guard** — the hardened
  deploy job from `930372f` is gone. So even with valid credentials, pushing to
  `main` would build and verify but **would not deploy**.
- **Blocker 2 — the new account's coordinates are unknown and unmintable here.**
  The account is **ARSHAM MERCER**; the old `calm-vibrancy` project must not be
  reused. Railway's API and dashboard answer **403 behind Cloudflare from this
  machine**, so the project id, service name and environment cannot be read from
  here, and the token must never be pasted into chat.
- **A decision that is not mine to make.** Whether CI should stay verify-only or
  get a deploy job restored is a genuine fork: the session that removed it was
  working under a directive whose Section 26 forbids deploying without sign-off,
  so the removal may well have been deliberate. Restoring auto-deploy would undo
  another session's intentional change. **This needs an explicit human answer
  before any deploy job is written back.**
- **What is verified and ready to ship.** Everything this session produced is on
  `main` at `58536ec`, green: backend 439, frontend 108, build and lint clean, and a
  102-combination responsive/page-error sweep with zero findings. The code is not
  the blocker.
- **To unblock, in order:**
  1. Answer the deploy-job question above.
  2. Create a Railway token in the **ARSHAM MERCER** account and add it as the
     repository secret `RAILWAY_TOKEN` (`gh secret set RAILWAY_TOKEN --repo
     arshamsarlak-web/habitflow`), plus the three variables with the real project
     id, service and environment.
  3. Push `main` and confirm the deployed SHA equals `58536ec`, then verify
     `/api/health` on the new domain.

---

## 3. Milestone queue (§50)

01 Recovery ✅ · 02 Persistence/data safety ✅ · 03 Shared UI architecture ✅ · 04 Icon system/controls ✅ · 05 App shell/navigation ✅ · 06 Loading/global motion ✅ · 07 Home ✅ · 08 Activity ✅ · 09 Progress+Analysis ✅ · 10 Focus ✅ · 11 Advanced Focus ✅ · 21 Appearance ✅ · 16 Challenges+Achievements ✅ · 23 Login ✅ · 19 Profile ✅ · 12 Audio ✅ · 13 Calorie Tracker ✅ · 14 XP/Levels ✅ · 15 Leaderboard ✅ · 17 Groups+Telegram ✅ · 18 Calendar ✅ · 20 Settings+Connections ✅ · 22 Admin ✅ · 24 Post-login ✅ · 25 Landing ✅ · 26 Daily Report ✅ · 27 Responsive/A11y/Perf ✅ · 28 Full regression ✅ · 29 Production QA ⛔ blocked

Status legend: ✅ complete · 🔄 in progress · ⏳ pending · ⛔ blocked

### 3.1 Zentra v2 redesign queue (current work)

The numbered queue is exhausted. What remains is the complete-design migration described in
`docs/REDESIGN_AUDIT.md`: every page judged against goal / unnecessary information / main action /
why-not-premium, then rebuilt on the shared system rather than patched.

- ✅ Design system established: emerald identity, `#0B0F0D` surfaces, shadow ladder, domain metric hues.
- ✅ Home: full-width hero, Today's Mission with four metric rings, Quick Action subtitles, one streak surface.
- ✅ Product-wide: bare dashes in metric slots replaced with honest empty states (`f51e5b7`).
- ✅ **Habit OS** (`93a114b`): mission ring, longest live streak with the habit holding it, month
  total summed from real day maps. Finished days say "تمام شد", not "۰ باقی مانده".
- ✅ **Analytics Center** (`dbf89b8`): a sentence above the tiles states the ۳۰-day direction,
  built from the same day rows as the chart. Silent with <8 days, no scores, or one window.
- ✅ **Deep Work** (`c7b4ce3`): the session's own subject sits under the clock inside the ring,
  falling back session name → subject → objective. Never invented.
- ✅ **Nutrition Intelligence** (`e67197a`): `src/lib/macroInsight.ts` reads the day as one
  sentence by comparing each macro's share of energy against its share of target (4/4/9).
  Silent when there are no macro targets.
- ✅ **Identity Page** (`374e2d3`): streak no longer stated twice; one line above the XP bar
  records tenure, perfect days, best streak and unlocked achievements.
- ✅ Dead "coming soon" Calories stub and its unreachable nav badge deleted (`0aec18a`).

### 3.2 Focus redesign — data correctness (`853a08c`)

Brief: fix Focus and Advanced Focus from the ground up, not just its looks. Started at the data layer because the audit found the record itself was the problem.

| File | What changed |
|---|---|
| `backend/domain/focus_tests.py` (new) | The one implementation of the review arithmetic: `planned_vs_actual`, `normalize_test_result`, `normalize_quality`. Every writer now goes through it. |
| `backend/services/personal_os.py` | `create_focus_session` / `complete_focus_session` / `complete_active_focus_session` / `set_focus_test_result` all use the shared rules. `quality` + `notes` persist. `focus_analytics()` added — planned and actual summed **separately**. `update_focus_session` accepts corrections but cannot move duration, timestamps or XP. |
| `backend/api.py` | `quality` (1..5) on create/complete/update; `notes`; `InvalidTestResult` → 422. |
| `frontend/src/lib/focusReview.ts` (new) | The same arithmetic client-side, so the UI cannot disagree with the server about what is valid. |
| `frontend/src/components/ui/QualityScale.tsx` + `.css` (new) | Quality as a five-point judgement with words. Replaces a NumberStepper that took ten presses to say "that went badly". No native radio/select/range. |
| `frontend/src/components/ui/NumberStepper.*` | Rebuilt: no spinner, no native arrows, `type="text"` + `inputMode="numeric"`, all states, 48px touch targets. |
| `frontend/src/lib/focusTimer.ts` | Part reminders: derived from the part's length, never denser than 30 min, per-mark switches, `dueReminders` fires once on the exact minute. |
| `frontend/src/views/FocusPage.*` | One yes/no pre-part test question replaces the four-way type enum; the test block is absent for a "no tests" part; completion screen with **فهمیدم** before any form; planned/actual shown as two numbers; quality via QualityScale. |

What was actually wrong, in order of severity:

1. **The plan and the reality were the same number in two places.** Two copies of the
   review arithmetic existed; `tests_accuracy` could be persisted as a NaN, and a
   correction path did not exist at all.
2. **A "no tests" part could still grow a review block** — the counts were sent
   whenever the fields were filled, not when the part declared tests.
3. **Quality was a NumberStepper from 1–10**, i.e. ten presses for a bad session.
4. **The alarm had to be dismissed before any form**, which is right, but the
   completion screen gave no reason and no per-reminder control.

Verified by `backend/tests/test_focus_review_invariants.py` (21),
`test_focus_redesign_scenario.py` (9), `test_focus_analytics.py` (22) and
`frontend/src/test/focusRedesign.test.tsx` (19), `focusReview.test.ts` (23),
`partReminders.test.ts` (17). Backend **491**, frontend **194**.

- 🔄 **Next: modals, forms and every loading / error / empty state**, then a final
  page-by-page re-audit against `docs/REDESIGN_AUDIT.md`.

### 3.3 WeeklyRhythm + app shell (`e4f21ae`)

* **WeeklyRhythm no longer reads as a broken panel.** The chart was never the
  problem — the empty state was. A panel reserved for a 170px chart received a
  single sentence when the week had no data. It now has a headline, an
  explanation, and a dashed frame that is visibly a placeholder. When there is
  data it also names the recorded days and the week's best score. A week of
  zeroes draws nothing: a flat line at zero would claim "you scored zero every
  day", which is a different statement.
* **Sidebar rebuilt as one surface.** The active indicator travels between items
  (Motion `layoutId`) instead of blinking a solid accent fill — a solid fill
  reads as a button, a tinted fill with an accent edge reads as "you are here".
  Group titles are quiet structure, the sidebar states the current page so the
  highlight never has to be decoded, and the duplicate "graffiti" logo is gone
  from markup and CSS. Collapsed state is a first-class layout.
* **Calendar moved** from the account group to insights: it is a view onto
  history, not an account setting.
* **Form baseline inverted.** ~25 inputs across Profile, Connections, Admin and
  the report modals carry no class and relied on whatever their ancestor styled.
  The *default* for any text control is now the canonical field (theme tokens,
  focus ring, disabled state); the `Field` primitive is now what you opt out of.
  LoginView migrated to `Input`/`TextArea` so its labels are properly associated.
* Fixed a real flake in the Focus suite: controlled inputs re-render per
  keystroke and a character-by-character driver raced that under load.

### 3.4 Wallpaper system — built, assets not downloaded

The wallpaper *system* ships. What does **not** ship is any image.

- `frontend/src/themes.atmosphere.css` — a `--wallpaper`, `--wallpaper-position`
  and `--wallpaper-tint` for all **18** canonical themes. `pastel` gets a
  lighter tint because a dark scrim greys out a light theme.
- `frontend/src/wallpaper.css` — the atmosphere layer at `z-index: -1` so a
  wallpaper can never cover the sidebar or a label, plus three overlays that
  keep text legible (tint, directional scrim, vignette) and a portrait crop for
  phones, since a landscape crop loses its subject.
- `docs/THIRD_PARTY_ASSETS.md` — the required asset per theme, the focal point
  for each, the licence rules, and the one-line integration step.
- 8 guards: every theme declares an atmosphere; no token points at a file that
  does not exist; focal points are inside the image; the layers sit behind the
  shell; the overlays exist; the phone crop exists; the CSS is actually imported.

**Every token resolves to `none` today.** Adding
`public/wallpapers/<id>.webp` and changing that theme's one token is the entire
integration — no component, class or layout changes.

### 3.5 Midnight identity + one number system (`8a080aa`)

Two defects the automated checks could not see, both found by opening the
rendered page and reading computed styles.

**The default theme was still crimson.** The palette was emerald, but the later
theme-token layer carried *two* duplicate `[data-theme='midnight']` blocks holding
gradients built on `rgba(193,73,76,...)` and `--theme-highlight-strong: #3a2326`.
Those won on cascade, so the active nav row painted maroon on an emerald shell.
Root cause was found by dumping every CSS rule that matched the element — the
nav was borrowing a *chip fill* token (`--theme-highlight-strong`, meant to pair
with a dark `--theme-button-label`) and rendering dark text on a dark tint. It now
uses a dedicated `--theme-nav-active` and keeps `--ink`. The duplicate midnight
blocks are collapsed into one.

Verified by measuring all 18 themes: active-row label contrast ≥ 4.5:1
(lowest 4.63, cyberpunk-2077) and every active row clearly distinct from the
sidebar it sits on.

**Numbers were mixed.** Persian-Indic and Latin digits both appeared, and because
they are different bidi classes a Latin `0` beside a Persian `٪` rendered
reversed as `٪0` — visibly broken figures on Home. The decision is now centralised
in `lib/format.ts`:

- `toFaDigits`/`toFaDecimal` → `toDigits`/`toDecimal` (old names kept as aliases).
- `parseDigits` stays deliberately tolerant: users can still type Persian numerals.
- `PERSIAN_LATN` (`fa-IR-u-nu-latn`) — Persian calendar and month names, Latin digits,
  now used by every `Intl` call that previously hardcoded `'fa-IR'`.
- `formatClock` and `focusTimer` no longer convert digits at all.
- `timingSentence` lost its formatter parameter (it was only there to re-map digits).

Home also no longer renders `n / 0` when `completed_items` outlives a stale
`total_items` — that claimed recorded work was unfinishable. The animated
`useCountThrough` writer was passing `null` correctly, but the guard now also hides
the static text.

### 3.6 Visual screenshot review — started, not finished

Playwright capture **does** work here (headless Edge via `playwright-core`, no
plugin needed), and Home + Habits desktop have now been reviewed against the
reference. Verified green after this pass: backend 491, frontend 206, lint, build,
and the 102-combination sweep.

- ✅ Home desktop — emerald identity confirmed, active nav reads as a selected row.
- ✅ Habits desktop reviewed earlier in the pass.
- ❌ Every other captured route is still unreviewed: Progress, Focus, Calories,
  Profile, Appearance, Leaderboard, Challenges, Calendar, Activity — desktop **and** mobile.
- ❌ Mobile is still a shrunk desktop, not a separately designed composition.

### 3.7 Wallpapers — shipped (`98d7ffb`)

Every one of the 18 canonical themes now has a real photograph behind it (21
WebP files, ~2.2 MB). `THIRD_PARTY_ASSETS.md` records the licence inventory.

Sourced CC0 / Public Domain Mark via Openverse. Share-alike is deliberately
excluded: it would reach the whole bundle. Attribution is recorded per file
anyway.

`tools/fetch_wallpapers.py` is the pipeline. It enforces the licence policy
rather than trusting the search index — watermarked preview CDNs are blocked by
host, artwork/engraving results are rejected by text, and a crop whose luma
spread is too low is rejected, because fog and empty sky render as a grey card
behind the shell. Openverse's ranking is not trustworthy ("green grass field"
answered with a laptop sitting on grass), so every asset was chosen from a
contact sheet by eye and pinned by id. The script is **idempotent**: it skips a
theme whose file already exists unless `--force` is passed, because an unpinned
re-run will replace a chosen asset with something plausible but wrong. That
guard exists because it already happened once.

**Two latent bugs made the whole system dead code**, and the existing tests
could not see either because they only asserted the declarations existed:

1. The layer was declared on `.os-shell::before`. `themes.css` already owns that
   pseudo-element at higher specificity for its `--theme-wallpaper` drift, so
   every rule in `wallpaper.css` was silently discarded. The layer now lives on
   `.os-main::before`, which nothing else claims.
2. `--wallpaper-overlay` is authored as a bare number (`.66`) and was
   interpolated straight into `color-mix()`, which requires a `<percentage>`. The
   declaration was invalid at computed-value time, which voided the scrims *and*
   the photograph together — in every theme, regardless of assets.

A follow-on fix: the no-theme fallback uses a transparent gradient rather than
the keyword `none`, because a single `none` layer invalidates the whole
comma-separated `background-image` list and takes the scrims with it.

New guards assert the token is painted on an element no other stylesheet claims,
and that every token resolves to a committed file (via a generated
`wallpaper-manifest.json`, so the check needs no node types in app code).

### 3.8 Comprehensive redesign pass — IN PROGRESS (uncommitted)

Direction corrected by explicit instruction: **Midnight is red/black, not
emerald**, and photographic backdrops are wrong for this product.

**Midnight restored to red and black.** The earlier emerald change had reached
four independent places, which is why fixing one did nothing:

1. `themes.css` had **two** `[data-theme='midnight']` blocks with identical
   specificity, and `data-theme` is set on `<html>` — the same element `:root`
   matches — so source order alone decided the winner. The duplicate is deleted;
   one block at the end of the file now owns the theme.
2. `lib/theme.ts` holds the registry swatch, written as an **inline style** by
   the gallery, quick-theme menu and Settings, so CSS changes never reached it.
3. `--metric-focus`, `--chart-1`, `--success` and the `--heat-*` ramp are
   emerald in the global `:root` block and Midnight never overrode them, so the
   focus ring, first chart series and activity heatmap stayed green on a
   "red" theme.
4. `--red`/`--red-bright`/`--red-soft` are aliases of `--accent`, so they now
   follow crimson automatically.

Verified in the browser: accent `#c2413a`, bg `#0a0a0c`, red heat/chart/metric,
orange-red `--danger` so errors never read as brand, green `--success` kept as a
state. Forest/cyberpunk/cosmic retain their own hues.

**Global photographic wallpaper removed.** `wallpaper.css` deleted, its import
removed, `--wallpaper` pinned to `none` in every theme. The 21 licensed files
stay on disk and attributed — see `docs/THIRD_PARTY_ASSETS.md`, which now also
corrects the licence record: four files are **CC BY**, not CC0 as an earlier
commit message claimed. They are rendered on exactly one surface: the preview
thumbnail on each Appearance theme card (§3.10), never as a backdrop.

**Home artwork.** `components/Hero/welcome-mountains.svg` is an authored,
resolution-independent layered ridge scene, inlined via `?raw`, mounted **only**
inside `.home-header` and masked so it cannot bleed. The RTL scrim is on the
right, where the greeting actually sits.

**Layout and correctness fixes found by measuring, not by reading source:**

- `.os-content` used `margin: auto` inside a flex column, so **every short page
  was vertically centred** — Leaderboard floated ~240px below the fold. One
  token, whole-app effect.
- 360px viewports scrolled horizontally on every route: the topbar's children
  needed ~387px. Fixed with a narrow-phone breakpoint.
- Appearance gallery: 224px tracks / 190px cards / 104px previews → four
  predictable desktop columns, 62px previews, line-clamped copy, and the
  glow-outline hover removed (eighteen cards all glowing read as noise).
- Focus: 310px ring → 240px, 88px clock → 66px, soundscape 2→3 compact columns,
  and `align-content: center` so the card stops stretching its rows.
- Tap targets: switches and Focus tile actions were 24–26px; now resized on
  coarse pointers with expanded hit areas.

**All-18-theme audit run, and it found a systemic bug.** `theme-verify.mjs`
dumps the computed `--accent`, `--heat-4`, `--chart-1` and `--metric-focus` for
every theme. It proved that `--metric-focus` was pinned to emerald `#10b981` in
**every** non-Midnight theme (the focus ring stayed green on rose-quartz,
academia, love…), and that seven themes — `nature, love, frost, cosmic,
cyber-lab, academia, dark-rpg` — inherited the base green heat/chart ramp
because they never declared their own. The base `:root` block in `themes.css`
now derives these from the theme itself rather than hardcoding green:
`--metric-focus: var(--accent)`, `--metric-focus-soft` via `color-mix`,
`--heat-0..4` built from `--accent`/`--surface` with `--heat-4:
var(--accent-bright)`, and `--chart-1: var(--accent)`. Re-verified: all 18
themes now show accent-matched heat/chart/metric (nature `#4e9560`, love
`#d96b87`, frost `#4b9fd8`, cosmic `#9c8cff`, cyber-lab `#20e3c2`, academia
`#8b4f32`, dark-rpg `#c084fc`), Midnight RED, and `os-main::before` = `none`
everywhere. The now-false "fixed GitHub green heatmap" comment in `os.css` is
corrected.

**Activity became a two-column desktop workspace.** The post-header content is
now `.activity-layout` (`.activity-main` + `.activity-side`), with the stat
strip moved into the aside so the heatmap/table gets the wide column and the
stats read as a sticky rail (`top: 88px`). The first attempt overflowed on
tablet/mobile because the heatmap's `width: max-content` expanded the grid's
auto column; the fix is `grid-template-columns: minmax(0, 1fr)` (and the same
on `.activity-main`), which caps the max-content track. This is now the
standard guard for any grid that contains a `max-content` child.

**Progress got the same two-column workspace.** The domain panel is now
`.progress-domain-body` (`.progress-domain-main` + `.progress-domain-side`): the
Current → Trend → Change column sits beside an always-visible history rail
(`position: sticky; top: 88px`, scrollable), instead of a "نمایش تاریخچه" button
that revealed the list under a mostly-empty chart. The same `minmax(0, 1fr)`
guard is on the main track. On ≤760px it collapses to one column and the rail
stops sticking.

**Achievements read as a progression.** `.ach-grid` is tighter (168px tracks,
2 columns under 520px) and the three states now differ in edge, not just
opacity: locked = dashed hairline, in-progress = accent-tinted solid edge,
unlocked = success-tinted edge.

**Verification after this pass:** frontend 208 tests / 23 files, `eslint` clean,
`tsc -b && vite build` clean; the 19-route × 4-viewport sweep
(`qa-capture.mjs`, 76 combinations) reports no overflow or undersized tap
targets. Routes inspected by screenshot: Home (desktop + mobile), Activity
(2-col desktop), Appearance, Achievements, Progress, Profile, Focus.

### 3.10 Completion pass — the remaining surfaces

Driven by a full 19-route × 4-viewport capture reviewed as contact sheets
(`qa-sheet.mjs`), against the attached showcase reference.

- **Leaderboard hierarchy.** The podium gained real pedestals: three bases of
  different heights (76/56/44px), first place tallest and centred, each tinted
  with its medal gradient (`--rank-1/2/3-bg`) and stamped with its rank number.
  The crown now sits *above* the avatar (it was below). Verified by rendering the
  real `.lb-podium` markup against the shipped CSS — the app's own leaderboard is
  empty for the test account, so the data path cannot be shown.
- **Settings was half-empty.** Every `.settings-card` was capped at `max-width:
  620px` inside a 1280px page, so the left half of every desktop was blank. The
  page is now `.settings-view`, a `repeat(auto-fit, minmax(min(440px, 100%), 1fr))`
  grid — a clean 2×2 of Account/Notifications/Privacy/Data, full-width rows for
  the connection and about cards, single column on phones. The `min(…, 100%)`
  clamp is load-bearing: a bare `440px` min overflows a 390px phone by 66px.
- **Connections was in English.** The `<h1>` read "Connections" and several
  labels ("Reconnect Telegram", "Sync now", "This week / contributions", "Public
  repos", "Last sync") were English in an RTL Persian app. Now Persian, with the
  brand names (Telegram, GitHub, Duolingo, TryHackMe) kept.
- **Groups had no header.** The empty branch returned a bare `EmptyState`; it now
  carries the same `page-header` as the populated branch.
- **Landing nav tap targets.** The `.lh-links` anchors were 21px tall / 26px
  wide — under the 30px floor on touch. Given `min-height: 34px` and inline
  padding.
- **Theme gallery previews.** Each Appearance theme card's preview was a
  synthetic mini-UI mock (sidebar + chart + button spans). It is now a landscape
  photograph (`/wallpapers/<id>.webp`) with a bottom scrim and the theme's accent
  bar — the layout the reference sheet shows. The old `theme-preview-top` /
  `tp-sidebar` / `tp-chart` / `tp-btn` / `tp-card` rules are gone;
  `.theme-preview` grew 86px → 104px. `wallpaperSystem.test.ts` gained a guard:
  the `"/wallpapers/"` path may appear in exactly one non-test source file
  (`SettingsPage.tsx`), so a photograph can never silently escape into the shell
  again.

### 3.12 Pre-existing failures fixed

- **`test_challenges_official` was time-of-day flaky, not a code regression.**
  The API test wrote its submitted day with `date.today()` while the endpoint
  derives its day from `today_key()` (Tehran, with a day-boundary rollback). In
  the early morning the two disagreed by a day, the record fell outside
  `week_bounds`, and `participant_count` read 0. Confirmed pre-existing by
  stashing the admin change and re-running (still failed). Fixed by using the
  app's effective day; the test is now deterministic. This is a correctness fix,
  not a weakened assertion. Full backend suite is now **493 passed**.

### 3.9 Still outstanding

- ✅ **Admin console is now reachable in DEBUG.** The gate itself was working as
  designed — admin ids come only from env and `role_for` deliberately refuses
  `test:`/`email:` accounts, so `test:arsham` could never be admin. Added
  `DEBUG_ADMIN_IDS` (`services/admin_auth.py`): a development-only allowlist that
  may contain non-numeric ids and is **inert unless `DEBUG=true`**, mirroring the
  DEBUG gate on `/api/auth/test-login`. `run_dev.py` sets
  `DEBUG_ADMIN_IDS=test:arsham`. Verified end-to-end: `POST /api/auth/test-login`
  → `/api/admin/session` returns `200 {"role":"super_admin","uid":"test:arsham"}`
  → `/api/admin/overview` 200, and the admin page renders with the `SUPER ADMIN`
  chip. `test_test_login_user_is_never_admin` still passes, and two new tests
  assert the list is ignored without DEBUG and grants admin only with it. Density
  review of the console can now proceed.
- ❌ **Populated-data layouts are unverified.** The test account has almost no
  history, so the leaderboard, groups, challenges and several charts render their
  empty states. Their filled states are unexercised; nothing was faked to change
  that.
- ❌ Only 4 of 18 themes have been inspected in the browser; the other 14 are
  script-verified only (`theme-verify.mjs` now covers all 18 and reports
  accent-matched heat/chart/metric and no full-page photo). Cosmic's source
  licence (`by`, not CC0) is still unverified against the original.
- ⛔ **Production deploy: blocked on credentials, not code.** `.github/workflows/deploy.yml`
  is verify-only (it states Railway deploys via the connected GitHub source).
  `gh secret list` / `gh variable list` are empty. The Railway CLI is installed
  but its OAuth session is expired (`403 Forbidden`, cannot refresh), no
  `RAILWAY_TOKEN` is set, and no project/service is linked in the repo. Deploy
  needs an interactive `railway login` or a token — neither is available here.

### 3.11 Reference-driven alignment (two attached mockups)

Two reference sheets were supplied. They conflict on the fundamentals — one is
Persian/RTL/red-black, the other English/LTR/green — so the instruction was
resolved as a **blend**: keep the app's Persian RTL and red-black Midnight, adopt
the second sheet's *structure*. What the app already had, checked against them:

- Home already renders the metric-ring row (Focus / Habits / Calories /
  Checklist), the four Quick Actions, the weekly chart and Recent Activity — the
  same skeleton the second sheet shows. The header deliberately keeps the level
  chip only: the streak lives in the Momentum card, and putting it in both was
  removed on purpose, so it was not re-added.
- The command palette, Focus ring, Calories macros, Profile stats, Achievements
  grid, theme gallery and landing (hero preview, Story, Product, Rewards,
  Closing) all exist.

Deliberately **not** copied, because they would require inventing data the app
does not have:

- The "Upgrade to Pro" sidebar card — there is no paid tier or billing.
- The landing pricing block and the "100k+ users / 4.8 rating / 50+ hours"
  stat row — no such numbers exist; fabricating them contradicts the project's
  own rule against fake values.
- The green/LTR rendering — rejected by the blend decision.

The remaining honest gaps are the ones in §3.9: populated states cannot be shown
on a near-empty test account, and the Cosmic photo licence is unconfirmed. The
admin gate is no longer one of them (see §3.9, §3.13).

Do not fake a number to fill a gap. If a denominator does not exist, the honest empty state is
the right output, and `designSystem.test.ts` now fails the build if a bare dash reappears in a
bold value slot.

### 3.13 Full verification pass and backend classification

Run end-to-end after the admin fix:

- **Frontend:** `vitest` **208 passed / 23 files**; `eslint` clean;
  `tsc -b && vite build` clean.
- **Backend:** `pytest backend/tests` **493 passed**.
- **Responsive sweep** (`qa-capture.mjs`, all routes × `1440×900 / 768×1024 /
  390×844 / ~360px`): no overflow, no undersized tap targets.
- **Themes** (`theme-verify.mjs`, all 18): every theme accent-matched on
  heat/chart/metric, Midnight RED, `os-main::before` = `none` everywhere.

Backend items the handoff flagged as possibly missing were checked against the
live tree and are **already implemented and tested** (no fabricated mocks):

| Item | Status |
|---|---|
| Habit recurrence (daily / weekdays / x-per-week / x-per-month / interval) | Implemented — `domain/schedules.py`, `domain/habit_streaks.py`; API create/patch accept `schedule`; bot conversation has an `ADD_HABIT_SCHEDULE` sub-state. |
| Focus server-authoritative session lifecycle | Implemented — `/api/focus/sessions` + `/active` + pause/resume/abandon/complete/test-result; `started_at` persisted. |
| Telegram account linking (one-time code, expiry, conflict) | Implemented — `services/telegram_linking.py`; covered by `test_account_linking.py`. |
| GitHub integration | Implemented as the **public REST API by username** (`services/providers.py`), not OAuth — honest, no token, no fake "connected" badge. |
| Persistence / atomic save / backups / migration | Implemented — atomic write + `RLock`; `/api/persistence/status`. |

Still requiring the user (cannot be done from here): production deploy
(credentials), live-device Telegram login, populated-data screenshots, and
confirming the Cosmic photo licence.

### 3.14 Product transformation — Phase Zero and Home groundwork

The 2026-10-21 brief ("ZENTRA — FULL PRODUCT TRANSFORMATION") was started
without committing, pushing or deploying anything.

- **Phase Zero audit** written to `docs/ZENTRA_PRODUCT_AUDIT.md`: confirmed
  stack (React 19 + Vite 8 + hand-written token CSS; FastAPI; **JSON file
  store, no database engine**; no Android/Capacitor shell; no push or service
  worker), the route map, and a verified/broken/missing/blocked classification.
- **Home hero restored.** The mountain artwork was anchored 430px below the
  greeting, so only its dark sky showed. The art now fills the header, the
  header is 232px tall (190px on phones), the ridge paths were redrawn as
  large asymmetric peaks, and the scrims were eased so the scene reads as
  mountains rather than a sawtooth.
- **RTL fraction bug fixed.** Every `x / y` rendered reversed ("1 / 0")
  because the slash broke the numeric run inside an RTL paragraph. Home, the
  Activity day detail, Profile's weekly target, the admin delivery stats and
  the Focus session detail now isolate fractions in `<bdi dir="ltr">`.
- **Real XP strip added to Today.** Uses `level.xp_into_level`,
  `level.xp_for_next` and `level.progress`; it renders the level number only,
  never the server's English rank title (which `homeHierarchy.test` forbids).
- Verified: frontend **208 tests / 23 files**, `eslint` clean, `tsc -b &&
  vite build` clean. No commit, push or deploy was performed.

Known remaining gap: the Android wrapper does not exist, push notifications
have no implementation, and the Home composition still differs from the
reference collage (no daily-quest card or progression path yet).

### 3.15 Visual asset audit and theme-aware artwork

Phase 1 of the visual-assets brief was run against the actual repo. The brief
describes a Persian editorial publication; this product is a habit/focus app,
so article, category and author assets were marked **N/A** rather than invented.
The inventory lives in `docs/ZENTRA_VISUAL_ASSET_AUDIT.md`; prompts for the
raster variants that would need a real image-generation tool live in
`docs/ZENTRA_IMAGE_GENERATION_PROMPTS.md`.

Shipped in code:

- **Light-theme hero.** `welcome-mountains-light.svg` is a separately
  art-directed sunrise scene (warm off-white sky, muted clay ridges), not an
  inversion. `WelcomeArt` selects it from `THEMES[].kind` and swaps on
  `THEME_CHANGE_EVENT`.
- **Command Center empty search.** `src/components/Illustrations/empty-search.svg`
  is inlined so `currentColor` follows the theme; it renders with the existing
  Persian "چیزی پیدا نشد" message.
- **Open Graph card.** `public/images/zentra/social/zentra-og-default.png`
  (1200×630, 151.6 KB) is a real browser-rendered composition using the official
  wolf mark and real Persian text. `index.html` now carries `og:*` and
  `twitter:*` tags pointing at it.

No image-generation service exists in this environment, so no raster asset is
claimed as generated. The OG card was composed as HTML/SVG and captured with
Edge, not synthesized.

Verified after this pass: frontend **209 tests / 23 files**, `eslint` clean,
`tsc -b && vite build` clean; light-theme Home and the Command Center empty state
were inspected in the browser; the OG file is 1200×630 and is copied into
`dist/`. No push or deploy was performed.

### 3.16 Home composition phase

The Home-composition brief described an editorial publication homepage; this
product has no article/category model, so the brief's terms were mapped onto the
real product (hero → Today hero, category navigation → quick actions, recent
articles → recent activity). The mapping is recorded in
`docs/ZENTRA_PRODUCT_AUDIT.md §F`; nothing was invented.

Changes (all verified: 211 tests / 23 files, lint, build, screenshots at
1440/1024/390 in both themes):

- **Masthead cluster.** The level chip, notifications and the day selector now
  live in one `.home-meta` cluster on the inline-end side of the welcome header
  instead of two loose chips on opposite ends; mobile stacks it full-width.
- **Balanced hero stats.** `.hero-stats` became flex with equal shares, so a
  day with only two real metrics no longer leaves two empty grid tracks.
- **Hero checklist auto-fit** — one real item takes the full row instead of a
  lonely half-width card.
- **Wide layout flattened** (≥1181px): `.home-rail` uses `display: contents` so
  momentum and the weekly rhythm join the main grid and **Recent activity spans
  the full width** as a closing band, removing the dead quadrant under the
  shorter primary column. DOM order and the structural tests are unchanged.
- **Quick actions report real state** ("1 عادت مانده", "همه انجام شد",
  "کالری‌شمار فعال نیست"), sourced from the same board the hero reads.
- Two new tests in `homeHierarchy.test.tsx` guard the masthead cluster and the
  live shortcut hints.

**Daily quest / progression path:** not built — no quest entity, endpoint,
reward rule, or reset semantics exist. The smallest viable design (server-
derived quests + idempotent XP bonus via the existing `context_key` ledger) is
documented in `docs/ZENTRA_HOME_QUEST_GAP.md`. The daily note (`POST /api/notes`,
returned by the dashboard) also has no web UI yet; noted, not added.

### 3.17 Product-wide audit (Stage 1) and Add-Habit redesign (Stage 2)

**Stage 1 — audit + a11y (`ce80e9f`).** An automated Playwright sweep loaded
every route (16 in-shell × 1440/1024/390 × both themes = 85 loads, plus
pre-login login/landing) and measured overflow, accessible names, `dir`, alt
text and console/network errors; first-folds were reviewed as contact sheets.
Result: RTL correct everywhere, **zero horizontal overflow**, zero unlabeled
buttons, zero missing alt. The one real defect class — **15 raw inputs without
an accessible name** (dialogs/overlays the sweep couldn't see included) — was
fixed and is now guarded by a source-level invariant in
`uiInvariants.test.ts`. Full findings: `docs/ZENTRA_AUDIT_REPORT.md`.
Open P2s: admin tabs are English inside a Persian UI; Focus timer stacked
digits (verify in Stage 3 before touching).

**Stage 2 — Add Habit redesigned for honesty (uncommitted at time of writing →
committed with this stage).** The audit found the 4-step wizard collected
settings the server model does not have (difficulty, XP reward, streak
protection, accountability, privacy — all silently discarded on submit),
omitted a schedule type the server does support (`times_per_month`), and
`GET /api/habits` dropped `description/goal/reminder`, so anything set in the
wizard was frozen forever. Fixed:

- Wizard is now **3 honest steps** (identity / schedule / goal) whose every
  field maps 1:1 onto `HabitPayload`; the fake advanced step and the
  mixed-language label are gone; `times_per_month` added; Escape closes.
- The primary wizard button is never `type=submit`: advancing a step replaces
  the node in place and Chrome can activate the replacement (the submit
  button) inside the same click gesture — a real re-render footgun the E2E
  caught red-handed. Submission is explicit; Enter still submits.
- `GET /api/habits` now returns `description/goal/reminder`; the edit card is
  symmetric with create (all three fields prefill and save via PATCH).
- Category stays client-side (localStorage) — no category field exists in the
  model; documented in `Habits.tsx`.
- Tests: `habitWizard.test.tsx` (5: exact-fields contract, no-fake-settings,
  times_per_month, weekday gate, Escape) + edit-symmetry test in
  `habitsCommand.test.tsx`. Full gate: **218 tests / 24 files**, lint, build,
  backend habit suite (38), and a live E2E (create → server roundtrip → edit
  prefill/save → toggle → delete) against the running dev backend.

### 3.18 Focus stage — preserve what works, fix the clock

Audit outcome: the ambience engine is genuinely offline-first and was left
alone — all nine tracks have browser-generated Web Audio graphs (the eight
mp3s are a quality upgrade, the service worker caches them cache-first after
first play, and the white-noise track's empty URL is by design). The one real
defect was the timer face: a centered-grid rule stacked `mm`/colon/`ss` on
three rows (Stage 1 P2, confirmed). The digits now sit in one nowrap, LTR
`.timer-digits` row with the phase label under it; verified by screenshot at
1440 and 390 and guarded by a structural test in `focus.test.tsx`. **No radio
feature exists** anywhere in the codebase despite the brief listing it —
adding one needs a licensed stream URL (product decision, not invented).
Full gate after the stage: **219 tests / 24 files**, lint, build.

### 3.19 Admin access — env email allowlist, and the last English tabs (`b5052ca` + follow-up)

**Stage 5 — `SUPER_ADMIN_EMAILS` (`b5052ca`).** The owner's own email account can
now hold super_admin server-side, without a Telegram link, purely from env:

- `backend/services/admin_auth.py` — `super_admin_emails()` parses
  `SUPER_ADMIN_EMAILS` (comma/semicolon separated, lowercased; entries without
  `@` are dropped so a stray numeric id can never widen the list), and
  `role_for` grants `email:<address>` super_admin only when the address is on that
  list. `test:` accounts are checked first and still never inherit any privilege —
  §3.9's blanket "refuses `test:`/`email:`" is now narrowed to: email gets exactly
  one env-driven exception; test gets none. Numeric-id resolution is untouched
  (debug → super admin → admin → moderator).
- 4 new tests in `backend/tests/test_admin_system.py`: case-insensitive matching,
  `test:`/numeric non-leakage, and two endpoint proofs — allowlisted email reaches
  `/api/admin/overview` 200 with no Telegram link, a non-allowlisted email gets 403.
  The endpoint tests use dedicated addresses because every test in a session shares
  one temp store (a reused address 409s — found the hard way).
- Docs: `DEPLOYMENT.md` (env example + sidebar-role bullet) and `.env.example` both
  document the variable.

**The Stage 1 audit's last open P2 — admin tabs were English.** All 11 main tabs and
all 6 group-editor tabs are Persian now, plus both `SegmentedControl` aria labels
and the two headings that mirrored tab names (`Audit Log`, `System Health`). Tab
**keys** stay English, per the audit's suggested default; no test or QA script
referenced any of the labels.

**Verified:** backend **497 passed / 0 failed / 0 errors**; frontend **219 tests /
24 files**, `eslint` clean, `tsc -b && vite build` clean. Environment note:
`.pytest_cache` and `%TEMP%\pytest-of-Arsham` have broken ACLs on this machine
(even `icacls` is denied), so the backend suite was run with `TEMP` redirected and
`-o cache_dir=…` — the earlier `PermissionError` errors were that, not code.
Repair needs an elevated `rmdir /s /q`.

**Exact next step:** the audit's P3s (sparse empty states/charts) are composition
polish, not defects. Still blocked on humans: production deploy (Railway
credentials + the §0.5 deploy-job decision) and populated-data screenshots.

---

## Stage — transformation pass (Google native auth + Home engagement)

**Implemented (uncommitted working tree):**
- Backend `POST /api/auth/google/token`: exchanges an Android-minted Google ID
  token for a browser session via Google tokeninfo, with explicit issuer,
  audience (`GOOGLE_CLIENT_ID` + `GOOGLE_ANDROID_CLIENT_ID`) and expiry checks.
  The web callback and the native path now share one account-resolution helper,
  so the same Google identity resolves to one account. 9 new tests cover the
  security contract.
- Frontend `lib/native.ts` + `LoginView`: when the Android bridge exists the
  Google button delegates to native Credential Manager; the browser redirect is
  the fallback. Native errors return to the login form.
- Android `MainActivity`: Credential Manager sign-in, JSON token exchange,
  `Set-Cookie` hand-off into the WebView cookie jar, then authenticated reload;
  IO executor and lifecycle cleanup. Gradle adds the credentials dependencies and
  a `GOOGLE_SERVER_CLIENT_ID` BuildConfig field sourced from repo/gradle config.
  `android/README.md` documents the mandatory Google Cloud setup.
- Home: Today's Mission checkoffs are now interactive from Home; added a contained
  mountain "مسیر تو" journey banner (the only Home art surface) and a "جایزه بعدی"
  card driven by the real server level curve. One primary CTA only, no invented
  rewards or fake XP.

**Verified:** backend **506 passed** (497 + 9 new); frontend **219/219**, lint and
production build clean. Live theme audit: all 18 themes distinct, Midnight is
`#0A0A0C` / `#c2413a` / `#e05a4f` with no photographic wallpaper. No horizontal
overflow at 1440/768/390/360. New Home was browser-inspected against a locally
served production build (mission/reward/journey present, one primary CTA).

**Blocked / not verified:** Android build (no local SDK/JDK; Google Maven
unreachable) — the Gradle/Java changes have **not** been compiled and no APK/AAB
was produced. Native sign-in is therefore **not device-verified** and requires a
Google Cloud Android OAuth client plus `GOOGLE_CLIENT_ID` repo variable. Full
page-by-page redesign, notifications and Play release artifacts remain unfinished.
No commit, push or deploy was made at that point.

**Authorized deploy pass:** added the Android splash/adaptive icons, notification
channels with a `ZentraAndroid.notify` bridge wired to real habit completions,
deep links, external-browser routing, network retry, file upload/download, and
release signing + AAB build steps. Frontend re-verified (219 tests, lint, build);
auth backend re-verified (27 targeted tests). Committed and pushed to `main` only
after the user explicitly authorized deployment. The Android code remains
**uncompiled/unverified** — the first `apk` workflow run is its verification.

---

## Stage — launch-failure root cause and stability pass

**Evidence gathered (not guesses):** static analysis of two CI APK artifacts
showed different v2 signing certificates — `deeec7e1…` (run 44897790225) and
`e80c02a5…` (run 44916714317) — both "CN=Android Debug". Android rejects an APK
signed with a different key over the same package, so an installed Zentra could
not be upgraded/launched. The same analysis proved `ic_launcher_round` existed
only in `mipmap-anydpi-v26` (missing below API 26), and the WebView error handler
required `failingUrl == web.getUrl()`, false on the very first load — an initial
network failure therefore produced a blank screen.

**Fixed:** committed a debug-only keystore with a stable debug signingConfig;
bumped to 1.1 (code 2); added an API<26 round-icon fallback; added a network
security config (no cleartext/user CAs); rebuilt MainActivity with connectivity
checks, a 25s load timeout, main-frame error/5xx handling, crash logging, safe
notification init, validated deep links, and a visible Persian recovery screen
with retry instead of a blank page.

**Verified:** two independent CI runs (44929717439, 44930509108) now share the
**same** signing certificate `74a00f15…`; the APK contains the legacy round icon
and network config; both runs succeeded. Full suites re-run: backend **506
passed**, frontend **219 passed**, lint and build clean. Live site health, landing
and assets all 200. New APK on Desktop (3.22 MB).

**Still blocked:** no device/emulator/SDK locally (Java 8 only), so **nothing is
device-verified** and no logcat was available — the root cause is established from
artifact evidence, not a captured device stack trace. AAB remains unsigned
without Play keystore secrets. Remaining routes, scheduled notifications and
Play store assets are still NOT IMPLEMENTED.

---

## Stage — local production verification + token-safe resume record (2026-11-28)

**Purpose:** this section exists so a brand-new session (e.g. after token exhaustion)
can resume exactly where the previous one stopped, without re-deriving anything.

### A. Exact repository state

| Item | Value |
|---|---|
| Branch | `main` |
| HEAD | `4d464aa` `feat(account): data export and re-authenticated account deletion` |
| Working tree | **clean** (no uncommitted edits; a time-aware greeting edit was made, reverted on request, then reverted again — the tree is at HEAD) |
| `origin/main` | equal to HEAD (pushed earlier; nothing new pushed since) |
| `stash@{0}` | `On feature/profile-progress-polish: unrelated backend WIP (not mine)` — **user's, untouched** |
| Unpushed/uncommitted work | none |

### B. How to bring the local stack back up (it dies on every server restart)

Ports 8000 (backend) and 4173 (static+proxy) must both be listening.

1. **Backend** (isolated QA data, never the repo):
   ```powershell
   cd C:\Users\Arsham\Projects\habitflow
   $env:HABITFLOW_DATA_DIR="C:\Users\Arsham\AppData\Local\Temp\opencode\zdata"
   $env:BOT_USERNAME="zentra_qa_bot"; $env:ALLOW_NEW_DATA="true"
   python -c "import uvicorn; uvicorn.run('backend.api:app', host='127.0.0.1', port=8000, log_level='warning')"
   ```
2. **Frontend as served in production form** (dist + `/api` proxy — the dev server
   is NOT a substitute: `App.tsx` renders only a `DevLogin` test form under
   `import.meta.env.DEV`, so real auth UI requires this):
   ```powershell
   python C:\Users\Arsham\AppData\Local\Temp\opencode\serve_local.py   # http://127.0.0.1:4173
   ```
3. Health check: `curl http://127.0.0.1:8000/api/health` → `{"status":"ok"}`;
   `curl http://127.0.0.1:4173/api/health` → ok (proxied); `/` and `/landing` → 200.
4. If port 8000 says "only one usage of each socket address" — a previous backend
   instance (e.g. PID from an earlier shell) is already serving; check with
   `Get-NetTCPConnection -LocalPort 8000 -State Listen` before killing anything.

**Seeded QA account (local only, temp dir, never shipped):** `qa@zentra.test` /
`qa-password-123` — 6 habits, checklist, 61 focus sessions (re-dated so "today"
is honest), nutrition profile+targets, 90-day history, 9,528 XP, 6 achievements.

**Helper scripts** (all in `C:\Users\Arsham\AppData\Local\Temp\opencode\`, outside
the repo): `seed_zentra.py` (`call()` HTTP helper + credentials), `history_seed.py`,
`fix_focus_dates.py`, `nutrition_setup.py`, `check_local.py`, `serve_local.py`
(dist→4173 proxy to 127.0.0.1:8000), `serve_zentra.py` (older variant, points at
dead production — do not use).

### C. What was verified in a real browser this stage (all against the local stack)

- **20 routes × 4 viewports** (1440×900, 768×1024, 390×844, 360×740) via a
  same-origin iframe harness: `scrollWidth − clientWidth = 0` **everywhere**, no
  overflowing element, **no console errors**. Flags were explained, not suppressed:
  RTL left-side scrollbar, intentional `overflow-x:auto` scrollers, deliberately
  clipped SVG decoration.
- **18/18 themes distinct** by live computed CSS vars; **Midnight = `#0a0a0c` bg /
  `#131317` surface / `#c2413a` accent / `#e05a4f` bright**, green only in
  `--success`. Theme previews render inside cards; no photographic wallpaper;
  mountain art only in the Home `JourneyCard`.
- **Account export:** Settings → Download JSON produced a real
  `zentra-data-2026-11-28.json` (287,044 bytes), own data only.
- **Delete flow:** confirmation panel appears; **wrong password →
  `رمز عبور اشتباه است.`, account intact** (export still 200 afterwards). The real
  delete was never executed. Panel copy: irreversible warning, `لغو` / `تأیید حذف`,
  password input labeled `رمز عبور برای تأیید حذف`.
- **Nutrition:** `PUT /api/nutrition/profile` + `PUT /api/nutrition/targets` →
  `/calories` shows real targets, macro bars, insight sentence, Iranian food search
  and logging (no setup wizard).
- **Admin:** non-admin gets `دسترسی مدیریتی لازم را ندارید.` — its single console
  error is that expected 403, not a crash.
- **Auth gating:** prod build shows real login (email/Telegram/guest); Google
  button correctly hidden because `GOOGLE_CLIENT_ID` is unset.
- **Final gates after everything:** frontend `eslint` clean · build clean ·
  **219/219** · backend **512 passed** (run with `TEMP`/`TMP` redirected to
  `AppData\Local\Temp\opencode\pt` and `-o cache_dir=` because the default pytest
  cache/TEMP dirs have broken ACLs on this machine).

Screenshots (`browser.screenshot`) fail with *"Screenshot needs a visible tab"* when
the desktop window is not visible — fall back to DOM/computed-style checks.

### D. Honest classification of the whole brief right now

- **VERIFIED (local, real backend, real data):** all 20 routes' design/layout at 4
  viewports; 18 themes; Home; Habits/Checklist/Focus/Calories/Calendar/Progress/
  Activity/Analytics/Profile/Leaderboard/Challenges/Achievements/Groups/Connections/
  Settings/Appearance/Admin/Landing content; account export; delete wrong-password
  path; footer `تقدیم به M 💜` exactly; RTL Persian + English numerals; all gates.
- **FIXED BUT NOT DEVICE-VERIFIED:** Android launch/signing/recovery fixes
  (`74a00f15…` cert consistent across CI runs 44929717439/44930509108), notification
  channels, deep links — compiled only by CI, never run on a device.
- **BLOCKED:** production deploy (Railway 404 `Application not found` on `/`,
  `/landing`, `/api/health`; CLI OAuth refresh HTTP 403; no `RAILWAY_TOKEN`;
  Cloudflare blocks this IP from railway.com); native Google Sign-In end-to-end
  (needs `GOOGLE_CLIENT_ID` + Android OAuth client `app.zentra` + SHA-1); signed
  AAB (no `ZENTRA_KEYSTORE_*`); push (no Firebase config); Telegram end-to-end
  (bot token invalid/shared-in-chat — **rotate it**); PostgreSQL migration (JSON
  store still used); live screenshot diff vs mockup.
- **NOT IMPLEMENTED / NOT VERIFIED:** scheduled reminders/permissions;
  performance profiling; Play listing assets/legal; admin QA with a real admin
  account; empty-state audit on a fresh empty account.

### E. Ordered next steps (resume here)

1. Keep the local stack up (§B) — restart it first after any server restart.
2. Remaining brief items after §F–§I: a real-admin pass **on production** (blocked),
   Play listing assets/legal (blocked on account/assets decision), the daily-note
   UI (§K next steps) and route-by-route polish. Web reminders shipped in §K;
   push/background delivery stays NOT IMPLEMENTED on purpose. CI action-version
   upgrades are a small maintenance TODO.
3. Commit/push every step (already authorized by the user); the tree must be left
   clean after each push. Current HEAD is recorded at the top of this file.
4. Re-verify live (`/api/health`, assets, export/delete) only if Railway access is
   restored; until then report deploy as **BLOCKED**, never as done.

### F. Fresh-account empty-state audit + performance profile (2026-12-04, same session)

**Method:** registered a genuinely empty account through the real endpoint
(`empty@zentra.test` / `empty-password-123`, dashboard all zeros), logged in through
the **real login form** in the production build, then swept the shell. Navigation is
`history.pushState` + `popstate` (custom router in `App.tsx` — `location.hash`
changes do **nothing**; a harness that sets the hash silently measures Home
repeatedly, which was caught and corrected here).

**Result — all 18 in-shell routes + landing, empty account:**

- **Honest empty states everywhere, no fabricated data:** Home (weekly rhythm +
  activity feed empty copy), `هنوز عادتی نساخته‌ای`, `چک‌لیست خالی است`,
  `هنوز جلسه‌ای ثبت نشده`, `/progress` "نمای کلی هنوز شروع نشده",
  `/activity` "رویدادی در این بازه نیست", `/analytics` "برای این حوزه داده‌ای ثبت
  نشده" + the explicit "هیچ عدد ساختگی نمایش داده نمی‌شود", `/groups`,
  `/profile` (locked achievements), `/calories` → setup wizard step 1 of 4.
- **No `undefined` / `NaN` / `[object Object]` on any route.**
- **No stuck skeletons:** `/habits /calories /calendar /progress /activity` showed
  loading skeletons at 800 ms and all resolved with real content by ~3 s.
- **`/admin`** still gates: `دسترسی مدیریتی لازم را ندارید.`
- **`/leaderboard`** lists the other real local account — real data from the same
  local DB, not invented rows.
- **Overflow: `scrollWidth − clientWidth = 0` on every route at 360 and 768** for
  the empty account too (flagged `.os-shell/.os-main` nodes are full-width/RTL
  shell geometry, same explained class as before).

**Performance profile (production build served at 4173, empty account):**
16 requests, **~1.35 MB total** over the wire (JS ~1.02 MB in 8 requests,
CSS ~259 KB in 2, fonts ~137 KB in 5), first paint **172 ms**; route transitions
21 ms (cached data) to 349 ms (view including a real stats fetch) — all reached
their target view. Caveat: `serve_local.py` does **not gzip**, so these byte counts
are uncompressed local numbers; the production bundle itself is 483 kB / **157.85 kB
gzip** per the build output. **Not** measured: real-device perf, Lighthouse/CLS,
cold-cache mobile — no device available.

### G. Notification/scheduling status — what actually exists (2026-12-04, §G updated after §K)

Audited rather than assumed:

- **Web system notifications: SHIPPED in §K** (`lib/notify.ts`,
  `lib/reminders.ts`, `lib/useReminders.ts`, Settings row). Reminder times now
  raise a real browser notification — **only while a Zentra tab is open**, only
  for a habit with a valid `HH:MM` that is not yet done and is scheduled today,
  once per habit per local day. No push service, no background delivery, and the
  Settings copy says exactly that.
- **Web background/push delivery: NOT IMPLEMENTED** (deliberately): no push
  subscription, no server push, no persistent worker. Claims would be false.
- **In-app notification inbox:** active (`GET /api/notifications`, bell badge,
  mark-read/dismiss) — unchanged, always on regardless of permission.
- **Backend scheduler exists but is Telegram-only:** `services/scheduler_engine.py`
  drains an outbox on a one-minute tick (`main.py` group engine + past-day
  catch-up), and `GET /api/admin/bot` reports
  `scheduler: {"engine": "minute-tick", "active": bot_started}`. Locally it is
  **inactive** (no bot token here; a token shared in chat was invalid — **rotate it**).
- **Habit `reminder` field** now has a web consumer (§K) instead of being stored
  and ignored.
- **Android notification channels** were built in an earlier stage; still
  **uncompiled locally / device-unverified** (CI-only), gated on Firebase config.

Status: in-app **SHIPPED** · web system reminders **SHIPPED + locally verified
(denied state live; granted/default covered by unit tests only — the in-app
browser has notifications denied, so no granted-path live proof exists here)** ·
background/push **NOT IMPLEMENTED (and not claimed)** · Telegram **BLOCKED on a
valid token** · Android **BLOCKED on Firebase, device-unverified**.

### H. Admin QA with a real admin account — VERIFIED locally (2026-12-04)

Method: local backend restarted with `SUPER_ADMIN_EMAILS=qa@zentra.test` (the
env-driven allowlist from stage §3.19), then both API and UI exercised:

- **API:** allowlisted account → `GET /api/admin/overview` **200** (real numbers:
  `total_users 2`, `email_users 2`), `/api/admin/bot` 200, `/api/admin/audit-log`
  200 (real `account.register` entries with timestamps).
  Second, non-allowlisted account → **403** `دسترسی مدیریتی لازم را ندارید.`
- **UI `/admin`:** SUPER ADMIN shell with **11 Persian tabs** (نمای کلی، گروه‌ها،
  کاربران، قابلیت‌های ربات، مدیریت ربات، فرمان‌ها، تحلیل‌ها، گزارش‌ها، اعلان‌ها،
  گزارش ممیزی، سلامت سیستم — the earlier English-tab P2 is confirmed fixed).
  - **کاربران:** real table of both local users (level/XP/streak: 20 · 9,528 and
    1 · 0).
  - **گزارش ممیزی:** real audit events (`account.register`, actor, ISO time).
  - **سلامت سیستم:** Bot **Stopped**, Scheduler **Inactive**, Persistence **Ok**,
    data size 316 KB, users/habits 2/6 — honest negatives, no invented health.
  - **تحلیل‌ها:** true zeros for a new install.
  - No `undefined`/`NaN` on any tab.
- After verification the backend was restarted **without** the allowlist and the
  default denial re-checked (403), so the local stack is back to its default
  privilege configuration.

Status: admin QA moves from *NOT VERIFIED* to **VERIFIED (local, env-allowlisted
account)**. It is still not verified on production (deploy blocked) and the
allowlist behaviour on a real deployment needs a real owner email in Railway env.

### I. Release artifacts rebuilt from the pushed state (2026-12-04)

- Pushed every state-doc step to GitHub: `4d464aa..aa1c20b main -> main`
  (4 commits, all `docs(AI_STATE.md)` only — no source changed). `origin/main` ==
  local HEAD, tree clean.
- CI `ci` run **47352654629** on that push: **success**.
- Dispatched `apk` run **47352779835** from `aa1c20b`: **build job green in 3m49s**,
  produced artifacts `zentra-apk` + `zentra-aab`.
- **Independent local verification of the downloaded `app-debug.apk` (3,223,545 B)**
  with a Python APK-signing-block parser (keytool reports "not a signed jar" because
  the APK uses scheme v2/v3, which CI checks with `apksigner`):
  - v2 signer certificate SHA-256 =
    `74:a0:0f:15:c1:1a:9e:8e:07:49:b3:08:cb:47:ab:3c:…` — **same cert as the
    previous two CI runs**, so the upgrade-blocking signing mismatch from the
    launch-failure stage has not regressed.
  - 103 entries; **legacy `ic_launcher_round.png` present**; **network security
    config present**.
- **`app-release.aab` (2,358,474 B) is UNSIGNED** — `gh secret list` and
  `gh variable list` are both empty, so no `ZENTRA_KEYSTORE_*` and no
  `GOOGLE_CLIENT_ID` exist. This matches the workflow's documented behaviour
  (Gradle emits an honest unsigned AAB) and is **BLOCKED on Play keystore secrets**,
  not claimed as releasable.
- Warnings only (not failures): `actions/checkout@v4`, `setup-java@v4`,
  `upload-artifact@v4`, `setup-gradle@v4` target deprecated Node 20 runners —
  a future maintenance item, not a defect.

Status: release artifacts = **BUILT + SIGNATURE-VERIFIED (debug APK)**, **BLOCKED
(signed AAB)**. Nothing device-tested: no device/emulator exists here.

---

## Stage — theme-system rethink (2026-12-04, commit `dd87b8e`)

**Why:** the appearance gallery sold palettes it did not render — a stock photograph
covered the colour — the names borrowed third-party product names (Spotify/Duolingo/
Cyberpunk 2077/Tokyo Night), a `premium` tag gated nothing, `emoji` was dead weight
(one entry empty), and `love` promised "جزئیات قلبی" that no code draws. The user
authorized a full rethink of this system.

### What changed (all user-facing names are original Persian)

| Theme id (unchanged) | Old label | New label |
|---|---|---|
| `cyberpunk-2077` | سایبرپانک 2077 | **ولتاز** |
| `midnight` | نیمه‌شب | نیمه‌شب (unchanged — brand) |
| `spotify` | اسپاتیفای تاریک | **ریتم** |
| `duolingo` | دولینگو | **سیب سبز** |
| `duolingo-dark` | دولینگو تاریک | **زیتون** |
| `tokyo-night` | شب توکیو | **شب‌شهر** |
| `pixel` | پیکسل کوئست | **پیکسل** |
| `pastel` | شکوفهٔ پاستلی | **شکوفه** |
| `rose-quartz` | رز کوارتز | **یاس** |
| `love` | عشق | **مهربانی** (hint no longer claims heart details that don't exist) |
| `cosmic` | کهکشانی | **کهکشان** |
| `academia` | آکادمیا | **کتابخانه** |
| `cyber-lab` | آزمایشگاه سایبری | **آزمایشگاه** |
| `dark-rpg` | نقش‌آفرینی تاریک | **حماسه** |
| `ocean`/`forest`/`nature`/`frost` | unchanged | unchanged |

- **ids deliberately NOT renamed.** They are written to `localStorage`
  (`zentra_theme_v3`), matched by CSS `[data-theme='…']` selectors, the `uiSound.ts`
  map, `wallpaper-manifest.json`, `index.html`'s pre-paint bootstrap and the landing
  Rewards section; renaming would orphan every saved choice. The stable-id rule is now
  documented in the `ThemeMeta` type. Trademark exposure lives in *copy*, which is
  fully fixed; internal keys keep their legacy strings.
- `ThemeMeta` fields `emoji`, `category`, `concept` **removed** — nothing rendered
  `emoji`, and `category === 'premium'` fed a `ویژه ·` badge that gated no feature.
- **Gallery:** grouped into **DARK (11) / LIGHT (7)** with header rows; the preview is
  a miniature app shell (rail + panel + meter + CTA) painted from that theme's own
  four swatch tokens, so the card literally shows what the app will paint. Swatch
  titles are Persian (پس‌زمینه/سطح/رنگ تأکید/متن).
- **Photographs render nowhere now.** `tp-photo`/`tp-scrim` deleted; the licensed 21
  WebP stay on disk with their licence inventory (`docs/THIRD_PARTY_ASSETS.md`
  already says "retained but NOT in use"). `wallpaperSystem.test.ts` tightened from
  "one allowed consumer" to **zero loads allowed** (`src=` / `url()` to
  `/wallpapers/` — prose mentioning the folder still passes).

### New guard: `frontend/src/test/themeContract.test.ts` (7 assertions)

18 distinct themes · unique Persian labels with no Latin letters · no third-party
product names in label/hint · every palette signature distinct · **Midnight =
`#0a0a0c / #131317 / #c2413a / #ffffff` and its accent is not green-dominant** ·
preview driven by `meta.swatch` with no photo · gallery grouped 11/7.

### Verification (local only — production deploy still BLOCKED)

- Gates: `eslint` clean · `npm run build` clean · **226/226** tests
  (`npx vitest run --maxWorkers=2`; default parallel pool is flaky on this machine —
  see header note) · backend 512 unchanged (not touched).
- **Live browser, production build at `http://127.0.0.1:4173/appearance`:**
  `groups: ["DARK | تاریک | 11 تم", "LIGHT | روشن | 7 تم"]`, `count: 18`,
  `stages: 18`, `imgs: 0`, `tp-photo: 0`, `theme-card-concept: 0`,
  `overflow: 0`, **no console errors**, Midnight preview `rgb(10,10,12)` with CTA
  `rgb(194,65,58)` (= `#0a0a0c` / `#c2413a`). All 18 labels listed by the DOM sweep
  are the new Persian names above.
- Pushed: `2c31d55..dd87b8e main -> main`.

**Classification:** theme naming/gallery/photos = **VERIFIED (local)**. Still not
device-verified (no device exists here) and not seen on production (deploy BLOCKED).

### Next steps (after §J)

1. Rest of the "make it feel finished" pass: web notification permission + scheduled
   delivery (NOT IMPLEMENTED, §G), daily-note UI (`POST /api/notes` has no web UI),
   route-by-route polish — each as its own commit + push.
2. Play listing assets as labelled drafts (headless-Edge render, like the OG card).
3. Re-verify only if Railway access returns; until then report deploy **BLOCKED**.

---

## Stage — web habit reminders (2026-12-04, commit `a2d9316`, §K)

Step 1 of the "make it feel finished" pass, and the item §G previously recorded
honestly as NOT IMPLEMENTED: the `reminder` field existed end-to-end and the web
delivered nothing from it.

### What was built

| File | Role |
|---|---|
| `frontend/src/lib/reminders.ts` | Pure rules: `normalizeReminder` (only a real `HH:MM`, never a default), `dueReminders` (5-minute window absorbs polling jitter; skips `completed` and `due_today === false`), local-day `firedKey`/`hasFired`/`markFired`/`pruneFired` — injectable store, no browser APIs |
| `frontend/src/lib/notify.ts` | Permission truth (`unsupported/default/granted/denied`), `requestBrowserNotificationPermission` that returns whatever the browser answered (it never re-prompts after a denial), `showBrowserNotification` service-worker-first (mobile Chrome needs it) → constructor fallback → **returns false when nothing was shown**, so a failed delivery never burns the once-a-day key |
| `frontend/src/lib/useReminders.ts` | 60 s interval + `visibilitychange` + `zentra:permission`; polls `GET /api/habits` **only while permission is granted** (zero requests otherwise), reads `period.done_today` / `period.due_today` |
| `SettingsPage` notifications section | Real permission row replaces the static claim: «در انتظار مجوز / فعال / رد شده / پشتیبانی نمی‌شود», a grant button **only** in `default` (a denied prompt cannot be raised again from script), and copy that states plainly: shown only while Zentra is open on this device, no background delivery, in-app notifications always on |
| `App.tsx` | Mounts `useReminders(browserAuth === 'authenticated')` with the delivery model in the comment |

**Not built, deliberately:** push subscriptions, background/periodic delivery,
server-sent web push. Any of those would require infra this repo does not have,
and the Settings copy is written to match reality rather than ambition.

### Verification

- **Gates:** `eslint` clean · `tsc -b && vite build` clean (484.87 kB / 158.45 kB
  gzip, +0.6 kB gzip for the feature) · **240/240** frontend tests
  (`--maxWorkers=2`) · backend untouched (still 512).
- **14 new tests** in `src/test/notifications.test.tsx`: timing inside/outside the
  window, invalid/empty reminders, completed & not-scheduled-today exclusions,
  local-day dedupe + prune, permission mapping, no re-prompt after denial,
  no show without grant, constructor success, honest `false` when the browser
  refuses, and the Settings row/grant/hint copy (asserting the hint does **not**
  claim background delivery).
- **Live browser (production build, `http://127.0.0.1:4173/settings`):** the section
  renders «یادآور عادت‌ها (اعلان سیستمی)» with state **«رد شده»** — this in-app
  browser has notifications denied, and the UI shows the truth plus the correct
  guidance, with no unusable button. Screenshot captured.

### Classification

- Feature code + rules + copy: **VERIFIED (local, unit + live denied-state UI)**.
- The **granted** path is verified by unit tests only — no live browser here can
  be granted permission, so this is **FIXED BUT NOT DEVICE-VERIFIED**, not
  "tested on device".
- Background delivery: **NOT IMPLEMENTED (by design, not claimed)**.
- Production: **BLOCKED** (Railway 404), unchanged.

### Next steps (after §K)

1. Daily-note UI — `POST /api/notes` has no web surface yet.
2. Route-by-route polish sweep, then Play listing assets as labelled drafts.
3. Re-verify only if Railway access returns; until then report deploy **BLOCKED**.

---

## Stage — daily note UI on Home (2026-12-04, commit `35d79bd`, §L)

Step 2 of the "make it feel finished" pass.

**The gap:** `day.note` is stored by the backend, asked for by the Telegram flow
(`ask_daily_note` / `receive_daily_note`), printed in the daily report
(`services/daily_reports.py`), returned by `GET /api/dashboard` — and `api.ts`
had a `saveNote`/`getNotes` pair with **zero call sites**. The web had no way to
write the one field that holds the day in the user's own words.

**Built:**

- `DailyNoteCard` in the Home rail (between ریتم هفته and فعالیت‌های اخیر):
  seeded from the day being viewed, a real writing surface (500 chars, 3 rows),
  and an **explicit save button** — no invisible debounce that could store half
  a sentence. States: «تغییرات هنوز ذخیره نشده» / «در حال ذخیره…» /
  «ذخیره شد» / inline `role="alert"` «ذخیره نشد؛ متن پیش توست…».
- Failure never optimistically reports success and never discards the text.
- Day change remounts the card via `key={board.selected_date}` (the
  `react-hooks/set-state-in-effect` lint rule caught the naive effect; the key
  form is also correct React).
- Wide-screen grid: `.home-note` got its own row so `.home-activity` moving from
  row 4 → 5 keeps the full-width placement.

### Verification

- Gates: `eslint` clean · build clean (**244/244** tests, `--maxWorkers=2`).
- 4 new tests (`dailyNote.test.tsx`): prefill, save posts the viewed date +
  text, failure keeps text with no false «ذخیره شد», and no premature save
  claim while untouched.
- **Live, production build:** card renders with placeholder, save disabled until
  dirty → typed → saved → «ذخیره شد» → `GET /api/notes?date=2026-12-04`
  returned the persisted text (200) → **restored the QA account's note to `""`**
  and reloaded to confirm the empty state again. Screenshot captured.

### Classification

Daily-note UI: **VERIFIED (local, unit + live round-trip)** — not device-tested,
not seen on production (deploy **BLOCKED**).

### Next steps (after §L)

1. Route-by-route polish sweep (the "unfinished feel" pass), one commit per route.
2. Play listing assets as labelled drafts (headless-Edge render, as with the OG card).
3. Re-verify only if Railway access returns; until then report deploy **BLOCKED**.
## M. Accessibility pass — Lighthouse 1.0 + light-theme contrast (commit 7440265)

The polish pass is scored with the Lighthouse audit (desktop form factor, a11y /
best-practices / seo categories only — no performance score from this tool).
Before this step several routes failed real audits; every finding was fixed in
code, none were suppressed or hidden.

### What was fixed

- **Target sizes**: `--heat-cell-size` 13px → **20px** (20px + 4px gap = 24px
  WCAG 2.5.8 pointer pitch); the `max-width:560px` 10px override was removed, so
  phones scroll the heatmap instead of shrinking targets.
- **Dimmed-card rule**: whole-card alpha `opacity` blends text below 4.5:1, so dim
  values were capped at **.85** (`.conn-card.upcoming`, `.goal-card.done`,
  `.achievement-card`, `.habit-card.is-locked`) and secondary text inside those
  cards switched to `var(--ink)`.
- **Heading order**: featured challenge renders `<h2>` (page h1 → h2 → h3, no skips).
- **ARIA**: `.metric-empty` gets `role="img"`; bell `IconButton` label includes the
  unread count; habit card `aria-label` removed (visible name is the accessible
  name); landing brand `aria-label="زنترا ZENTRA"`; calories results
  `role="listbox"` → `role="group"` with `aria-current` instead of `option/aria-selected`.
- **Obscured text**: focus soundscape `.fs-tile` rebuilt as a grid so the action row
  no longer absolutely overlays the tile body (was 17.9px overlap).
- **Low-contrast text**: `.home-week-peak` (1.07:1), sidebar `kbd` (2.4:1),
  `.nav-group-title`, `.stat-empty`, `.habit-index`, `.lb-badge` (2.77:1),
  `.habit-sched` (4.29:1) — opacity hacks removed or tokens darkened.
- **Shell boot animation** is transform-only (`translateY`) so sampling never
  composite-blends text colors.

### Light-theme contrast rule (adopted)

Bright accent tones as 10–11px text on tinted surfaces fail 4.5:1 in the light
themes (duolingo green, academia brown, pastel rose). The fix is a **color-mix
toward `var(--ink)`** at the point of use — never alpha, since alpha composites
against whatever is behind:

- Badge tones: `color: color-mix(in srgb, var(--tone) 45%, var(--ink))`
  (accent / success / warning / danger) — verified 4.5:1+ on tinted badges.
- `.challenge-meta .reward`, `.challenge-cat`, `.habit-select`,
  `.food-result-copy small`, `.meal-panel header span`, `.meal-add`,
  `.meal-entry-calories` — mixed 60/40 toward `--ink` (reward/meal still need 45/55
  in duolingo; see Next steps).

### Verification

- **Lighthouse a11y = 1.0, BP = 1.0, SEO = 1.0** on **all 17 authenticated routes**
  under **academia (light)** and under **midnight (dark)**; `/landing` 1.0 too.
- duolingo + pastel sweeps found residual contrast fails (see Next steps) — they
  are open, not suppressed.
- Gates: eslint clean, build clean, **244/244** tests (`--maxWorkers=2`); backend
  untouched.

### Classification

- Accessibility fixes + academia/midnight sweeps: **VERIFIED (local, production
  build via serve_local.py)** — not device-tested; production deploy **BLOCKED**.
- duolingo/pastel residual contrast items: **NOT YET FIXED** (in progress at push time).

### Next steps (after M)

1. Finish the light-theme sweep: `.statblock-delta` (danger text, 3.3:1),
   `.challenge-meta .reward` / `.meal-add` need 45/55 mixes (60/40 still 3.95:1 in
   duolingo), `.telegram-invite-card a` white-on-accent 3.77:1 in pastel.
2. Sweep remaining light themes (rose-quartz, nature, frost) + one dark
   non-midnight theme across all routes.
3. Play listing assets as labelled drafts; then route-by-route polish.
4. Re-verify production only if Railway access returns; keep reporting deploy
   BLOCKED; never claim device verification.

## N. Theme-wide contrast + label-in-name completion (commits 5dacf0d, 84a1063)

Follow-up to §M: the accessibility metric is **Lighthouse a11y/BP/SEO per route,
per theme** — a theme passes only when every route is clean under it.

### Theme token fixes (root causes, not per-element patches)

| theme | token | was | now | why |
|---|---|---|---|---|
| frost (یخ‌زده) | `--muted` | `#648098` (4.13:1 on its own `--surface-2`) | `#52708a` | every route failed |
| tokyo-night (شب‌شهر) | `--muted` | `#7a82a0` (4.04:1 on `--elevated`) | `#868eae` | every route failed |
| love (مهربانی) | `--muted` | `#8f6876` (4.43:1 on surface-2) | `#86606e` | borderline |
| nature (باغ) | `.side-item kbd` | `opacity:.7` (alpha composites below 4.5:1) | solid `--ink` | 16 routes flagged |

Rule reinforced: **never alpha-dim text; mix toward `var(--ink)` at the point of
use** (badges 45/55, accent text 45/55, muted text 60/40, theme-card hint 70/30).

Other contrast fixes: `.statblock-delta` up/down, challenge `.reward`/
`.challenge-cat`, calendar `.habit-select`, food-result meta, meal header/add/
entry calories, telegram invite CTA (tinted surface + ink instead of
white-on-accent), calendar day `%` chip (solid surface chip — cyber-lab's bright
success fill measured 1.28:1 for bare muted text).

### Label in name (WCAG 2.5.3 — axe `label-content-name-mismatch`)

Two identity buttons carried an `aria-label` that did **not** contain their
visible text (avatar initials `کآ`, first name, `سطح 20`, level emoji). The rule
fires on any widget with `aria-label`, so the durable fix is **name from
content**:

- `.sidebar-identity` (expanded + collapsed) and the topbar avatar button lost
  their `aria-label`; an `.sr-only` "پروفایل" prefix keeps the purpose in the name.
- `IconButton.label` is now optional — required only when content does not name
  the control; `Avatar` gained a `decorative` prop for the inside-a-labelled-
  control case.
- `.sr-only` moved from the route-scoped charts stylesheet into
  `design-system.css` (it must exist on every route).
- `84a1063`: `.guest-banner` (button accent-on-tinted 1.78–4.3:1 → 45/55,
  span 4.48 → 60/40) and `.home-avatar-action` (aria-label could not contain the
  visible initials → name from content with sr-only prefix).

Root-causing note: the failing audit is theme-dependent (pixel theme's font
changes axe's visible-text computation), and both engines (Lighthouse's bundled
axe and axe 4.10.2) were satisfied only by content-based naming — label-string
patching could not be guaranteed across versions.

### Verification

- Lighthouse **a11y 1.0 / BP 1.0 / SEO 1.0, zero failures** on all 17 routes under
  **pixel, academia, midnight**; full 17-route sweeps also clean for duolingo,
  pastel, rose-quartz, nature, frost, love, ocean, forest, cosmic, tokyo-night,
  cyber-lab, dark-rpg (spotify, duolingo-dark, cyberpunk-2077 clean in their sweeps).
- `84a1063` re-checked on `/`, `/profile`, `/analytics`, `/progress` under frost,
  duolingo, academia, pastel, rose-quartz, nature, love, midnight **with the
  guest banner visible**.
- Gates: lint clean, build clean, **244/244** tests.

### Classification

- All items above: **VERIFIED (local, production build via serve_local.py)** —
  not device-tested; production deploy **BLOCKED** (Railway 404 / OAuth 403).

---

## O. 24/7 radio + cozy home + sidebar name fix (commits de98705, 1ca399b)

Research first: SomaFM's public `channels.json` (51 channels) was fetched and
**26+ stream URLs HTTP-verified 200**; now-playing JSON
(`https://somafm.com/songs/<id>.json`) verified with `Access-Control-Allow-Origin: *`.
Lofi Girl's own stream was deliberately NOT used (licensing).

### Radio (de98705)

- `frontend/src/lib/radio.ts` — 16 curated stations (Persian titles/genres/
  descriptions, typographic marks `♫ ♬ ✦ …`, never pictographic emoji), derived
  stream URLs, prefs with corrupt→default / out-of-range→clamp-to-0..1 loading,
  `fetchNowPlaying` that returns `null` instead of ever throwing, and a DOM
  CustomEvent bus (`zentra:radio:state` / `zentra:radio:command`, commands
  toggle/play/pause/status) so the shell player is the single `<audio>`.
- `components/radio/RadioPlayer.tsx` + `radio.css` — fixed bottom bar (desktop
  66px, opaque `var(--surface)` for deterministic contrast; mobile floating pill
  above the bottom nav): transport, station-panel popover, volume/mute persisted,
  60s now-playing poll while playing, **inline playback errors — never hidden**,
  no autoplay ever. Station art = `linear-gradient(135deg, var(--accent),
  var(--accent-bright))` (TS hex budget guard).
- Guests are locked out (matches the guest banner's promise).
- **Root fix:** `.os-shell` boot animation used `animation: … both`; Chrome fills
  the `to{transform:none}` keyframe as an identity matrix, which made the shell
  the containing block for **every** `position:fixed` descendant (radio bar,
  backdrops, FAB, mobile nav) — they anchored to the 2400px shell instead of the
  viewport, so audits never saw the bar. Now no fill-mode; `transform:none`.

### Cozy home (1ca399b)

- Live radio strip above the grid (art, station, now-playing line, 24/7 badge,
  one-tap play through the event bus); `RadioPlayer` broadcasts every state change
  so Home and the bar never disagree.
- Daily Persian couplet card (`HOME_VERSES`, public-domain canon: Saadi, Hadi,
  Hafez, Ferdowsi, Molavi) rotated by calendar day — index computed at module
  load (the suite forbids impure calls in render).
- Greeting header band tightened 232px → 172px so the screen reads dense.
- **Sidebar a11y root fix:** collapsed `.side-item` buttons had **no accessible
  name** (icon only, label unmounted, tooltip only on hover) → Lighthouse
  `button-name` 0.94. The label now stays in the DOM as `.sr-only` text when
  collapsed — name always comes from content.

### Verification

- Real playback in the browser (Groove Salad streaming, real now-playing track
  "Klangstein — Comet" fetched live); later the whole machine's external
  network dropped (even google.com failed from the tab) — that outage was
  environmental, not app-side.
- Lighthouse **a11y/BP/SEO 1.0, zero failures** on `/`, `/habits`, `/focus`,
  `/calendar`, `/appearance`, `/calories` with the bar in-viewport, and on `/` +
  `/focus` in **both collapsed and expanded sidebar states** after the fix.
- Gates: lint clean, build clean, **256/256** tests (12 new radio tests;
  `focusRedesign` flakes once under parallel load, passes 2× in isolation).

### Classification

- Radio, home cards, sidebar fix: **VERIFIED (local, production build via
  serve_local.py)** — production build served at `http://127.0.0.1:4173`.
  Not device-tested; production deploy **BLOCKED** (Railway 404 / OAuth 403).

### Next steps (after O)

1. Welcome/landing premium pass + Spotify-cozy polish, route-by-route.
2. Windows app: Electron (`desktop/`, serves `frontend/dist`, `/api` proxy,
   NSIS) + always-on-top radio overlay window; web gets a floating mini overlay
   first.
3. Re-verify production only if Railway access returns; keep deploy BLOCKED;
   never claim device verification; final report classifies every item
   VERIFIED / FIXED BUT NOT DEVICE-VERIFIED / BLOCKED / NOT IMPLEMENTED.

## P. Alpha release mission — status (2026-12-06, آذر ۱۴۰۵)

Mission: a polished, stable, publicly downloadable Windows Alpha plus a
professional website. Work resumed from §O; every change keeps the repo green
(lint / build / vitest / pytest) and honest (no fake data, no premature
claims).

### Delivered (pushed commits)

| Commit | What |
| --- | --- |
| `5d1c2be` | Website homepage rebuilt from scratch (`LandingPage.tsx`, old `sections/` deleted) |
| `69e7b3e` | Sign-in rebuilt as a Discord-style centered auth canvas |
| `f5d8aa4` | Single front door: `/`, `/landing`, unknown anonymous routes → LandingPage |
| `1867912` | Offline desktop: FastAPI backend bundled via PyInstaller one-file |
| `7ea6abd` | Packaged-path fix + file logging (`userData/logs`) |
| `0aa54b8` | Official icon assets (`desktop/build/icon.ico`) |
| `e3d2f16` | In-app Home Page: 13 surfaces → one calm daily overview (−375 lines) |
| `5923d4b` | Site pages: Features / Download / About / Feedback + shared chrome |
| `f6d8e79`, `5eea920`, `fc9c36d` | GitHub Actions `release.yml` (gates → bundle → NSIS → SHA-256 → opt-in publish) |
| `fe7e5c9` | Docs: README, INSTALL, ALPHA_NOTES, KNOWN_ISSUES, RELEASE, QA_MATRIX |

### Key decisions

- **Repo is PUBLIC** (owner-approved visibility flip) — releases and Issues
  are reachable by the public; the Download button points at
  `…/habitflow/releases`.
- **Publishing is never implicit**: `release.yml` builds on `workflow_dispatch`
  or a `v*` tag; the GitHub Release is created only with `publish=true` or a
  tag push, and only with explicit approval.
- Version source of truth = `desktop/package.json` (`0.1.0-alpha.N`); a vitest
  guard fails if the site's Download page drifts (read via `import.meta.glob`
  because CI typechecks with browser types only).
- `requirements.txt` now declares `httpx` (already imported by `api.py`).

### Verification snapshot (detail: `docs/QA_MATRIX.md`)

- Browser-VERIFIED: homepage, sign-in, Home redesign, 4 site pages, SPA
  navigation, feedback form, anonymous front door — desktop + 390 px,
  midnight + light themes, 0 px overflow.
- Packaged-VERIFIED: offline boot 8.6 s, guest CRUD persistence, crash restart
  ~1 s, orphan reap, clean quit, file logs; installer 129.8 MB with icon.
- CI: frontend gates green on runner; full release run builds installer +
  SHA-256 as artifact.

### Blocked (unchanged)

Railway production deploy (OAuth 403 / no `RAILWAY_TOKEN`); Telegram
end-to-end (rotate the invalid token); code signing (SmartScreen documented
instead); Android device verification + signed AAB + Google sign-in +
Firebase; `websearch` quota (402).

### Next steps (after P)

1. Explicit approval → publish `v0.1.0-alpha.1` release, then anonymous
   download end-to-end + checksum check.
   → **DONE (2026-12-06): released with the locally built, installed and
   boot-verified installer; anonymous download re-verified, SHA-256 matches.**
   Release: `https://github.com/arshamsarlak-web/habitflow/releases/tag/v0.1.0-alpha.1`
2. New features: Daily Planner, Goals, Weekly Review, Life Areas.
3. Deferred: Android widget completion, global `Ctrl+Shift+Z`, autostart,
   media keys; PostgreSQL migration.
4. Final report: classify every item VERIFIED / FIXED BUT NOT
   DEVICE-VERIFIED / BLOCKED / NOT IMPLEMENTED.
