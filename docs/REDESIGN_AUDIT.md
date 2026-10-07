# Zentra v2 — Redesign Audit

> Required before coding. Every page was opened in a real browser at 1440×900 and read
> in source. Screenshots: `shots/v2/`. No functionality is removed by this pass.

## The finding that reframes everything

**The accent in the shipped product is crimson `#c1494c`, not emerald.** The brief names
emerald as the Zentra identity. Every screenshot in this audit shows the same
consequence: "danger", "inactive", "live" and "brand" are all painted the *same* red, so
the active nav item, the primary CTA, the focus ring and the chart line all read as
errors. This is why the app looks unfinished rather than premium — it is not a layout
problem alone, it is a semantic one.

| Page | 1. User's goal | 2. Unnecessary information | 3. Main action | 4. How it fails to feel premium |
|---|---|---|---|---|
| **Home** | "What do I do next?" | Streak shown **3×** (level chip, hero card, stat row). A weekly chart with no data. A 0-minute hero number as the largest type on the page. | Competing — 1 big CTA + 4 quick actions | ~450px dead void bottom-right; six bordered boxes of equal weight, so nothing leads |
| **Habits** | Tick off today's habits | — | Check off | One thin list row; no identity, no journey, no sense of progress |
| **Focus** | Start deep work | — | Start timer | Genuinely good: cinematic ring, sound controls. Strongest page |
| **Calories** | Log today's food | Onboarding gate on first run | Complete wizard | Now routed (was unreachable). Wizard restyled this session |
| **Progress** | Am I improving? | Tabs are good | Read a trend | Reads as a stat table, not a story |
| **Activity** | What did I do? | — | Filter | Timeline is real and correct |
| **Leaderboard** | Where do I rank? | — | — | Correctly empty with 0 XP. Needs the "why am I not ranked" reason |
| **Challenges** | Compete | — | Join | Merged with Achievements into one destination this session |
| **Profile** | Who am I? | XP restated in two places | Edit profile | Was 6 defects; fixed this session |
| **Settings** | Change a setting | — | Save | 7 bordered cards, no grouping |
| **Connections** | Link accounts | — | Connect | Flat |
| **Admin** | Operate | — | Act | 11 tabs, dense by design |

## Systemic rules for the redesign

1. **Emerald is the only accent.** Reserve red strictly for destructive/danger. Nothing
   navigational or positive may use it.
2. **One primary action per screen.** If two buttons compete, one becomes secondary.
3. **Numbers only appear once.** No metric is restated across a chip, a card and a row.
4. **A zero is not a hero.** An empty state with a reason beats a giant `۰`.
5. **No dead quadrants.** If the right column ends early, the layout must fill or
   re-balance — a command center with a void reads as broken.