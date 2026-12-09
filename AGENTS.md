# AGENTS.md — rules for every agent working in this repo

## The rules that never bend

- **Push after every step.** When a step is done: run the gates, `git add` only the touched files, commit with a one-line message, `git push`. An unpushed step does not exist for the next agent — and Railway auto-deploys `main`, so pushing is also how the user sees the work.
- **Gates before every push.** Frontend: `npm run lint`, `npm run build`, `npx vitest run --testTimeout=30000 --maxWorkers=2` (265 tests). Backend: `python -m pytest backend/tests --basetemp=<fresh dir>` (548 tests). All green or the step is not done.
- **Releases only on explicit human approval.** The user has approved the next one: full public `v0.1.0-alpha.2` (installer + GitHub Release + download link on the site). Never claim code signing exists.
- **Product constraints.** No fake data, testimonials, or placeholder content; no dead buttons; no hardcoded secrets. The footer stays exactly `تقدیم به M 💜`. RTL Persian, English numerals. Icons are lucide or typographic — never emoji-as-icon. Design-system hex budgets are enforced by `frontend/src/test/designSystem.test.ts`; new UI must keep those tests green.

## State before you start, state when you finish

Read **`docs/HANDOFF.md`** first: what is already shipped, the ordered queue, blocked items, and the local dev/QA environment (servers, scripts, test accounts). It is the single handoff file — if your work changes what it says, update it in the same step you push, so the next agent starts from truth. When it disagrees with `git log`, `git log` wins and HANDOFF is stale — fix it.

Deep history lives in `docs/AI_STATE.md`; QA status in `docs/QA_MATRIX.md`; open defects in `docs/KNOWN_ISSUES.md`; release mechanics in `docs/RELEASE.md`. Reach for those on demand — HANDOFF points you there.
