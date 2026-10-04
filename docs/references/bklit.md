# Bklit UI — vendored chart components

## What was taken

Source: **Bklit UI** (MIT) — <https://github.com/bklit/bklit-ui>, shadcn-style
registry served from `https://ui.bklit.com/r/{name}.json` (the `bklit.com`
registry/marketing site is the distribution channel; the code license is MIT
in the upstream repo).

The app has **no Tailwind and no shadcn CLI**, so the official
`npx shadcn add` path does not apply. Components were fetched from the
registry JSON and vendored manually into:

```
frontend/src/components/ui/charts/     (87 files, MIT headers preserved)
```

### Scoped to what the product actually needs

| Registry chart | Status | Reason |
| --- | --- | --- |
| `line-chart` (+ `line`, tooltip/grid shells) | **vendored** | Home weekly trend — Home had no chart |
| `area-chart` (+ `area`) | **vendored** | Progress trend — replaces `ChartLine` on Overview |
| `ring-chart` (+ `ring`, `ring-center`) | **vendored** | Calories — replaces the hand-rolled conic ring |
| `bar-chart`, `heatmap` | skipped | already covered by `ChartLine` (bar variant) and the existing habit/calendar heatmaps — no duplicate chart systems |

## Integration points (exactly three)

- `views/Dashboard.tsx` → `WeeklyRhythm` now renders a compact
  `LineChart` over real `week_activity` scores (Persian weekday labels,
  `aspectRatio="3 / 1"`, no grid/tooltip — quiet, not theatre).
- `views/Progress.tsx` → Overview trend swapped from `ChartLine` to
  `AreaChart` (same `{label, value}[]` data, same slot, empty-state untouched).
- `views/CaloriesPage.tsx` → `.nutrition-ring` conic-gradient div replaced by
  `RingChart` + `Ring` + `RingCenter` (remaining kcal in the centre, same 136px slot).

## How styling works without Tailwind

`components/ui/charts/charts.css` (imported by the three entry files) does two jobs:

1. **Scoped token bridge** — `.bklit-chart` maps the shadcn/chart custom
   properties (`--chart-line-primary`, `--chart-grid`, `--chart-tooltip-*`, …)
   onto ZENTRA theme tokens (`var(--accent)`, `var(--line)`, `var(--elevated)` …).
   Missing palette slots (`--chart-4/5`) are derived with `color-mix`.
   **Zero literal colours** — the repo's designSystem test scans every source
   file for hex values.
2. **Utility subset** — hand-written CSS for exactly the Tailwind utility
   classes the vendored components emit (flex/spacing/typography/arbitrary
   `[--prop:…]` utilities). `dark:` variants were dropped (the app themes via
   tokens, not a `.dark` class).

Integration wrappers pass `className="bklit-chart …"` so tokens are always in scope.

## Kept out of the repo's lint

`eslint.config.js` ignores `src/components/ui/charts/**`: the vendored code is
kept byte-faithful to upstream (except path/comment tweaks) and lints against
this repo's React rules produce only noise. TypeScript still type-checks it
(`tsconfig` includes it — it passes with 0 errors).

## Comment-hex fix

Three vendored files referenced WebKit bug numbers as `#23113` / `#226`
inside comments — the designSystem hex scan flags comments too, so they were
rewritten as `r23113` / `r226` (same meaning, no `#`).

## Deviations from upstream

Besides the import-path flatten and the comment-hex fix above, **one behavioural
passthrough** was added (2026-10-04):

- `dateLabels?: string[]` — threaded through `LineChartProps` / `AreaChartProps`
  → `ChartInner` → `TimeSeriesChartInner`, where it replaces the
  `shortDateFmt.format(xAccessor(d))` label derivation (`time-series-chart-shell.tsx`).
  Upstream hard-codes `en-US` date formatting in `chart-formatters.ts` and
  exposes no override, so the Persian weekly axis (Dashboard `WeeklyRhythm`)
  and the fa-IR month/day axis (Progress trend) could not render without it.
  The x-domain itself stays a real time scale (`xDataKey` = ISO date); only the
  display labels are supplied per chart. Default behaviour (label omitted) is
  unchanged.
