import { ArrowLeft, CalendarDays, ChartNoAxesCombined, ClipboardCheck, Timer } from 'lucide-react'
import { BrandMark } from '../components/Brand'
import type { ThemeId } from '../lib/theme'

const features = [
  { icon: ClipboardCheck, title: 'عادت‌های کوچک، قدم‌های ماندگار', description: 'عادت‌ها و کارهای روزانه‌ات را یک‌جا مرتب کن و انجامشان را ثبت کن.' },
  { icon: Timer, title: 'برای تمرکزت وقت بگذار', description: 'با تایمر تمرکز، برای کاری که الان مهم است وقت مشخصی کنار بگذار.' },
  { icon: CalendarDays, title: 'مسیرت را ببین', description: 'در تقویم فعالیت‌هایت را مرور کن و با گزارش‌ها، روند پیشرفتت را بشناس.' },
]

type WelcomePageProps = {
  theme: ThemeId
  onContinue: () => void
  /** Opens the long marketing tour at /about (the welcome page is the door). */
  onExplore?: () => void
}

export default function WelcomePage({ theme, onContinue, onExplore }: WelcomePageProps) {
  return <main className="welcome-page" dir="rtl" data-theme={theme}>
    <header className="welcome-header">
      <div className="welcome-brand"><BrandMark size={40} /><b>Zentra</b></div>
      <nav className="welcome-actions" aria-label="ورود و معرفی">
        {onExplore && <button type="button" className="btn ghost" onClick={onExplore}>امکانات بیشتر</button>}
        <button type="button" className="btn" onClick={onContinue}>ورود به حساب</button>
      </nav>
    </header>
    <section className="welcome-hero" aria-labelledby="welcome-title">
      <div className="welcome-copy">
        <span className="section-label">زنترا؛ همراه قدم‌های کوچک تو</span>
        <h1 id="welcome-title">هر روز، یک قدم<br /><em>به خودت نزدیک‌تر.</em></h1>
        <p>لازم نیست همه‌چیز را یک‌باره تغییر بدهی. با زنترا عادت بساز، روی کارهایت تمرکز کن و مسیر رشدت را دنبال کن؛ با سرعت خودت.</p>
        <button type="button" className="btn primary welcome-start" onClick={onContinue}>شروع مسیر من <ArrowLeft size={20} aria-hidden="true" /></button>
        <a className="welcome-more" href="#welcome-features">زنترا چطور کمک می‌کند؟</a>
      </div>
      <div className="welcome-journey" aria-label="مسیر زنترا: انتخاب عادت، تمرکز و مرور پیشرفت">
        <div className="welcome-seal"><BrandMark size={112} /></div>
        <ol>
          <li><ClipboardCheck size={24} aria-hidden="true" /><span>یک عادت کوچک انتخاب کن</span></li>
          <li><Timer size={24} aria-hidden="true" /><span>برای امروزت وقت بگذار</span></li>
          <li><ChartNoAxesCombined size={24} aria-hidden="true" /><span>پیشرفتت را مرور کن</span></li>
        </ol>
      </div>
    </section>
    <section id="welcome-features" className="welcome-features" aria-labelledby="welcome-features-title">
      <h2 id="welcome-features-title">از تصمیم تا انجام، کنارت هستیم.</h2>
      <div className="welcome-feature-grid">
        {features.map(({ icon: Icon, title, description }) => <article key={title}>
          <Icon size={24} aria-hidden="true" />
          <h3>{title}</h3>
          <p>{description}</p>
        </article>)}
      </div>
    </section>
    <footer className="welcome-footer"><p>تقدیم به M 💜</p><button type="button" className="btn primary" onClick={onContinue}>بزن بریم</button></footer>
  </main>
}
