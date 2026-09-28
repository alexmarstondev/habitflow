import './ui.css'
import { formatNumber } from '../../lib/format'

type Point = { label: string; value: number }

type ChartLineProps = {
  data: Point[]
  height?: number
  unit?: string
  /** Renders bars instead of a line (used for planned-vs-actual comparisons). */
  variant?: 'line' | 'bar'
  className?: string
  formatValue?: (value: number) => string
}

const VIEW_W = 600
const VIEW_H = 160
const PAD = 16

/**
 * Chart wrapper: one canonical SVG line/bar renderer. The draw-in animation is
 * pure CSS and only runs when the node is inserted, so it never re-animates on
 * re-render; `prefers-reduced-motion` disables it in the stylesheet
 * (Appendix A.1, Section 11).
 */
export function ChartLine({ data, height = 180, unit = '', variant = 'line', className = '', formatValue }: ChartLineProps) {
  if (data.length === 0) return null

  const max = Math.max(...data.map((point) => point.value), 0)
  const min = Math.min(...data.map((point) => point.value), 0)
  const span = max - min || 1
  const stepX = data.length > 1 ? (VIEW_W - PAD * 2) / (data.length - 1) : 0
  const y = (value: number) => VIEW_H - PAD - ((value - min) / span) * (VIEW_H - PAD * 2)
  const points = data.map((point, index) => ({ x: PAD + index * stepX, y: y(point.value) }))
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const show = (value: number) => formatValue ? formatValue(value) : `${formatNumber(value)}${unit}`

  return <figure className={`chart ${className}`.trim()}>
    {variant === 'line' ? <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} style={{ height }} role="img"
      aria-label={`نمودار ${data.length} نقطه‌ای`} preserveAspectRatio="none">
      <path className="chart-line" d={path} fill="none" vectorEffect="non-scaling-stroke" />
      {points.map((point, index) => <circle key={data[index].label} className="chart-dot" cx={point.x} cy={point.y} r={4}>
        <title>{`${data[index].label}: ${show(data[index].value)}`}</title>
      </circle>)}
    </svg> : <div className="chart-bars" style={{ height }}>
      {data.map((point) => <div key={point.label} className="chart-bar-cell">
        <span className="chart-bar" style={{ height: `${((point.value - min) / span) * 100}%` }} title={`${point.label}: ${show(point.value)}`} />
        <small>{point.label}</small>
      </div>)}
    </div>}
    <figcaption className="chart-caption">{data.map((point) => `${point.label}: ${show(point.value)}`).join(' · ')}</figcaption>
  </figure>
}
