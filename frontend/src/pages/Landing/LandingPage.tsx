import { useLayoutEffect, useRef } from 'react'
import { BrandMark } from '../../components/Brand'
import { prefersReducedMotion } from '../../lib/viewTransition'
import { Hero } from './sections/Hero'
import { Story } from './sections/Story'
import { Product } from './sections/Product'
import { Rewards } from './sections/Rewards'
import { Closing } from './sections/Closing'
import './LandingPage.css'

/** Every CTA on the public page funnels into the existing login flow. */
const enterApp = () => { window.location.hash = 'login' }

export default function LandingPage() {
  const pageRef = useRef<HTMLDivElement>(null)

  // MotionSites choreography: (1) one staged entrance timeline on mount —
  // brand → nav → eyebrow → headline → sub → CTA → preview — then it is
  // static forever; (2) each section rises once when it first scrolls into
  // view. Both are skipped entirely under reduced motion (the CSS is the
  // final state then; the observer never marks anything hidden).
  // useLayoutEffect so `.is-ready` lands before the first paint — otherwise
  // the hero would paint in its final state for a frame, then jump to hidden.
  useLayoutEffect(() => {
    const root = pageRef.current
    if (!root || prefersReducedMotion()) return
    const seen = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('in-view')
        observer.unobserve(entry.target)
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 })
    for (const section of root.querySelectorAll('.lh-section, .lh-closing')) {
      // Sections already on screen at mount are visible before we arm the
      // hidden state — mark them first so it never flashes, then arm .is-ready.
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
        {/* The visible wordmark is "ZENTRA"; the Persian label alone left the
            visible text outside the accessible name (Lighthouse
            label-content-name-mismatch), so the name carries both. */}
        <a className="lh-brand" href="/landing" aria-label="زنترا ZENTRA">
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
        <small>© 1404</small>
      </footer>
    </div>
  )
}
