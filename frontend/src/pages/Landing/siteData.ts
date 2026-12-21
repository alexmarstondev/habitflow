import {
  Apple, CalendarCheck, ListChecks, Radio, Repeat, Timer, TrendingUp, Trophy, Users,
} from 'lucide-react'

/**
 * Shared, component-free data for the public site. Kept out of the component
 * files so each of those stays a single fast-refresh boundary.
 */

/** Every CTA on the public page funnels into the existing sign-in flow. */
export const enterApp = () => { window.location.hash = 'login' }

export const REPO_URL = 'https://github.com/alexmarstondev/habitflow'
export const ISSUES_URL = `${REPO_URL}/issues`

/** The releases *page* — changelog and checksums live there. */
export const RELEASES_URL = `${REPO_URL}/releases`

/**
 * The published installer's version. Must equal `desktop/package.json`'s
 * version (the source of truth) and the `v*` tag CI publishes from it —
 * `sitePages.test.tsx` fails the build if the two drift apart.
 */
export const INSTALLER_VERSION = '0.1.0-alpha.1'

/**
 * One click = the file itself: GitHub302s this path straight to the asset on
 * its CDN, so the browser starts downloading immediately — no releases page,
 * no extra click. Named after what `release.yml` uploads
 * (`Zentra-Setup-<version>.exe`).
 */
export const DOWNLOAD_URL =
  `${RELEASES_URL}/download/v${INSTALLER_VERSION}/Zentra-Setup-${INSTALLER_VERSION}.exe`

export type SiteLink = { href: string; label: string }

/** Links shared by every footer. */
export const FOOT_LINKS: SiteLink[] = [
  { href: '/features', label: 'امکانات' },
  { href: '/download', label: 'دانلود' },
  { href: '/about', label: 'درباره' },
  { href: '/feedback', label: 'بازخورد' },
]

/** The everyday toolkit, used by the home tour and the Features page alike. */
export const TOOLS = [
  { icon: Repeat, title: 'عادت‌ها', body: 'استریک، یادآور و ریتم روزانه با آیکون و رنگ دلخواه خودت.' },
  { icon: ListChecks, title: 'چک‌لیست', body: 'کارهای امروز در یک فهرست کوتاه؛ تیک بزن و برو سراغ بعدی.' },
  { icon: Timer, title: 'تمرکز', body: 'تایمر پومودورو با گزارش دقیقه‌ها و اتصال به عادت‌ها.' },
  { icon: Apple, title: 'تغذیه', body: 'کالری‌شمار و تغذیه هنوز در بتاست؛ در نسخهٔ فعلی فقط پیش‌نمایش خواندنی در دسترس است.' },
  { icon: CalendarCheck, title: 'برنامه‌ریز', body: 'روز و هفته‌ات را خودت بچین؛ عادت‌ها هر روز تکرار می‌شوند و چک‌لیست هر روز از نو شروع می‌شود.' },
  { icon: TrendingUp, title: 'گزارش‌ها', body: 'روند هفتگی، تحلیل و مقایسه با هفتهٔ قبل از دادهٔ خودت.' },
  { icon: Radio, title: 'رادیو', body: 'رادیوی ۲۴ ساعته با پخش از داخل خود برنامه؛ مهمانِ همیشه‌روشن میز کارت.' },
  { icon: Trophy, title: 'رقابت و افتخار', body: 'جدول امتیاز، چالش و مدال برای روزهایی که پایشان ایستادی.' },
  { icon: Users, title: 'دوستان', body: 'دوست پیدا کن و پیشرفت امروزش را زنده ببین؛ رقابت با کسانی که می‌شناسی.' },
]

/**
 * In-app navigation for site links: push the path and let App's existing
 * popstate listener re-resolve the view, so moving between public pages never
 * reloads the bundle. `href` stays a real path — opened in a new tab, or with
 * JS off, it still lands on the right page.
 */
export function siteNavigate(href: string) {
  if (window.location.pathname !== href) {
    window.history.pushState(null, '', href)
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.scrollTo(0, 0)
  }
}
