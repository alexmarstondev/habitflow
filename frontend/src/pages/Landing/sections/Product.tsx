import { LandingHead } from './Head'

const macroBars = [
  { label: 'پروتئین', value: 82, target: 120, unit: 'گرم' },
  { label: 'کربوهیدرات', value: 164, target: 240, unit: 'گرم' },
  { label: 'چربی', value: 41, target: 70, unit: 'گرم' },
]

/** Deterministic 0–4 level so the preview looks organic but never random. */
function heatLevel(index: number): number {
  const wave = (index * 7 + (index >> 2) * 3 + ((index % 9) * 5)) % 17
  if (wave === 0) return 0
  if (wave < 4) return 1
  if (wave < 8) return 2
  if (wave < 13) return 3
  return 4
}

export function Product() {
  const cells = Array.from({ length: 126 }, (_, index) => heatLevel(index))
  return (
    <section className="lh-section" id="preview">
      <LandingHead kicker="LIVE PREVIEW" title="همین‌جا ببین: این دفتر این‌طور کار می‌کند"
        sub="سه نمونهٔ کوچک از صفحه‌های واقعی برنامه — اعداد و رنگ‌ها از همان سیستم طراحی خود زنترا آمده‌اند." />

      <div className="lh-demos">
        {/* Focus timer */}
        <article className="lh-card lh-demo" aria-hidden="true">
          <span className="section-label">FOCUS SESSION</span>
          <div className="lh-timer">
            <b>25:00</b>
            <div className="lh-timer__bar"><i style={{ width: '62%' }} /></div>
            <small>تمرکز روی «مطالعهٔ فصل 4»</small>
          </div>
          <div className="lh-timer__actions">
            <span className="lh-cta lh-cta--sm">ادامه</span>
            <span className="lh-cta lh-cta--ghost lh-cta--sm">پایان</span>
          </div>
        </article>

        {/* Nutrition macros */}
        <article className="lh-card lh-demo" aria-hidden="true">
          <span className="section-label">TODAY'S FUEL</span>
          <div className="lh-macros">
            {macroBars.map((macro) => (
              <div key={macro.label}>
                <span>{macro.label}</span>
                <b>{macro.value} <small>/ {macro.target} {macro.unit}</small></b>
                <i><em style={{ width: `${Math.round((macro.value / macro.target) * 100)}%` }} /></i>
              </div>
            ))}
          </div>
        </article>

        {/* Activity heatmap */}
        <article className="lh-card lh-demo lh-demo--wide" aria-hidden="true">
          <span className="section-label">ACTIVITY MAP</span>
          <div className="lh-heat">
            {cells.map((level, index) => <i key={index} data-l={level} />)}
          </div>
          <small className="lh-demo__note">نقشهٔ فعالیت — هر خانه یک روز</small>
        </article>
      </div>
    </section>
  )
}
