import { Download } from 'lucide-react'
import { BrandMark } from '../../components/Brand'
import {
  enterApp, siteNavigate, DOWNLOAD_URL, RELEASES_URL, ISSUES_URL, REPO_URL,
  FOOT_LINKS, type SiteLink,
} from './siteData'

/**
 * The public site's chrome — the top bar and footer shared by every page
 * (home, Features, Download, About, Feedback). One implementation so the two
 * can never drift: the same links, the same CTAs, the same footer line.
 *
 * Component exports only; the shared constants live in `siteData.ts`.
 */

export function SiteNavLink({ href, label, className }: SiteLink & { className?: string }) {
  return (
    <a
      className={className}
      href={href}
      onClick={(event) => {
        // In-page anchors scroll natively; only cross-page links are routed.
        if (href.startsWith('#')) return
        // Let modified clicks (new tab, download) behave natively.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
        event.preventDefault()
        siteNavigate(href)
      }}
    >
      {label}
    </a>
  )
}

export function SiteNav({ links }: { links: SiteLink[] }) {
  return (
    <header className="lh-nav">
      <a className="lh-brand" href="/" aria-label="زنترا ZENTRA">
        <BrandMark size={30} />
        <span>ZENTRA</span>
      </a>
      <nav className="lh-links" aria-label="بخش‌های سایت">
        {links.map((link) => <SiteNavLink key={link.href + link.label} {...link} />)}
      </nav>
      <div className="lh-nav__actions">
        <button className="lh-cta lh-cta--ghost" onClick={enterApp}>ورود</button>
        <a className="lh-cta lh-cta--sm lh-cta--bright" href={DOWNLOAD_URL}>
          <Download size={15} aria-hidden="true" /> دانلود
        </a>
      </div>
    </header>
  )
}

export function SiteFoot() {
  return (
    <footer className="lh-foot">
      <div className="lh-foot__grid">
        <div className="lh-foot__about">
          <a className="lh-foot__brand" href="/" aria-label="زنترا ZENTRA">
            <BrandMark size={30} />
            <b>ZENTRA</b>
          </a>
          <p>فضای کار شخصی برای عادت‌ها، تمرکز و روزهای تو — فارسی، راست‌چین و روی رایانهٔ خودت.</p>
        </div>
        <nav className="lh-foot__col" aria-label="پیوندهای سایت">
          <span className="lh-foot__heading">سایت</span>
          {FOOT_LINKS.map((link) => (
            <SiteNavLink key={link.href} {...link} className="lh-foot__link" />
          ))}
        </nav>
        <div className="lh-foot__col">
          <span className="lh-foot__heading">پروژه</span>
          {/* The changelog wants the page; the download CTAs want the file. */}
          <a className="lh-foot__link" href={RELEASES_URL} target="_blank" rel="noreferrer">انتشارها</a>
          <a className="lh-foot__link" href={REPO_URL} target="_blank" rel="noreferrer">گیت‌هاب</a>
          <a className="lh-foot__link" href={ISSUES_URL} target="_blank" rel="noreferrer">گزارش خطا</a>
        </div>
      </div>
      <div className="lh-foot__bottom">
        <small>© ۱۴۰۵ زنترا · دفتر روزانهٔ شخصی</small>
        <small>ساخته‌شده برای فارسی‌زبان‌ها</small>
      </div>
    </footer>
  )
}
