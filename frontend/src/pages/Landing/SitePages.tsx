import { useState, type ReactNode } from 'react'
import {
  ArrowLeft, CalendarClock, Download, Gift, Medal, Palette, Radio,
  Save, ShieldQuestion, Trophy, Users, WifiOff,
} from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { TextArea } from '../../components/ui/Input'
import { SiteFoot, SiteNav } from './SiteChrome'
import {
  enterApp, siteNavigate, DOWNLOAD_URL, RELEASES_URL, INSTALLER_VERSION,
  ISSUES_URL, REPO_URL, FOOT_LINKS, TOOLS, type SiteLink,
} from './siteData'
import type { View } from '../../lib/nav'
import { toFaDigits } from '../../lib/format'
import { THEMES } from '../../lib/theme'
import './LandingPage.css'
import './SitePages.css'

/**
 * The public site's inner pages — Features / Download / About / Feedback.
 * They reuse the landing's atoms (nav, footer, cards, steps, download band) so
 * the whole site is one design system; only `.lh-pagehead` and the few
 * page-specific blocks are new.
 *
 * Every claim here describes something the current build actually does. No
 * roadmap items dressed up as features, no invented numbers.
 */

/** Top-nav links (the footer carries the full set plus releases). */
const PAGE_LINKS: SiteLink[] = FOOT_LINKS.filter((link) => link.href !== '/download')

/** The installer's own version — one source of truth in siteData. */
const VERSION = INSTALLER_VERSION

function PageShell({ links, children }: { links?: SiteLink[]; children: ReactNode }) {
  return (
    <div className="lh-page" dir="rtl">
      <SiteNav links={links ?? PAGE_LINKS} />
      <main>{children}</main>
      <SiteFoot />
    </div>
  )
}

function PageHead({ kicker, title, sub }: { kicker: string; title: string; sub: string }) {
  return (
    <section className="lh-pagehead">
      <span className="lh-kicker">{kicker}</span>
      <h1>{title}</h1>
      <p>{sub}</p>
    </section>
  )
}

/* -------------------------------------------------------------------------
   Features — the real inventory of the current build.
   ------------------------------------------------------------------------- */

const EXTRA = [
  { icon: Trophy, title: 'رقابت و افتخار', body: 'چالش‌ها، مدال‌ها و دستاوردها؛ همه بر اساس آمار واقعی خودت.' },
  { icon: Medal, title: 'جدول امتیاز', body: 'مقایسهٔ هفتگی با دیگران، از روی همان امتیازهایی که در برنامه ثبت کرده‌ای.' },
  { icon: Users, title: 'گروه‌ها', body: 'با دوانت گروه بساز و پیشرفت گروهی را دنبال کن.' },
  { icon: Radio, title: 'رادیو', body: 'پخش‌کنندهٔ موسیقی بی‌کلام برای تمرکز، با کنترل پخش از هر صفحه.' },
  { icon: Palette, title: 'پوسته‌ها', body: `${toFaDigits(THEMES.length)} تم برای روز و شب؛ هر کدام با رنگ و فضای خودش.` },
  { icon: Save, title: 'پشتیبان‌گیری', body: 'ذخیرهٔ خودکار داده‌ها و نسخهٔ پشتیبان روی همان رایانه؛ بدون ابر.' },
]

function FeaturesPage() {
  return (
    <PageShell>
      <PageHead
        kicker="FEATURES"
        title="هر چه لازم داری، همین‌جاست."
        sub="فهرست وعده‌ها نیست؛ هر کدام از این‌ها همین حالا در نسخهٔ فعلی کار می‌کند."
      />

      <section className="lh-section" id="everyday">
        <div className="lh-head">
          <span className="lh-kicker">EVERYDAY</span>
          <h2>روزمره، ساده و سریع.</h2>
        </div>
        <div className="lh-grid-3">
          {TOOLS.map(({ icon: Icon, title, body }) => (
            <article key={title} className="lh-card">
              <span className="lh-card__head">
                <span className="lh-card__icon"><Icon size={18} /></span>
                <b>{title}</b>
              </span>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lh-section" id="more">
        <div className="lh-head">
          <span className="lh-kicker">AND MORE</span>
          <h2>آن‌طرفِ عادت‌ها.</h2>
        </div>
        <div className="lh-grid-3">
          {EXTRA.map(({ icon: Icon, title, body }) => (
            <article key={title} className="lh-card">
              <span className="lh-card__icon"><Icon size={18} /></span>
              <b>{title}</b>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <DownloadBand />
    </PageShell>
  )
}

/* -------------------------------------------------------------------------
   Download — one honest install path, SmartScreen included.
   ------------------------------------------------------------------------- */

const SPECS = [
  { title: 'نسخه', value: VERSION },
  { title: 'سیستم‌عامل', value: 'ویندوز ۱۰ و ۱۱ · ۶۴ بیت' },
  { title: 'حجم نصب', value: 'حدود ۱۳۰ مگابایت' },
  { title: 'پیش‌نیاز', value: 'بدون پایتون، نود یا دیتابیس' },
]

const STEPS = [
  { n: '۱', title: 'دانلود', body: 'روی دکمهٔ دانلود بزن؛ فایل Setup بلافاصله شروع می‌شود.' },
  { n: '۲', title: 'اجرا', body: 'فایل را اجرا کن؛ اگر SmartScreen باز شد، «اطلاعات بیشتر» و سپس «اجازه اجرا» را بزن.' },
  { n: '۳', title: 'شروع', body: 'مهمان وارد شو یا حساب بساز؛ اولین عادتت را همان یک دقیقهٔ اول ثبت کن.' },
]

function DownloadPage() {
  return (
    <PageShell>
      <PageHead
        kicker="DOWNLOAD"
        title="دانلود زنترا برای ویندوز."
        sub="نصب سریع، بدون پیش‌نیاز؛ بعد از نصب، هستهٔ برنامه بدون اینترنت هم کار می‌کند."
      />

      <section className="lh-section">
        <div className="lh-grid-3 lh-spec">
          {SPECS.map((spec) => (
            <article key={spec.title} className="lh-card">
              <span className="lh-kicker">{spec.title}</span>
              <b>{spec.value}</b>
            </article>
          ))}
        </div>
        <div className="lh-actions lh-actions--center">
          {/* Direct asset URL, same-tab: the CDN answers with an attachment,
              so the download starts without navigating away. */}
          <a className="lh-cta lh-cta--lg" href={DOWNLOAD_URL}>
            دانلود نسخهٔ آلفا <Download size={16} />
          </a>
          <button className="lh-cta lh-cta--ghost lh-cta--lg" onClick={enterApp}>امتحان در مرورگر</button>
        </div>
      </section>

      <section className="lh-section" id="steps">
        <div className="lh-head">
          <span className="lh-kicker">INSTALL</span>
          <h2>سه قدم تا اجرا.</h2>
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
        <aside className="lh-note">
          <b>هشدار SmartScreen</b>
          <p>
            این نسخه با گواهی امضای دیجیتال منتشر نشده، بنابراین ویندوز هنگام اولین اجرا ممکن است
            هشدار نشان دهد. مقدار SHA-256 فایل Setup در صفحهٔ همان انتشار نوشته می‌شود تا بتوانی
            فایل دانلودشده را خودت تأیید کنی.
          </p>
        </aside>
        <aside className="lh-note">
          <b>بدون اینترنت</b>
          <p>
            بعد از نصب، برای کار روزمره به اینترنت نیاز نداری؛ داده‌ها روی همان رایانه ذخیره می‌شوند.
            فقط ورود با تلگرام و چند قابلیت آنلاین به شبکه نیاز دارند.
          </p>
        </aside>
      </section>
    </PageShell>
  )
}

/* -------------------------------------------------------------------------
   About — what this is, what it promises, what "alpha" means.
   ------------------------------------------------------------------------- */

const PRINCIPLES = [
  { icon: WifiOff, title: 'آفلاین اول', body: 'هستهٔ برنامه بدون اینترنت کار می‌کند؛ فقط ورود و چند قابلیت آنلاین به شبکه نیاز دارند.' },
  { icon: CalendarClock, title: 'فارسی از اول', body: 'راست‌چینی، اعداد فارسی و متن‌هایی که از اول فارسی نوشته شده‌اند، نه ترجمهٔ یک رابط انگلیسی.' },
  { icon: ShieldQuestion, title: 'دادهٔ واقعی', body: 'هر عدد از دادهٔ خودت می‌آید؛ خبری از آمار ساختگی، نقل‌قول اختراعی یا توصیهٔ الکی نیست.' },
  { icon: Gift, title: 'رایگان در آلفا', body: 'نسخهٔ آلفا برای همه رایگان است؛ ابزارهای روزمره‌ات پشت پرداخت پنهان نمی‌شوند.' },
]

function AboutPage() {
  return (
    <PageShell>
      <PageHead
        kicker="ABOUT"
        title="دفتر روزانه‌ای که با تو روراست است."
        sub="زنترا یک فضای کار شخصی است برای عادت‌ها، تمرکز، تغذیه و روزهایی که می‌خواهی بدانی کجای مسیر ایستاده‌ای."
      />

      <section className="lh-section">
        <div className="lh-prose">
          <p>
            زنترا برای فارسی‌زبان‌ها ساخته شده است: چیدمان راست‌چین، اعداد و متن‌های فارسی و
            رابطی که از اول به این زبان فکر کرده، نه اینکه بعداً ترجمه شده باشد.
          </p>
          <p>
            نسخهٔ دسکتاپ خودش رایانهٔ توست: داده‌ها محلی می‌مانند، پشتیبان‌گیری خودکار انجام می‌شود
            و برای شروع اجباری به ساخت حساب نیست — می‌توانی مهمان وارد شوی و بعداً تصمیم بگیری.
          </p>
        </div>
        <div className="lh-grid-3">
          {PRINCIPLES.map(({ icon: Icon, title, body }) => (
            <article key={title} className="lh-card">
              <span className="lh-card__icon"><Icon size={18} /></span>
              <b>{title}</b>
              <p>{body}</p>
            </article>
          ))}
        </div>
        <aside className="lh-note">
          <b>آلفا یعنی چه؟</b>
          <p>
            نسخهٔ فعلی ممکن است باگ داشته باشد، هنوز با امضای دیجیتال منتشر نشده و ممکن است
            بدون اطلاع قبلی تغییر کند. هر گزارشی — حتی کوچک — کمک می‌کند.
          </p>
        </aside>
        <div className="lh-actions lh-actions--center">
          <a className="lh-cta" href="/feedback" onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            siteNavigate('/feedback')
          }}>بازخورد بده <ArrowLeft size={16} /></a>
          <a className="lh-cta lh-cta--ghost" href={REPO_URL} target="_blank" rel="noreferrer">
            صفحهٔ پروژه در گیت‌هاب
          </a>
        </div>
      </section>
    </PageShell>
  )
}

/* -------------------------------------------------------------------------
   Feedback — real channels plus a pre-filled GitHub issue. Nothing is sent
   without the visitor opening and submitting it themselves.
   ------------------------------------------------------------------------- */

const KINDS = [
  { value: 'bug', label: 'باگ' },
  { value: 'idea', label: 'پیشنهاد' },
  { value: 'question', label: 'سؤال' },
]

const CHANNELS = [
  { icon: ShieldQuestion, title: 'از داخل برنامه', body: 'درون زنترا دکمهٔ «گزارش» هست؛ گزارشت مستقیم به مدیران می‌رسد و از همان‌جا پیگیری می‌شود.' },
  { icon: Trophy, title: 'در گیت‌هاب', body: 'برای ثبت issue باید وارد حساب گیت‌هاب باشی؛ اگر دسترسی داری، اول نگاهی به گزارش‌های باز بینداز.', href: ISSUES_URL },
  { icon: CalendarClock, title: 'تغییرات هر نسخه', body: 'در صفحهٔ انتشارها ببین در هر نسخه چه چیزی اضافه یا درست شده.', href: RELEASES_URL },
]

function FeedbackPage() {
  const [kind, setKind] = useState('bug')
  const [text, setText] = useState('')
  const canSubmit = text.trim().length > 0

  function openIssue() {
    if (!canSubmit) return
    const title = `[${KINDS.find((item) => item.value === kind)?.label ?? 'گزارش'}] گزارش از صفحهٔ بازخورد`
    const body = `${text.trim()}\n\n---\n*از صفحهٔ بازخورد وب‌سایت زنترا ارسال شد.*`
    window.open(`${ISSUES_URL}/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <PageShell>
      <PageHead
        kicker="FEEDBACK"
        title="چیزی دیدی؟ بگو."
        sub="نسخهٔ آلفا با گزارش‌های واقعی جلو می‌رود — باگ، پیشنهاد یا حتی یک سؤال ساده."
      />

      <section className="lh-section">
        <div className="lh-grid-3">
          {CHANNELS.map(({ icon: Icon, title, body, href }) => (
            <article key={title} className="lh-card">
              <span className="lh-card__icon"><Icon size={18} /></span>
              <b>{title}</b>
              <p>{body}</p>
              {href && (
                <a className="lh-card__link" href={href} target="_blank" rel="noreferrer">باز کردن ←</a>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="lh-section" id="issue">
        <div className="lh-head">
          <span className="lh-kicker">NEW ISSUE</span>
          <h2>گزارشت را آماده کن.</h2>
          <p>
            متن را بنویس؛ دکمه صفحهٔ ساخت issue در گیت‌هاب را با همین عنوان و متن باز می‌کند.
            ارسال نهایی با خودت است و چیزی بدون امضای تو ثبت نمی‌شود.
          </p>
        </div>
        <form className="lh-form" onSubmit={(event) => { event.preventDefault(); openIssue() }}>
          <Select
            label="نوع"
            value={kind}
            options={KINDS}
            onChange={setKind}
          />
          <TextArea
            label="توضیح"
            hint="چه کردی، چه دیدی و چه انتظار داشتی."
            rows={5}
            maxLength={4000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            required
          />
          <div className="lh-actions">
            <Button variant="primary" type="submit" disabled={!canSubmit}>
              باز کردن در گیت‌هاب
            </Button>
            <Button variant="ghost" type="button" onClick={enterApp}>
              ادامه در برنامه
            </Button>
          </div>
        </form>
      </section>
    </PageShell>
  )
}

/* ------------------------------------------------------------------------- */

function DownloadBand() {
  return (
    <section className="lh-download">
      <div className="lh-download__inner">
        <span className="lh-kicker">ALPHA</span>
        <h2>خودت امتحان کن.</h2>
        <p>نسخهٔ ویندوز رایگان است؛ اگر چیزی لنگ زد، همین‌جا بگو.</p>
        <div className="lh-actions lh-actions--center">
          <a className="lh-cta lh-cta--lg" href={DOWNLOAD_URL}>
            دانلود برای ویندوز <Download size={16} />
          </a>
          <button className="lh-cta lh-cta--ghost lh-cta--lg" onClick={enterApp}>امتحان در مرورگر</button>
        </div>
      </div>
    </section>
  )
}

/** One lazy entry point: App asks for a view, this picks the page. */
export default function SiteRoute({ view }: { view: View }) {
  switch (view) {
    case 'features': return <FeaturesPage />
    case 'download': return <DownloadPage />
    case 'feedback': return <FeedbackPage />
    case 'landing':
    case 'about':
    default: return <AboutPage />
  }
}
