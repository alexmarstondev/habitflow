import { useEffect, useMemo, useRef, useState } from 'react'
import type { FocusSession } from '../../api'
import { toFaDigits } from '../../lib/format'
import { animateSvgPath } from '../../lib/motion/anime'

type VizMode = 'donut' | 'ring' | 'bar'

/** One theme-aware colour per slice; every token already adapts per theme. */
const VIZ_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--accent)', 'var(--success)', 'var(--warning)']
const VIZ_MODES: [VizMode, string][] = [['donut', 'دونات'], ['ring', 'حلقه'], ['bar', 'نوار فشرده']]

function polarPoint(cx: number, cy: number, r: number, angleDeg: number) {
  const angle = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }
}

function donutArcPath(cx: number, cy: number, r: number, fromDeg: number, toDeg: number): string {
  const start = polarPoint(cx, cy, r, fromDeg)
  const end = polarPoint(cx, cy, r, toDeg)
  const largeArc = toDeg - fromDeg > 180 ? 1 : 0
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

/**
 * Study distribution for the part report: every slice is real recorded time,
 * grouped by subject out of the loaded focus history. Donut/ring share one
 * SVG (the ring is just a thinner stroke), the compact bar is a stacked
 * width bar — switching between them is a CSS transition, and the arc draw
 * itself runs once, when the report opens.
 */
export function StudyDistribution({ sessions }: { sessions: FocusSession[] }) {
  const [mode, setMode] = useState<VizMode>('donut')
  const svgRef = useRef<SVGSVGElement | null>(null)

  const segments = useMemo(() => {
    const bySubject = new Map<string, number>()
    for (const session of sessions) {
      const minutes = Number(session.minutes) || 0
      if (minutes <= 0) continue
      const key = (session.subject || session.session_name || session.label || 'سایر').trim() || 'سایر'
      bySubject.set(key, (bySubject.get(key) ?? 0) + minutes)
    }
    const rows = [...bySubject.entries()]
      .map(([name, minutes]) => ({ name, minutes }))
      .sort((a, b) => b.minutes - a.minutes)
    const head = rows.slice(0, 5)
    const rest = rows.slice(5).reduce((sum, row) => sum + row.minutes, 0)
    if (rest > 0) head.push({ name: 'سایر', minutes: rest })
    return head.map((row, index) => ({ ...row, color: VIZ_COLORS[index % VIZ_COLORS.length] }))
  }, [sessions])

  const totalMinutes = segments.reduce((sum, row) => sum + row.minutes, 0)

  const arcs = useMemo(() => {
    if (totalMinutes <= 0) return []
    let cursor = 0
    return segments.map((segment) => {
      const sweep = (segment.minutes / totalMinutes) * 360
      const gap = segments.length > 1 ? 2.5 : 0
      const from = cursor + gap / 2
      const rawTo = cursor + sweep - gap / 2
      const to = rawTo - from >= 359.9 ? from + 359.9 : Math.max(from + 0.5, rawTo)
      cursor += sweep
      return { ...segment, d: donutArcPath(90, 90, 64, from, to) }
    })
  }, [segments, totalMinutes])

  // Draw once on open — the modal unmounts between reports, so a reopened
  // report animates again while the same open report never loops.
  const drawnRef = useRef(false)
  useEffect(() => {
    if (drawnRef.current || !svgRef.current) return
    const paths = svgRef.current.querySelectorAll<SVGPathElement>('.viz-seg')
    if (paths.length === 0) return
    drawnRef.current = true
    paths.forEach((path, index) => animateSvgPath(path, 640, 60 + index * 70))
  }, [arcs.length])

  return (
    <div className="viz" data-mode={mode} data-testid="study-distribution">
      <div className="viz-head">
        <span className="section-label">STUDY DISTRIBUTION</span>
        <h3>توزیع زمان مطالعه</h3>
      </div>

      {totalMinutes === 0 && <p className="viz-empty">هنوز داده‌ای برای توزیع مطالعه ثبت نشده است.</p>}

      {totalMinutes > 0 && <>
        <div className="viz-stage">
          <svg className="viz-graphic" ref={svgRef} viewBox="0 0 180 180" role="img" aria-label="توزیع زمان مطالعه به تفکیک درس">
            <circle className="viz-track" cx="90" cy="90" r="64" />
            {arcs.map((arc) => (
              <path key={arc.name} className="viz-seg" d={arc.d} stroke={arc.color} />
            ))}
          </svg>
          <div className="viz-bar" aria-hidden="true">
            {arcs.map((arc) => (
              <i key={arc.name} style={{ width: `${(arc.minutes / totalMinutes) * 100}%`, background: arc.color }} />
            ))}
          </div>
          <div className="viz-total"><b>{toFaDigits(totalMinutes)}</b><small>دقیقه</small></div>
        </div>

        <div className="viz-modes" role="group" aria-label="حالت نمایش">
          {VIZ_MODES.map(([value, text]) => (
            <button key={value} type="button" className={mode === value ? 'active' : ''}
              aria-pressed={mode === value} onClick={() => setMode(value)}>{text}</button>
          ))}
        </div>

        <ul className="viz-legend">
          {arcs.map((arc) => (
            <li key={arc.name}>
              <i style={{ background: arc.color }} />
              <span>{arc.name}</span>
              <b>{toFaDigits(arc.minutes)} دقیقه</b>
              <small>{toFaDigits(Math.round((arc.minutes / totalMinutes) * 100))}%</small>
            </li>
          ))}
        </ul>
      </>}
    </div>
  )
}
