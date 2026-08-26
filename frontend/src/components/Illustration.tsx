/* Purpose-built inline illustrations for empty states — tiny, theme-aware
   (they inherit CSS custom properties), and zero network cost. */

type Kind = 'growth' | 'goal' | 'focus'

export default function Illustration({ kind, size = 120 }: { kind: Kind; size?: number }) {
  if (kind === 'growth') return <GrowthPath size={size} />
  if (kind === 'goal') return <GoalMountain size={size} />
  return <FocusCalm size={size} />
}

function GrowthPath({ size }: { size: number }) {
  return <svg viewBox="0 0 160 120" width={size} height={size * 0.75} aria-hidden="true"
    fill="none" stroke="var(--accent-bright)" strokeWidth="2.4" strokeLinecap="round">
    {/* path */}
    <path d="M14 104 C 52 100, 58 78, 84 70 C 110 62, 118 40, 146 26"
      stroke="var(--line)" strokeWidth="3.5" strokeDasharray="1 8" />
    {/* milestones */}
    {[[30, 99], [66, 80], [102, 57]].map(([cx, cy], i) => (
      <g key={i}>
        <circle cx={cx} cy={cy} r="6" fill="var(--surface-2)" />
        <path d={`M${cx - 2.6} ${cy} l2 2.4 l4 -5`} stroke="var(--success)" strokeWidth="2" />
      </g>
    ))}
    {/* flag at summit */}
    <path d="M146 26 v-16 M146 10 h13 l-4.5 4.5 L159 19 h-13" stroke="var(--accent-bright)" strokeWidth="2.6" />
    {/* sprout */}
    <path d="M20 108 q0 -9 8 -12 M28 96 q-8 0 -11 7 M28 96 q7 -1 9 6"
      stroke="var(--success)" strokeWidth="2.2" />
  </svg>
}

function GoalMountain({ size }: { size: number }) {
  return <svg viewBox="0 0 160 120" width={size} height={size * 0.75} aria-hidden="true"
    fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 104 L58 34 L82 72 L102 46 L148 104 Z"
      stroke="var(--line)" strokeWidth="3" fill="color-mix(in srgb, var(--accent) 7%, transparent)" />
    <path d="M58 34 l10 -8 l9 12" stroke="var(--accent-bright)" strokeWidth="2.8" />
    {/* target on the peak */}
    <circle cx="68" cy="22" r="9" stroke="var(--accent-bright)" strokeWidth="2.4" />
    <circle cx="68" cy="22" r="4" stroke="var(--accent-bright)" strokeWidth="2" />
    <circle cx="68" cy="22" r="1.2" fill="var(--accent-bright)" />
    {/* climber dots */}
    <circle cx="44" cy="64" r="3" fill="var(--chart-2)" />
    <circle cx="90" cy="60" r="3" fill="var(--chart-3)" />
  </svg>
}

function FocusCalm({ size }: { size: number }) {
  return <svg viewBox="0 0 160 120" width={size} height={size * 0.75} aria-hidden="true"
    fill="none" strokeLinecap="round">
    <circle cx="80" cy="60" r="42" stroke="var(--line)" strokeWidth="3" strokeDasharray="2 7" />
    <circle cx="80" cy="60" r="28" stroke="var(--accent-bright)" strokeWidth="2.6"
      strokeDasharray="132" strokeDashoffset="46" transform="rotate(-90 80 60)" />
    <circle cx="80" cy="60" r="4.5" fill="var(--accent-bright)" />
    {/* breathing ticks */}
    {[0, 60, 120, 180, 240, 300].map((angle) => (
      <line key={angle}
        x1={80 + 48 * Math.cos(angle * Math.PI / 180)}
        y1={60 + 48 * Math.sin(angle * Math.PI / 180)}
        x2={80 + 54 * Math.cos(angle * Math.PI / 180)}
        y2={60 + 54 * Math.sin(angle * Math.PI / 180)}
        stroke="var(--muted)" strokeWidth="2" opacity=".55" />
    ))}
  </svg>
}
