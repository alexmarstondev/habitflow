type ProgressRingProps = { value: number; size?: number }

export function ProgressRing({ value, size = 132 }: ProgressRingProps) {
  const radius = 46
  const circumference = 2 * Math.PI * radius
  return <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${value}% تکمیل`}><svg viewBox="0 0 110 110" aria-hidden="true"><circle className="ring-track" cx="55" cy="55" r={radius} /><circle className="ring-value" cx="55" cy="55" r={radius} style={{ strokeDasharray: circumference, strokeDashoffset: circumference - (value / 100) * circumference }} /></svg><strong>{value}%</strong></div>
}
