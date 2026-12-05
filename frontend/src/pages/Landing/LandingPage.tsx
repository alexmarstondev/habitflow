import { useLayoutEffect, useRef } from 'react'
import {
  Apple, ArrowLeft, CalendarCheck, Download, Flame, ListChecks, Play, Radio,
  Repeat, Timer, TrendingUp, Trophy,
} from 'lucide-react'
import { BrandMark } from '../../components/Brand'
import './LandingPage.css'

/** Every CTA on the public page funnels into the existing sign-in flow. */
const enterApp = () => { window.location.hash = 'login' }
/** Published Windows builds live on GitHub Releases. */
const DOWNLOAD_URL = 'https://github.com/arshamsarlak-web/habitflow/releases'

const TOOLS = [
  { icon: Repeat, title: 'عادت‌ها', body: 'استریک، یادآور و ریتم روزانه با آیکون و رنگ دلخواه خودت.' },
  { icon: ListChecks, title: 'چک‌لیست', body: 'کارهای امروز در یک فهرست کوتاه؛ تیک بزن و برو سراغ بعدی.' },
  { icon: Timer, title: 'تمرکز', body: 'تایمر پومودورو با گزارش دقیقه‌ها و اتصال به عادت‌ها.' },
  { icon: Apple, title: 'تغذیه', body: 'وعده‌ها، درشت‌مغذی‌ها و کالری روزانه بدون محاسبهٔ دستی.' },
  { icon: CalendarCheck, title: 'برنامه‌ریز', body: 'روز و هفته‌ات را خودت بچین؛ کارهای انجام‌نشده به فردا می‌روند.' },
  { icon: TrendingUp, title: 'گزارش‌ها', body: 'روند هفتگی، تحلیل و مقایسه با هفتهٔ قبل از دادهٔ خودت.' },
]

const STEPS = [
  { n: '۱', title: 'وارد شو', body: 'با تلگرام، ایمیل یا مستقیم به‌عنوان مهمان؛ بدون فرم طولانی.' },
  { n: '۲', title: 'امروزت را بچین', body: 'عادت‌هایت را انتخاب کن، کارهای مهم را مشخص کن و تمرکزت را شروع کن.' },
  { n: '۳', title: 'رشدت را ببین', body: 'هر روز یک اسلاید از پیشرفتت؛ استریک، دقیقه‌های تمرکز و هفته‌ای که پشت سر گذاشتی.' },
]

const FAQ = [
  { q: 'داده‌های من کجا ذخیره می‌شوند؟', a: 'روی دستگاه خودت. زنترا حساب آنلاین اجباری ندارد و دادهٔ عادت‌ها، تمرکز و تغذیه در فضای کاربری برنامه روی همان رایانه می‌ماند.' },
  { q: 'آیا برای استفاده به اینترنت نیاز دارم؟', a: 'هستهٔ برنامه برای کار روزمرهٔ تو ساخته شده است؛ ورود با تلگرام یا گوگل و چند قابلیت به اینترنت نیاز دارند.' },
  { q: 'زنترا رایگان است؟', a: 'نسخهٔ آلفا برای همه رایگان است. در آینده ممکن است قابلیت‌های آنلاین بیشتری اضافه شوند، اما ابزارهای روزمره‌ات پشت پرداخت پنهان نمی‌شوند.' },
  { q: 'چرا رابط فارسی و راست‌چین است؟', a: 'زنترا برای فارسی‌زبان‌ها ساخته شده؛ چیدمان، اعداد و متن‌ها از اول راست‌چین طراحی شده‌اند، نه ترجمه‌شده.' },
  { q: 'چطور مشکل یا پیشنهاد بفرستم؟', a: 'از بخش بازخورد درون برنامه یا صفحهٔ انتشار در گیت‌هاب. برای آلفا، هر گزارش کوچکی کمک می‌کند.' },
]

export default function LandingPage() {
  const pageRef = useRef<HTMLDivElement>(null)

  // Sections rise once when they first scroll into view. Sections already on
  // screen at mount are marked first so nothing flashes hidden, and the whole
  // thing is skipped under reduced motion (the CSS keeps the final state).
  useLayoutEffect(() => {
    const root = pageRef.current
    if (!root) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.classList.add('is-ready')
      return
    }
    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('in-view')
        seen.unobserve(entry.target)
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 })
    for (const section of root.querySelectorAll('.lh-section, .lh-download')) {
      if (section.getBoundingClientRect().top < window.innerHeight) {
        section.classList.add('in-view')
      } else {
        seen.observe(section)
      }
    }
    root.classList.add('is-ready')
    return () => seen.disconnect()
  }, [])

  return (
    <div className="lh-page" dir="rtl" ref={pageRef}>
      <header className="lh-nav">
        <a className="lh-brand" href="/" aria-label="زنترا ZENTRA">
          <BrandMark size={30} />
          <span>ZENTRA</span>
        </a>
        <nav className="lh-links" aria-label="بخش‌های صفحه">
          <a href="#tools">امکانات</a>
          <a href="#how">چطور کار می‌کند</a>
          <a href="#faq">سؤال‌ها</a>
        </nav>
        <div className="lh-nav__actions">
          <button className="lh-cta lh-cta--ghost" onClick={enterApp}>ورود</button>
          <a className="lh-cta lh-cta--sm lh-cta--bright" href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
            <Download size={15} /> دانلود
          </a>
        </div>
      </header>

      <main>
        {/* ---- hero ---- */}
        <section className="lh-hero">
          <div className="lh-hero__copy">
            <span className="lh-kicker">PERSONAL OS · ساخته‌شده برای روزهای واقعی</span>
            <h1>
              <span className="lh-mask"><span>هر روزت را</span></span>
              <span className="lh-mask"><span>آگاهانه‌تر بساز.</span></span>
            </h1>
            <p className="lh-sub">
              عادت‌ها، تمرکز، تغذیه و رادیو در یک فضای کار شخصی. کارهای امروزت را
              انجام بده، ریتمت را نگه دار و ببین کجای مسیر ایستاده‌ای.
            </p>
            <div className="lh-actions">
              <a className="lh-cta lh-cta--lg" href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
                دانلود برای ویندوز <Download size={16} />
              </a>
              <button className="lh-cta lh-cta--ghost lh-cta--lg" onClick={enterApp}>
                وارد شو <ArrowLeft size={16} />
              </button>
            </div>
            <p className="lh-meta">ویندوز ۱۰ و ۱۱ · نسخهٔ آلفا · رایگان</p>
          </div>

          {/* Decorative product preview: real markup, static values. */}
          <div className="lh-hero__visual" aria-hidden="true">
            <div className="lh-app">
              <aside className="lh-app__rail">
                <span className="lh-app__logo"><BrandMark size={20} /></span>
                <span className="lh-app__pill is-active"><Repeat size={16} /></span>
                <span className="lh-app__pill"><Timer size={16} /></span>
                <span className="lh-app__pill"><Apple size={16} /></span>
                <span className="lh-app__pill"><Radio size={16} /></span>
                <span className="lh-app__pill"><Trophy size={16} /></span>
              </aside>
              <div className="lh-app__main">
                <header className="lh-app__head">
                  <div><b>سلام، آرشام</b><small>شنبه ۱۴ آذر · خانه</small></div>
                  <span className="lh-chip is-streak"><Flame size={13} /> ۱۲ روز استمرار</span>
                </header>
                <div className="lh-app__grid">
                  <article className="lh-app__card lh-app__today">
                    <div className="lh-ring">
                      <svg viewBox="0 0 84 84">
                        <circle cx="42" cy="42" r="35" className="lh-ring__bg" />
                        <circle cx="42" cy="42" r="35" className="lh-ring__fg" strokeDasharray="219.9" strokeDashoffset="70" />
                      </svg>
                      <div className="lh-ring__pct"><b>۶۸٪</b><small>امروز</small></div>
                    </div>
                    <ul className="lh-app__list">
                      <li className="done"><i>✓</i> آب کافی</li>
                      <li className="done"><i>✓</i> پیاده‌روی صبح</li>
                      <li><i></i> مطالعهٔ ۲۰ صفحه</li>
                      <li><i></i> برنامهٔ فردا</li>
                    </ul>
                  </article>
                  <article className="lh-app__card lh-app__focus">
                    <small><Timer size={13} /> جلسهٔ سوم تمرکز</small>
                    <b>۲۵:۰۰</b>
                    <span className="lh-app__play"><Play size={14} /></span>
                  </article>
                  <article className="lh-app__card lh-app__week">
                    <small>این هفته</small>
                    <div className="lh-bars">
                      {[34, 58, 40, 72, 64, 86, 56].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
                    </div>
                  </article>
                  <article className="lh-app__card lh-app__radio">
                    <span className="lh-app__cover"><Radio size={16} /></span>
                    <div><b>رادیو زنترا</b><small>Liquid Mind · بی‌کلام</small></div>
                    <span className="lh-wave">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ height: `${25 + ((i * 37) % 60)}%` }} />)}</span>
                    <span className="lh-app__play is-small"><Play size={12} /></span>
                  </article>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---- tools ---- */}
        <section className="lh-section" id="tools">
          <div className="lh-head">
            <span className="lh-kicker">EVERYDAY TOOLS</span>
            <h2>یک اپ، همهٔ روزت.</h2>
            <p>هر بخش واقعی است؛ همان چیزی که بعد از ورود می‌بینی، همین‌جاست.</p>
          </div>
          <div className="lh-grid-3">
            {TOOLS.map(({ icon: Icon, title, body }) => (
              <article key={title} className="lh-card">
                <span className="lh-card__icon"><Icon size={18} /></span>
                <b>{title}</b>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* ---- how ---- */}
        <section className="lh-section" id="how">
          <div className="lh-head">
            <span className="lh-kicker">HOW IT WORKS</span>
            <h2>سه قدم، هر روز.</h2>
          </div>
          <ol className="lh-steps">
            {STEPS.map((step) => (
              <li key={step.n} className="lh-card lh-step">
                <span className="lh-step__n">{step.n}</span>
                <b>{step.title}</b>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ---- alpha announcement ---- */}
        <section className="lh-download">
          <div className="lh-download__inner">
            <span className="lh-kicker">ALPHA</span>
            <h2>نسخهٔ آلفا آمادهٔ امتحان است.</h2>
            <p>اولین نسخهٔ ویندوز منتشر شده؛ چیزی اگر لنگ زد، بگو تا درستش کنیم.</p>
            <div className="lh-actions lh-actions--center">
              <a className="lh-cta lh-cta--lg" href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
                دانلود برای ویندوز <Download size={16} />
              </a>
              <button className="lh-cta lh-cta--ghost lh-cta--lg" onClick={enterApp}>امتحان در مرورگر</button>
            </div>
          </div>
        </section>

        {/* ---- faq ---- */}
        <section className="lh-section" id="faq">
          <div className="lh-head">
            <span className="lh-kicker">FAQ</span>
            <h2>سؤال‌های پرتکرار.</h2>
          </div>
          <div className="lh-faq">
            {FAQ.map((item) => (
              <details key={item.q} className="lh-faq__item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="lh-foot">
        <div className="lh-foot__brand"><BrandMark size={26} /><b>ZENTRA</b></div>
        <nav className="lh-foot__links" aria-label="پیوندهای پاورقی">
          <a href="#tools">امکانات</a>
          <a href="#faq">سؤال‌ها</a>
          <a href={DOWNLOAD_URL} target="_blank" rel="noreferrer">انتشارها</a>
        </nav>
        <small>© ۱۴۰۴ زنترا · دفتر روزانهٔ شخصی</small>
      </footer>
    </div>
  )
}
