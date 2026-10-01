import { useEffect, useRef, useState } from 'react'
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
const DOT_STAGGER_MS = 45

function signatureOf(data: Point[]): string {
  return data.map((point) => `${point.label}:${point.value}`).join('|')
}

/**
 * Chart wrapper: one canonical SVG line/bar renderer.
 *
 * The line draws itself with a measured `getTotalLength()` so the dash sweep is
 * exactly one pass over the real path — never a guessed constant. It arms only
 * once the figure is on screen, so an off-screen chart never spends its
 * animation, and it re-arms when the data signature changes (a deliberate metric
 * switch) but never on an ordinary re-render. `prefers-reduced-motion` and the
 * app's `data-motion="reduced"` toggle both park the line fully drawn.
 */
export function ChartLine({ data, height = 180, unit = '', variant = 'line', className = '', formatValue }: ChartLineProps) {
  const figureRef = useRef<HTMLElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const signature = signatureOf(data)
  const [inView, setInView] = useState(false)
  const [measured, setMeasured] = useState('')

  const drawn = inView && measured === signature && data.length > 0

  // Measure the rendered path so `--line-length` matches the real geometry.
  useEffect(() => {
    const path = pathRef.current
    if (!path || typeof path.getTotalLength !== 'function') { setMeasured(signature); return }
    const length = (() => { try { return path.getTotalLength() } catch { return 0 } })()
    if (length > 0) path.style.setProperty('--line-length', String(Math.ceil(length)))
    setMeasured(signature)
  }, [signature, variant])

  // Arm the draw on first intersection only; without IO support, draw immediately.
  useEffect(() => {
    if (inView) return
    const node = figureRef.current
    if (!node || typeof IntersectionObserver !== 'function') { setInView(true); return }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setInView(true)
        observer.disconnect()
      }
    }, { threshold: 0.2 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [inView])

  if (data.length === 0) return null

  const max = Math.max(...data.map((point) => point.value), 0)
  const min = Math.min(...data.map((point) => point.value), 0)
  const span = max - min || 1
  const stepX = data.length > 1 ? (VIEW_W - PAD * 2) / (data.length - 1) : 0
  const y = (value: number) => VIEW_H - PAD - ((value - min) / span) * (VIEW_H - PAD * 2)
  const points = data.map((point, index) => ({ x: PAD + index * stepX, y: y(point.value) }))
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const show = (value: number) => formatValue ? formatValue(value) : `${formatNumber(value)}${unit}`

  return (
    <figure ref={figureRef} className={`chart${variant === 'line' && drawn ? ' is-drawn' : ''}${className ? ` ${className}` : ''}`}>
      {variant === 'line' ? <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} style={{ height }} role="img"
        aria-label={`نمودار ${data.length} نقطه‌ای`} preserveAspectRatio="none">
        <path ref={pathRef} key={signature} className="chart-line" d={path} fill="none" vectorEffect="non-scaling-stroke" />
        {points.map((point, index) => <circle
          key={data[index].label}
          className="chart-dot"
          cx={point.x}
          cy={point.y}
          r={4}
          style={{ animationDelay: `${700 + index * DOT_STAGGER_MS}ms` }}
        >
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
  )
}
