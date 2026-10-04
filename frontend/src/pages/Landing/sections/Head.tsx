export function LandingHead({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <header className="lh-head">
      <span className="lh-kicker">{kicker}</span>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </header>
  )
}
