import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, Check, ChevronLeft, Download, HardDrive, Info, Languages, Layers,
  LayoutDashboard, ListChecks, Minus, Monitor, Palette, Radio, Repeat, ShieldCheck,
  Sparkles, Timer, TrendingUp,
} from 'lucide-react'
import { SiteFoot, SiteNav, SiteNavLink } from './SiteChrome'
import { enterApp, DOWNLOAD_URL, INSTALLER_VERSION, type SiteLink } from './siteData'
import { BrandMark } from '../../components/Brand'
import { toFaDigits } from '../../lib/format'
import { THEMES } from '../../lib/theme'
import './LandingPage.css'

/**
 * The public homepage. A product page, in order: value + download in the
 * first screen, real screenshots of the current build, what is inside, how a
 * day works, why it is worth using, the alpha announcement, FAQ, footer.
 *
 * Honesty rules for every claim on this page: nothing that the shipped build
 * does not do, no invented numbers or reviews, and screenshots are captures of
 * the real app (`public/images/zentra/screens`), never a drawn mockup.
 */

const HOME_LINKS: SiteLink[] = [
  { href: '#screens', label: 'نماها' },
  { href: '#features', label: 'امکانات' },
  { href: '#how', label: 'چطور کار می‌کند' },
  { href: '#faq', label: 'سؤال‌ها' },
  { href: '/about', label: 'درباره' },
]

type Shot = { id: string; title: string; src: string; alt: string; caption: string }

/** Real captures of the current build, taken at 1440x900 on the desktop app. */
const SHOTS: Shot[] = [
  {
    id: 'home',
    title: 'خانه',
    src: '/images/zentra/screens/home.webp',
    alt: 'صفحهٔ خانهٔ زنترا با ماموریت امروز، حلقهٔ پیشرفت، عادت‌ها و نوار پخش رادیو',
    caption: 'ماموریت امروز، درصد پیشرفت، عادت‌ها و نوار پخش رادیو در یک نگاه.',
  },
  {
    id: 'focus',
    title: 'تمرکز',
    src: '/images/zentra/screens/focus.webp',
    alt: 'صفحهٔ تمرکز زنترا با تایمر ۲۵ دقیقه، هدف جلسه و استودیوی صدای محیطی',
    caption: 'تایمر پومودورو با هدف جلسه، صحنهٔ آرام و استودیوی صدای محیطی.',
  },
  {
    id: 'habits',
    title: 'عادت‌ها',
    src: '/images/zentra/screens/habits.webp',
    alt: 'صفحهٔ عادت‌های زنترا با کارت‌های عادت، استریک و نقشهٔ حرارتی',
    caption: 'عادت‌های روزانه و هفتگی، استریک هر عادت و نقشهٔ حرارتی روزها.',
  },
  {
    id: 'progress',
    title: 'پیشرفت',
    src: '/images/zentra/screens/progress.webp',
    alt: 'صفحهٔ پیشرفت زنترا با کارت‌های آماری و نمودار روند',
    caption: 'روند هفته، امتیاز رشد، سطح و تحلیل داده‌های واقعی خودت.',
  },
  {
    id: 'appearance',
    title: 'ظاهر و تم‌ها',
    src: '/images/zentra/screens/appearance.webp',
    alt: 'صفحهٔ ظاهر زنترا با گالری تم‌ها و پیش‌نمایش آن‌ها',
    caption: 'چند تم با رنگ، تایپوگرافی و فضای خودشان؛ پیش‌نمایش قبل از اعمال.',
  },
]

const BENTO = [
  {
    key: 'day', icon: LayoutDashboard, size: 'wide', lead: true,
    title: 'روزت در یک نگاه',
    body: 'ماموریت امروز، درصد پیشرفت، کارهای باز و نوار پخش رادیو — همه در یک صفحهٔ آرام. با یک نگاه می‌فهمی امروز کجای روزت ایستاده‌ای.',
    tags: ['ماموریت امروز', 'استریک', 'تقویم سالانه'],
  },
  {
    key: 'focus', icon: Timer, size: 'half',
    title: 'تمرکز عمیق',
    body: 'تایمر ۲۵، ۵۰ یا ۹۰ دقیقه‌ای با هدف جلسه، صحنهٔ پس‌زمینه و گزارش دقیقه‌ها؛ تمرکزت را با یک دکمه شروع کن.',
  },
  {
    key: 'habits', icon: Repeat, size: 'third',
    title: 'عادت‌ها و استریک',
    body: 'روزانه یا چند بار در هفته، با یادآور، آرشیو و نقشهٔ حرارتی هر عادت.',
  },
  {
    key: 'checklist', icon: ListChecks, size: 'third',
    title: 'چک‌لیست و برنامه',
    body: 'کارهای امروز با اولویت و دسته؛ بعد از ثبتِ روز، در آرشیو همان روز می‌ماند.',
  },
  {
    key: 'audio', icon: Radio, size: 'third',
    title: 'رادیو و صدای محیط',
    body: '۱۲ ایستگاه بی‌کلام و ۹ صدای محیطی که داخل خود برنامه پخش و با هم میکس می‌شوند.',
  },
  {
    key: 'progress', icon: TrendingUp, size: 'wide',
    title: 'پیشرفت واقعی',
    body: 'نمودار هفته، تحلیل ۳۰ روزه، تقویم فعالیت، سطح و XP — همه از داده‌ای که خودت ثبت کرده‌ای، نه از عددهای ساختگی.',
    tags: ['گزارش هفتگی', 'تحلیل ۳۰ روزه', 'سطح و XP'],
  },
  {
    key: 'themes', icon: Palette, size: 'half',
    title: `${toFaDigits(THEMES.length)} تم، دو زبان`,
    body: 'پوستهٔ دلخواهت را انتخاب کن. رابط فارسی و راست‌چین است و انگلیسی هم با یک سوییچ در دسترس.',
  },
] as const

const HOW = [
  {
    n: '۰۱', icon: Download, title: 'وارد شو',
    body: 'زنترا را برای ویندوز نصب کن، یا همین حالا در مرورگر بازش کن؛ با مهمان، ایمیل یا تلگرام.',
    detail: 'بدون فرم طولانی و بدون پیش‌نیاز.',
  },
  {
    n: '۰۲', icon: ListChecks, title: 'روزت را بچین',
    body: 'چند عادت و کار مهم را انتخاب کن، تایمر تمرکز را روشن کن و صدای محیط را بساز.',
    detail: 'عادت‌های روزانه و هفتگی، یادآور و چک‌لیست اولویت‌دار.',
  },
  {
    n: '۰۳', icon: TrendingUp, title: 'تیک بزن و رشدت را ببین',
    body: 'ماموریت امروز، استریک و گزارش هفته را نگاه کن و فردا را از همان‌جا ادامه بده.',
    detail: 'هر عدد از دادهٔ خودت می‌آید.',
  },
] as const

const WHY = [
  {
    icon: Layers, title: 'همه‌چیز در یک پنجره',
    body: 'لازم نیست بین پنج اپ جدا برای عادت، تایمر، فهرست کارها و موسیقی جابه‌جا شوی؛ روزت در یک فضای واحد جلو می‌رود.',
  },
  {
    icon: ShieldCheck, title: 'داده‌ها پیش خودت می‌مانند',
    body: 'هستهٔ برنامه روی همان رایانه کار می‌کند و بدون اینترنت هم راه می‌افتد؛ ورود با تلگرام یا گوگل و چند قابلیت آنلاین به شبکه نیاز دارند.',
  },
  {
    icon: Languages, title: 'فارسی، از اول',
    body: 'چیدمان راست‌چین و اعداد فارسی از ابتدا طراحی شده‌اند، نه اینکه بعداً ترجمه شده باشند؛ انگلیسی هم اگر بخواهی فقط یک سوییچ است.',
  },
  {
    icon: Sparkles, title: 'رایگان در آلفا',
    body: 'ابزارهای روزمره پشت پرداخت پنهان نیستند. نسخهٔ آلفا رایگان است و با گزارش‌های واقعی کاربران جلو می‌رود.',
  },
] as const

const ALPHA_IN = [
  'عادت‌ها، چک‌لیست، برنامهٔ روز و تقویم',
  'تایمر تمرکز و استودیوی صداهای محیطی',
  'گزارش‌ها، سطح، مدال‌ها و جدول امتیاز',
  'رادیوی داخلی، دوستان و تم‌های ظاهری',
]

const ALPHA_NOT_YET = [
  'کالری‌شمار و تغذیه هنوز در مرحلهٔ بتاست',
  'امضای دیجیتال ندارد؛ SmartScreen ممکن است هشدار دهد',
  'ممکن است بعضی بخش‌ها بین نسخه‌های آلفا تغییر کنند',
]

const FAQ = [
  {
    q: 'داده‌های من کجا ذخیره می‌شوند؟',
    a: 'روی همان رایانه‌ای که زنترا را اجرا می‌کنی. حساب آنلاین اجباری نیست و می‌توانی به‌عنوان مهمان شروع کنی؛ داده‌های عادت‌ها، تمرکز، چک‌لیست و تنظیمات در فضای کاربری برنامه می‌مانند.',
  },
  {
    q: 'آیا برای استفاده به اینترنت نیاز دارم؟',
    a: 'هستهٔ برنامه برای کار روزمره بدون اینترنت کار می‌کند. ورود با تلگرام یا گوگل، جدول امتیاز و بخش دوستان به شبکه نیاز دارند.',
  },
  {
    q: 'زنترا رایگان است؟',
    a: 'نسخهٔ آلفا برای همه رایگان است. در آینده ممکن است قابلیت‌های آنلاین بیشتری اضافه شود، اما ابزارهای روزمره پشت پرداخت پنهان نمی‌شوند.',
  },
  {
    q: 'کالری‌شمار چه وضعی دارد؟',
    a: 'کالری‌شمار و بخش تغذیه هنوز در نسخهٔ بتاست. در نسخهٔ فعلی فقط پیش‌نمایش خواندنی و کتابخانهٔ غذاها در دسترس است و ثبت وعده برای کاربران عادی فعال نیست.',
  },
  {
    q: 'ویندوز هنگام اجرا هشدار می‌دهد؛ طبیعی است؟',
    a: 'نسخهٔ فعلی با گواهی امضای دیجیتال منتشر نشده، بنابراین SmartScreen ممکن است هشدار بدهد. مقدار SHA-256 فایل نصبی در صفحهٔ انتشارها آمده است تا خودت فایل را بررسی کنی.',
  },
  {
    q: 'چطور باگ یا پیشنهاد بفرستم؟',
    a: 'از بخش بازخورد درون برنامه، صفحهٔ بازخورد همین سایت یا گیت‌هاب. برای آلفا هر گزارش کوچکی کمک می‌کند.',
  },
  {
    q: 'چرا رابط فارسی و راست‌چین است؟',
    a: 'زنترا از اول برای فارسی‌زبان‌ها ساخته شده؛ چیدمان، اعداد و متن‌ها راست‌چین طراحی شده‌اند، نه اینکه بعداً ترجمه شده باشند.',
  },
]

function ScreenWindow({ title, tag, src, alt, eager }: { title: string; tag: string; src: string; alt: string; eager?: boolean }) {
  return (
    <div className="lh-window">
      <div className="lh-window__bar" aria-hidden="true">
        <span className="lh-window__dots"><i /><i /><i /></span>
        <span className="lh-window__title"><BrandMark size={15} /><span>{title}</span></span>
        <span className="lh-window__tag">{tag}</span>
      </div>
      <img
        className="lh-window__shot"
        src={src}
        width={2000}
        height={1250}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        {...(eager ? { fetchPriority: 'high' as const } : {})}
      />
    </div>
  )
}

export default function LandingPage() {
  const pageRef = useRef<HTMLDivElement>(null)
  const [activeShot, setActiveShot] = useState(SHOTS[0].id)
  const shot = useMemo(() => SHOTS.find((item) => item.id === activeShot) ?? SHOTS[0], [activeShot])

  // Sections rise once when they first scroll into view. Scoped to the
  // homepage (`.lh-home`) so inner pages that share `.lh-section` never hide.
  // The scroll/resize check backs up the observer so a fast flick or an
  // instant anchor jump can never leave a section stuck invisible.
  useLayoutEffect(() => {
    const root = pageRef.current
    if (!root) return
    root.classList.add('is-ready')
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const sections = Array.from(root.querySelectorAll<HTMLElement>('.lh-reveal'))
    const revealVisible = () => {
      for (const section of sections) {
        if (section.classList.contains('in-view')) continue
        if (section.getBoundingClientRect().top < window.innerHeight * 0.94) {
          section.classList.add('in-view')
        }
      }
    }
    revealVisible()
    const seen = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('in-view')
          seen?.unobserve(entry.target)
        }
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 })
      : null
    if (seen) {
      for (const section of sections) {
        if (!section.classList.contains('in-view')) seen.observe(section)
      }
    }
    let lastY = -1
    const onScroll = () => {
      // Only the window scroll matters here; six rect reads are cheap and the
      // synchronous pass keeps reveal working even where rAF is throttled.
      if (window.scrollY === lastY) return
      lastY = window.scrollY
      revealVisible()
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      seen?.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <div className="lh-page lh-home" dir="rtl" ref={pageRef}>
      <SiteNav links={HOME_LINKS} />

      <main className="lh-main">
        {/* ---- hero: value + download in the first screen ---- */}
        <section className="lh-hero" aria-labelledby="lh-hero-title">
          <div className="lh-hero__copy">
            <a className="lh-announce" href="#alpha">
              <span className="lh-announce__dot" aria-hidden="true" />
              <span>نسخهٔ آلفای عمومی برای ویندوز منتشر شد</span>
              <span className="lh-announce__ver" dir="ltr">{INSTALLER_VERSION}</span>
              <ChevronLeft size={14} aria-hidden="true" />
            </a>
            <h1 id="lh-hero-title">
              <span className="lh-hero__line">عادت بساز، تمرکز کن،</span>
              <span className="lh-hero__line lh-hero__line--grad">پیشرفتت را ببین.</span>
            </h1>
            <p className="lh-hero__sub">
              زنترا یک فضای کار شخصی برای روزهای توست: عادت‌ها، چک‌لیست، تایمر تمرکز،
              برنامهٔ هفته، گزارش‌ها و رادیوی بی‌کلام — همه در یک اپ فارسی و راست‌چین
              روی ویندوز. داده‌هایت همان‌جا روی رایانهٔ خودت می‌مانند.
            </p>
            <div className="lh-hero__actions">
              <a className="lh-cta lh-cta--xl" href={DOWNLOAD_URL}>
                <Download size={19} aria-hidden="true" />
                دانلود زنترا برای ویندوز
              </a>
              <button className="lh-cta lh-cta--ghost lh-cta--lg" type="button" onClick={enterApp}>
                امتحان در مرورگر <ArrowLeft size={16} aria-hidden="true" />
              </button>
            </div>
            <ul className="lh-hero__notes" aria-label="مشخصات نسخه">
              <li><Monitor size={15} aria-hidden="true" /> ویندوز ۱۰ و ۱۱ (۶۴ بیت)</li>
              <li><HardDrive size={15} aria-hidden="true" /> حدود ۱۳۰ مگابایت</li>
              <li><Check size={15} aria-hidden="true" /> رایگان در آلفا</li>
            </ul>
          </div>

          <div className="lh-hero__stage">
            <div className="lh-hero__glow" aria-hidden="true" />
            <ScreenWindow
              title="زنترا — خانه"
              tag="نسخهٔ ویندوز"
              src="/images/zentra/screens/home.webp"
              alt="صفحهٔ خانهٔ زنترا: ماموریت امروز، درصد پیشرفت، عادت‌ها و نوار پخش رادیوی مطالعه"
              eager
            />
            <span className="lh-hero__float lh-hero__float--a" aria-hidden="true">
              <Repeat size={15} /> استریک و ریتم هفتگی
            </span>
            <span className="lh-hero__float lh-hero__float--b" aria-hidden="true">
              <Palette size={15} /> {toFaDigits(THEMES.length)} تم آماده
            </span>
          </div>
        </section>

        {/* ---- real screenshots ---- */}
        <section className="lh-section lh-reveal" id="screens">
          <div className="lh-head lh-head--center">
            <span className="lh-kicker">INSIDE ZENTRA</span>
            <h2>همین حالا، همین شکلی است.</h2>
            <p>تصاویر واقعی از خود برنامه در نسخهٔ فعلی — بدون ماکاپ. با دکمه‌های زیر بین صفحه‌ها جابه‌جا شو.</p>
          </div>
          <div className="lh-showcase">
            <div className="lh-showcase__stage">
              <ScreenWindow
                key={shot.id}
                title={`زنترا — ${shot.title}`}
                tag="تصویر واقعی"
                src={shot.src}
                alt={shot.alt}
              />
              <p className="lh-showcase__caption" aria-live="polite">
                <b>{shot.title}</b>
                <span>{shot.caption}</span>
              </p>
            </div>
            <div className="lh-thumbs" role="group" aria-label="انتخاب نمای برنامه">
              {SHOTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`lh-thumb${item.id === activeShot ? ' is-active' : ''}`}
                  aria-pressed={item.id === activeShot}
                  onClick={() => setActiveShot(item.id)}
                >
                  <img src={item.src} alt="" width={2000} height={1250} loading="lazy" decoding="async" />
                  <span>{item.title}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ---- feature overview: bento ---- */}
        <section className="lh-section lh-reveal" id="features">
          <div className="lh-head">
            <span className="lh-kicker">EVERYDAY TOOLKIT</span>
            <h2>یک اپ، همهٔ روزت.</h2>
            <p>از تیک اول صبح تا جمع‌بندی شب؛ هر بخش برای کار واقعی ساخته شده، نه برای پر کردن فهرست امکانات.</p>
          </div>
          <div className="lh-bento">
            {BENTO.map(({ key, icon: Icon, size, title, body, ...rest }) => (
              <article key={key} className={`lh-bento__item lh-bento__item--${size}${'lead' in rest && rest.lead ? ' is-lead' : ''}`}>
                <span className="lh-bento__icon"><Icon size={20} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{body}</p>
                {'tags' in rest && rest.tags && (
                  <ul className="lh-bento__tags">
                    {rest.tags.map((tag) => <li key={tag}>{tag}</li>)}
                  </ul>
                )}
                {key === 'themes' && (
                  <span className="lh-bento__swatches" aria-hidden="true">
                    {THEMES.map((theme) => (
                      <i
                        key={theme.id}
                        style={{ background: theme.swatch.bg, boxShadow: `inset 0 0 0 3px ${theme.swatch.accent}` }}
                      />
                    ))}
                  </span>
                )}
              </article>
            ))}
          </div>
          <p className="lh-bento__note">
            <Info size={15} aria-hidden="true" />
            کالری‌شمار و تغذیه هنوز در بتاست؛ در نسخهٔ فعلی فقط پیش‌نمایش خواندنی آن در دسترس است.
          </p>
        </section>

        {/* ---- how it works ---- */}
        <section className="lh-section lh-reveal" id="how">
          <div className="lh-head lh-head--center">
            <span className="lh-kicker">HOW IT WORKS</span>
            <h2>سه قدم، هر روز.</h2>
            <p>زنترا قرار نیست زندگی‌ات را پیچیده‌تر کند؛ فقط کاری می‌کند که هر روز بدانی کجا ایستاده‌ای.</p>
          </div>
          <ol className="lh-how">
            {HOW.map(({ n, icon: Icon, title, body, detail }) => (
              <li key={n} className="lh-how__step">
                <div className="lh-how__top">
                  <span className="lh-how__n" aria-hidden="true">{n}</span>
                  <span className="lh-how__icon"><Icon size={19} aria-hidden="true" /></span>
                </div>
                <h3>{title}</h3>
                <p>{body}</p>
                <span className="lh-how__detail">{detail}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* ---- why Zentra is useful ---- */}
        <section className="lh-section lh-reveal" id="why">
          <div className="lh-why">
            <div className="lh-why__lead">
              <span className="lh-kicker">WHY ZENTRA</span>
              <h2>چرا زنترا؟</h2>
              <p>
                چون ابزار روزانه باید ساده باشد، فارسی باشد و داده‌هایت را پیش خودت نگه دارد.
                این چهار چیز، تفاوت اصلی است.
              </p>
              <SiteNavLink href="/about" label="دربارهٔ زنترا" className="lh-textlink" />
            </div>
            <ul className="lh-why__list">
              {WHY.map(({ icon: Icon, title, body }, index) => (
                <li key={title} className="lh-why__item">
                  <span className="lh-why__n" aria-hidden="true">{toFaDigits(String(index + 1).padStart(2, '0'))}</span>
                  <span className="lh-why__icon"><Icon size={19} aria-hidden="true" /></span>
                  <div>
                    <h3>{title}</h3>
                    <p>{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---- alpha announcement ---- */}
        <section className="lh-section lh-reveal" id="alpha">
          <div className="lh-alpha">
            <div className="lh-alpha__copy">
              <span className="lh-alpha__kicker">
                <span className="lh-announce__dot" aria-hidden="true" /> ALPHA RELEASE
                <b dir="ltr">{INSTALLER_VERSION}</b>
              </span>
              <h2>آلفای عمومی، آمادهٔ امتحان است.</h2>
              <p>
                نسخهٔ ویندوز زنترا همین حالا قابل دانلود است: نصب سریع، بدون پایتون یا نود؛
                هستهٔ برنامه بعد از نصب بدون اینترنت هم کار می‌کند. اگر باگی دیدی یا چیزی کم بود، بگو
                تا برای نسخهٔ بعدی درستش کنیم.
              </p>
              <div className="lh-actions">
                <a className="lh-cta lh-cta--lg" href={DOWNLOAD_URL}>
                  دانلود برای ویندوز <Download size={17} aria-hidden="true" />
                </a>
                <SiteNavLink href="/download" label="جزئیات دانلود" className="lh-cta lh-cta--ghost lh-cta--lg" />
                <button className="lh-cta lh-cta--ghost lh-cta--lg" type="button" onClick={enterApp}>
                  امتحان در مرورگر
                </button>
              </div>
              <p className="lh-alpha__meta">
                ویندوز ۱۰ و ۱۱ · ۶۴ بیت · حدود ۱۳۰ مگابایت · بدون امضای دیجیتال
              </p>
            </div>
            <div className="lh-alpha__lists">
              <div className="lh-alpha__list">
                <b><Check size={15} aria-hidden="true" /> در این نسخه هست</b>
                <ul>
                  {ALPHA_IN.map((item) => (
                    <li key={item}><Check size={14} aria-hidden="true" /><span>{item}</span></li>
                  ))}
                </ul>
              </div>
              <div className="lh-alpha__list lh-alpha__list--soft">
                <b><Minus size={15} aria-hidden="true" /> هنوز کامل نیست</b>
                <ul>
                  {ALPHA_NOT_YET.map((item) => (
                    <li key={item}><Minus size={14} aria-hidden="true" /><span>{item}</span></li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ---- FAQ ---- */}
        <section className="lh-section lh-reveal" id="faq">
          <div className="lh-faq-wrap">
            <div className="lh-faq__lead">
              <span className="lh-kicker">FAQ</span>
              <h2>سؤال‌های پرتکرار.</h2>
              <p>اگر جوابت اینجا نبود، از صفحهٔ بازخورد بپرس؛ برای آلفا هر گزارش کوچکی کمک می‌کند.</p>
              <SiteNavLink href="/feedback" label="ارسال بازخورد" className="lh-textlink" />
            </div>
            <div className="lh-faq">
              {FAQ.map((item) => (
                <details key={item.q} className="lh-faq__item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFoot />
    </div>
  )
}
