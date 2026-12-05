import { ArrowLeft } from 'lucide-react'
import { ZentraIcon } from '../../../components/ui/ZentraIcon'
import { THEMES } from '../../../lib/theme'
import { LandingHead } from './Head'

const themeIds = ['midnight', 'duolingo', 'ocean', 'forest', 'tokyo-night']
const themes = themeIds
  .map((id) => THEMES.find((meta) => meta.id === id))
  .filter((meta): meta is NonNullable<typeof meta> => Boolean(meta))

const audiences = [
  { title: 'دانش‌جو و دانش‌آموز', body: 'مطالعه، مرور روزانه و کنار آمدن با امتحان‌ها با یک ریتم مشخص.' },
  { title: 'ورزش و سلامت', body: 'عادت‌های حرکتی، آب خوردن و تغذیه در کنار هم، بدون جدول‌های جداگانه.' },
  { title: 'کار عمیق و خلاقیت', body: 'تایمر تمرکز، چک‌لیست کارها و گزارشی که آخر روز نشان می‌دهد کجا بودی.' },
]

export function Rewards({ onEnter }: { onEnter: () => void }) {
  return (
    <>
      <section className="lh-section">
        <LandingHead kicker="PROGRESS & REWARDS" title="پیشرفتت را ببین، جشن بگیر"
          sub="XP، سطح، استریک و نشان‌ها — انگیزه‌ای که از دادهٔ واقعی خودت ساخته می‌شود، نه از وعده." />
        <div className="lh-rewards">
          <article className="lh-card lh-level">
            <span className="section-label">LEVEL 7</span>
            <b>سطح 7 · کاوشگر</b>
            <div className="lh-xp"><i style={{ width: '64%' }} /></div>
            <small>64% تا سطح بعدی — 360 XP مانده</small>
          </article>
          <article className="lh-card lh-badges">
            <span className="section-label">BADGES</span>
            <div className="lh-badge-row">
              <span title="یک هفته استمرار"><ZentraIcon name="streak" size={20} /></span>
              <span title="روز کامل"><ZentraIcon name="perfectDay" size={20} /></span>
              <span title="هدف‌گیری"><ZentraIcon name="target" size={20} /></span>
              <span title="فوکوس طولانی"><ZentraIcon name="focus" size={20} /></span>
            </div>
            <small>نشان‌ها با تکمیل واقعی روزها باز می‌شوند.</small>
          </article>
          <article className="lh-card lh-badges">
            <span className="section-label">STREAK</span>
            <div className="lh-streak"><ZentraIcon name="streak" size={18} /> 12</div>
            <small>روز پیاپی — با یخ شکستن می‌توانی یک روز را نجات بدهی.</small>
          </article>
        </div>
      </section>

      <section className="lh-section" id="themes">
        <LandingHead kicker="THEMES" title="با حال امروزت هماهنگش کن"
          sub="از نیمه‌شب تا روشن و سرسبز — همان تم‌هایی که داخل برنامه انتخاب می‌کنی." />
        <div className="lh-themes">
          {themes.map((meta) => (
            <article key={meta.id} className="lh-theme-card">
              <span
                className="lh-theme-swatch"
                style={{
                  background: `linear-gradient(135deg, ${meta.swatch.bg} 0 46%, ${meta.swatch.surface} 47% 100%)`,
                  borderColor: meta.swatch.accent,
                  color: meta.swatch.ink,
                }}
              >
                <i style={{ background: meta.swatch.accent }} />
              </span>
              <b>{meta.label}</b>
              <small>{meta.kind === 'dark' ? 'تم تاریک' : 'تم روشن'}</small>
            </article>
          ))}
        </div>
      </section>

      <section className="lh-section">
        <LandingHead kicker="WHO IT'S FOR" title="برای چه روزهایی ساخته شده؟" />
        <div className="lh-pains">
          {audiences.map((item) => (
            <article key={item.title} className="lh-card">
              <b>{item.title}</b>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
        <div className="lh-actions lh-actions--center">
          <button className="lh-cta" onClick={onEnter}>دفترم را بساز <ArrowLeft size={16} /></button>
        </div>
      </section>
    </>
  )
}
