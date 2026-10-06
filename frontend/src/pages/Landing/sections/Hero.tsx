import { ArrowLeft } from 'lucide-react'
import { ZentraIcon } from '../../../components/ui/ZentraIcon'

export function Hero({ onEnter }: { onEnter: () => void }) {
  return (
    <section className="lh-hero">
      <div className="lh-hero__copy">
        <span className="lh-kicker">PERSONAL OS — فارسی</span>
        <h1>
          <span className="lh-mask"><span>هر روزت را</span></span>
          <span className="lh-mask"><span>آگاهانه‌تر بساز.</span></span>
        </h1>
        <p className="lh-sub">
          عادت‌ها، تمرکز، تغذیه و پیشرفت — همه در یک فضای کار شخصی. کارهای امروز را
          انجام بده، ریتمت را حفظ کن و روندت را ببین.
        </p>
        <div className="lh-actions">
          <button className="lh-cta" onClick={onEnter}>شروع رایگان <ArrowLeft size={16} /></button>
          <button className="lh-cta lh-cta--ghost" onClick={onEnter}>وارد شو</button>
        </div>
        <ul className="lh-trust">
          <li>رابط کاملاً فارسی و راست‌چین</li>
          <li>موبایل، دسکتاپ و تلگرام</li>
          <li>بدون شلوغ‌کاری — فقط دادهٔ خودت</li>
        </ul>
      </div>

      {/* Decorative product preview: real markup, static values. */}
      <div className="lh-hero__visual" aria-hidden="true">
        <div className="lh-mock">
          <div className="lh-mock__head">
            <div><b>صبح بخیر</b><small>امروز · روز چهاردهم</small></div>
            <span className="lh-chip is-streak"><ZentraIcon name="streak" size={13} /> ۱۲ روز استمرار</span>
          </div>
          <div className="lh-mock__hero">
            <div className="lh-ring">
              <svg viewBox="0 0 80 80">
                <circle cx="40" cy="40" r="34" className="lh-ring__bg" />
                <circle cx="40" cy="40" r="34" className="lh-ring__fg" strokeDasharray="213.6" strokeDashoffset="64" />
              </svg>
              <div className="lh-ring__pct"><b>۷۰٪</b><small>امروز</small></div>
            </div>
            <ul className="lh-mock__items">
              <li className="done"><i>✓</i> آب کافی</li>
              <li className="done"><i>✓</i> پیاده‌روی</li>
              <li><i></i> مطالعهٔ ۲۰ صفحه</li>
              <li><i></i> برنامهٔ فردا</li>
            </ul>
          </div>
          <div className="lh-mock__foot">
            <svg viewBox="0 0 200 54" preserveAspectRatio="none" className="lh-spark">
              <polyline points="0,44 28,40 56,42 84,30 112,34 140,18 168,22 196,8" />
            </svg>
            <small>روند هفتگی استمرار</small>
          </div>
        </div>
      </div>
    </section>
  )
}
