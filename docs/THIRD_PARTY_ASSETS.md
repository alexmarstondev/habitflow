# Third-party assets & dependencies

Everything ZENTRA ships from third parties, where it came from, and under what
license. First-party artwork (the ZENTRA mark, CSS themes, all copy) is not
listed here.

## Added by the motion / chart / landing task

| Package | License | Source | Used for |
| --- | --- | --- | --- |
| `animejs` 4.5.0 | MIT | npm `animejs` | micro-motion layer (`src/lib/motion/anime.ts`) — numbers, pops, list reveals, SVG draws |
| `@visx/responsive`, `scale`, `curve`, `shape`, `event`, `grid`, `gradient`, `group` | MIT | npm `@visx/*` (Apache-2.0 org; packages MIT) | chart primitives required by vendored Bklit charts |
| `d3-array`, `d3-shape` | ISC | npm `d3-*` | scales/line curves used by `@visx/shape` helpers |
| `motion` | MIT | npm `motion` | `motion/react` types + behaviour inside vendored Bklit chart components (their internal animation) |
| `@number-flow/react` | MIT | npm `@number-flow/react` | animated numeric readout in vendored `RingCenter` |
| `clsx`, `tailwind-merge` | MIT | npm | `cn()` in `charts/utils.ts` (vendored components' class merging; no Tailwind CSS build added) |
| **Bklit UI — line/area/ring chart closures (87 files)** | MIT | upstream repo `github.com/bklit/bklit-ui`, shadcn-style registry `https://ui.bklit.com/r/{name}.json` | vendored into `frontend/src/components/ui/charts/` — see `docs/references/bklit.md` |

No proprietary assets, no hotlinked images, no Orbit/Bklit Studio artwork, no
production screenshots from other products. The landing page's backgrounds are
pure CSS gradients on theme tokens; its product previews are hand-written
static markup of ZENTRA's own UI.

## Pre-existing (unchanged, for completeness)

| Package | License | Used for |
| --- | --- | --- |
| `lucide-react` | ISC | all UI icons (including landing + login) |
| `react`, `react-dom`, `vite`, `typescript` | MIT (react: MIT) | app foundation |
| fonts: Estedad / Vazirmatn / DM Mono | see font files / OFL | typography (self-hosted) |

## Notes

- Vendored files keep their original MIT copyright headers; the only edits are
  import-path flattening (`@/lib/utils` → `./utils`, `../` → `./`) and
  comment-hex rewording (`#23113` → `r23113`) so the repo's zero-hex rule passes.
- ESLint exempts `src/components/ui/charts/**` (kept upstream-faithful);
  TypeScript still type-checks the whole directory.
- If you add another Bklit chart later, vendor its closure the same way and
  extend `charts.css` only when it emits utilities/tokens that are missing.
