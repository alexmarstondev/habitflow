import { BrandMark } from '../../components/Brand'
import { Hero } from './sections/Hero'
import { Story } from './sections/Story'
import { Product } from './sections/Product'
import { Rewards } from './sections/Rewards'
import { Closing } from './sections/Closing'
import './LandingPage.css'

/** Every CTA on the public page funnels into the existing login flow. */
const enterApp = () => { window.location.hash = 'login' }

export default function LandingPage() {
  return (
    <div className="lh-page" dir="rtl">
      <header className="lh-nav">
        <a className="lh-brand" href="/landing" aria-label="زنترا">
          <BrandMark size={30} />
          <span>ZENTRA</span>
        </a>
        <nav className="lh-links" aria-label="بخش‌های صفحه">
          <a href="#tools">امکانات</a>
          <a href="#preview">پیش‌نمایش</a>
          <a href="#themes">ظاهر</a>
        </nav>
        <button className="lh-cta lh-cta--ghost" onClick={enterApp}>ورود / ثبت‌نام</button>
      </header>

      <main>
        <Hero onEnter={enterApp} />
        <Story />
        <Product />
        <Rewards onEnter={enterApp} />
        <Closing onEnter={enterApp} />
      </main>

      <footer className="lh-foot">
        <b>ZENTRA</b>
        <span>دفتر روزانهٔ شخصی — ساخته‌شده برای روزهای بهتر.</span>
        <small>© ۱۴۰۴</small>
      </footer>
    </div>
  )
}
