import { useEffect, useRef, useState } from 'react'
import {
  BookOpen, ChartPie, GlassWater, House, Info, RefreshCw, ScanBarcode, Scale, Search, Star, UtensilsCrossed,
} from 'lucide-react'
import { getNutritionFoods, type FoodResult } from '../api'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Skeleton } from '../components/ui/Skeleton'
import { toDigits } from '../lib/format'
import { CALORIE_BETA_RETURN_VIEW } from '../lib/calorieBeta'
import type { View } from '../lib/nav'
import './CalorieBeta.css'

/**
 * Calorie Beta — the unavailable state normal users see at /calories while
 * the tracker stays behind the Beta gate (see lib/calorieBeta.ts).
 *
 * The preview is honest by construction: no sample day, no invented numbers.
 * The only figures on the page come from the real local catalog through the
 * read-only GET /api/nutrition/foods call (search works, logging does not),
 * and the roadmap describes shipped plan items from docs/NUTRITION_RESEARCH.md.
 */

const ROADMAP = [
  {
    icon: Search,
    title: 'جستجو در کاتالوگ ایرانی',
    body: 'قورمه‌سبزی، قیمه، فسنجان، ماست و بقیهٔ غذاهای کاتالوگ، با جستجوی فارسی روی نام و دسته.',
  },
  {
    icon: UtensilsCrossed,
    title: 'ثبت وعده در یک نگاه',
    body: 'از صبحانه تا میان‌وعده؛ هر ثبت با مقدار و واحد، قابل ویرایش و حذف.',
  },
  {
    icon: ChartPie,
    title: 'درشت‌مغذی‌ها کنار کالری',
    body: 'پروتئین، کربوهیدرات و چربی کنار هدف روز، با یک جملهٔ ساده دربارهٔ تعادل روز.',
  },
  {
    icon: GlassWater,
    title: 'شمارندهٔ آب',
    body: 'دکمه‌های سریع 250 و 500 میلی‌لیتر و یک اصلاح ساده برای اشتباه‌ها.',
  },
  {
    icon: Scale,
    title: 'هدف روزانهٔ شخصی',
    body: 'محاسبه با وزن، قد، سن و سطح فعالیت؛ همیشه قابل ویرایش دستی.',
  },
  {
    icon: Star,
    title: 'غذای سفارشی و محبوب‌ها',
    body: 'هر غذایی که در کاتالوگ نیست را خودت با مقدارهایش ثبت کن؛ محبوب‌ها و اخیرها همیشه دم دست‌اند.',
  },
  {
    icon: ScanBarcode,
    title: 'ثبت با بارکد محصول',
    body: 'بارکد بسته را دستی وارد کن یا با دوربین اسکن کن؛ مقدارهای هر ۱۰۰ گرم از Open Food Facts خوانده می‌شود و اگر محصولی پیدا نشد، دستی ثبتش می‌کنی.',
  },
] as const

/** One decimal at most, Latin digits, no grouping noise on small values. */
function amount(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** Decorative table setting: a plate under steam, a glass, cutlery, a sprig. */
function TableArt() {
  return (
    <svg className="cb-table-art" viewBox="0 0 280 240" aria-hidden="true" focusable="false">
      <circle cx="140" cy="126" r="106" className="cb-art-halo" />
      <circle cx="140" cy="126" r="80" className="cb-art-orbit" />
      <g className="cb-art-steam">
        <path d="M114 82c-8-11 8-16 0-28" />
        <path d="M140 72c-9-12 9-18 0-32" />
        <path d="M166 82c-8-11 8-16 0-28" />
      </g>
      <g className="cb-art-sprig">
        <path d="M48 116c16-18 30-27 50-31" />
        <path d="M64 105c-3-9 1-16 8-20 2 9-2 16-8 20z" />
        <path d="M78 96c-1-9 4-15 11-18 1 9-4 15-11 18z" />
        <path d="M58 112c9 1 15 6 18 13-9 1-15-5-18-13z" />
      </g>
      <ellipse cx="140" cy="165" rx="88" ry="23" className="cb-art-shadow" />
      <ellipse cx="140" cy="152" rx="88" ry="27" className="cb-art-rim" />
      <ellipse cx="140" cy="147" rx="88" ry="27" className="cb-art-plate" />
      <ellipse cx="140" cy="147" rx="61" ry="17" className="cb-art-well" />
      <path d="M96 147c6-25 22-39 44-39s38 14 44 39" className="cb-art-food" />
      <circle cx="124" cy="138" r="4" className="cb-art-garnish" />
      <circle cx="146" cy="129" r="3" className="cb-art-garnish" />
      <circle cx="160" cy="141" r="4" className="cb-art-garnish" />
      <g className="cb-art-cutlery">
        <path d="M32 96v32M26 96v17c0 6 3 9 6 9s6-3 6-9V96M32 128v54" />
        <path d="M248 98v84M248 98c-8 0-13 7-13 17s5 15 13 15" />
      </g>
      <path d="M196 100h34l-5 48c-1 7-6 10-12 10s-11-3-12-10z" className="cb-art-glass" />
      <path d="M199 122h28l-3 26c-1 6-5 8-11 8s-10-2-11-8z" className="cb-art-water" />
      <path d="M205 133c4-3 8-3 12 0" className="cb-art-wave" />
    </svg>
  )
}

export default function CalorieBetaPage({ onNavigate }: { onNavigate: (view: View) => void }) {
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)
  // The settled answer is tagged with the query/attempt it belongs to, so a
  // pending request is simply "no matching answer yet" — the effect never
  // calls setState synchronously just to flip a loading flag.
  const [result, setResult] = useState<{
    query: string
    attempt: number
    status: 'ready' | 'error'
    foods: FoodResult[]
  } | null>(null)
  const trimmed = query.trim()
  const libraryHeading = useRef<HTMLHeadingElement>(null)

  const showLibrary = () => {
    const target = libraryHeading.current
    if (!target) return
    const reduce = document.documentElement.dataset.motion === 'reduced'
      || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    target.focus({ preventScroll: true })
  }

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      getNutritionFoods(trimmed, 8)
        .then((data) => {
          if (!active) return
          setResult({ query: trimmed, attempt, status: 'ready', foods: data.foods })
        })
        .catch(() => {
          if (!active) return
          setResult({ query: trimmed, attempt, status: 'error', foods: [] })
        })
    }, trimmed ? 180 : 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [trimmed, attempt])

  const settled = result && result.query === trimmed && result.attempt === attempt ? result : null
  const library = settled ? settled.status : 'loading'
  const foods = settled?.foods ?? []

  return (
    <div className="page-view cb-page">
      <header className="cb-hero">
        <div className="cb-hero-copy">
          <div className="cb-kicker">
            <span className="section-label">NUTRITION</span>
            <Badge tone="accent" className="cb-beta">Beta</Badge>
          </div>
          <h1>کالری‌شمار هنوز در دسترس نیست</h1>
          <p className="cb-lead">
            زنترا در حال چیدن سفره‌اش است: کاتالوگ غذای ایرانی، ثبت وعده و محاسبهٔ درشت‌مغذی‌ها اول
            باید به عددهایی برسند که بتوان به آن‌ها اعتماد کرد. این صفحه پیش‌نمایش Beta است.
          </p>
          <p className="cb-status">
            <Info size={16} aria-hidden="true" />
            <span>این بخش هنوز برای استفادهٔ روزانه باز نیست؛ نسخهٔ Beta در حال آماده‌شدن است.</span>
          </p>
          <div className="cb-actions">
            <Button variant="primary" icon={<House size={16} />} onClick={() => onNavigate(CALORIE_BETA_RETURN_VIEW)}>
              برگشت به امروز
            </Button>
            <Button variant="ghost" className="cb-anchor" icon={<BookOpen size={16} />} onClick={showLibrary}>
              دیدن پیش‌نمایش کتابخانه
            </Button>
          </div>
          <ul className="cb-facts">
            <li><b>124</b> غذا در کاتالوگ</li>
            <li><b>15</b> دستهٔ غذایی</li>
          </ul>
        </div>
        <TableArt />
      </header>

      <section className="cb-library" id="calorie-library" aria-labelledby="cb-library-title">
        <header className="cb-sec-head">
          <div className="cb-sec-copy">
            <span className="section-label">READ-ONLY PREVIEW</span>
            <h2 id="cb-library-title" ref={libraryHeading} tabIndex={-1}>نگاهی به کتابخانهٔ غذا</h2>
            <p>
              این پیش‌نمایش فقط خواندنی است: جستجو کن و مقدارهای واقعی کاتالوگ را ببین، ولی چیزی
              ثبت نمی‌شود و به حسابت اضافه نمی‌شود.
            </p>
          </div>
          <Badge tone="neutral" className="cb-library-tag">فقط نمایش</Badge>
        </header>

        <div className="cb-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="مثلاً قورمه، کباب یا ماست"
            aria-label="جستجو در کتابخانهٔ غذا"
            autoComplete="off"
          />
        </div>

        {(library === 'loading' || (library === 'ready' && foods.length > 0)) && (
          <p className="cb-library-status" role="status" aria-live="polite">
            {library === 'loading' ? 'در حال خواندن کاتالوگ…' : `نمایش ${toDigits(String(foods.length))} غذا`}
          </p>
        )}

        {library === 'loading' && (
          <div className="cb-food-grid cb-food-grid-loading" aria-hidden="true">
            {[0, 1, 2, 3].map((slot) => (
              <Skeleton key={slot} height="122px" radius="var(--radius)" />
            ))}
          </div>
        )}

        {library === 'error' && (
          <div className="cb-library-error">
            <Info size={18} aria-hidden="true" />
            <span>کتابخانهٔ غذا در دسترس نیست.</span>
            <Button variant="ghost" icon={<RefreshCw size={14} />} onClick={() => setAttempt((count) => count + 1)}>
              تلاش دوباره
            </Button>
          </div>
        )}

        {library === 'ready' && foods.length === 0 && (
          <EmptyState variant="inline" title="غذایی با این نام پیدا نشد." />
        )}

        {library === 'ready' && foods.length > 0 && (
          <div className="cb-food-grid" role="group" aria-label="پیش‌نمایش غذاهای کاتالوگ">
            {foods.map((food) => (
              <article className="cb-food" key={food.id}>
                <header className="cb-food-top">
                  <span className="cb-food-cat">{food.category}</span>
                  <span className="cb-food-portion">{toDigits(food.portion)}</span>
                </header>
                <b className="cb-food-name">{food.name}</b>
                <div className="cb-food-numbers">
                  <span className="cb-food-kcal">
                    <b><bdi dir="ltr">{amount(food.calories)}</bdi></b>
                    <small>کالری</small>
                  </span>
                  <span className="cb-macro">
                    <small>پروتئین</small>
                    <bdi dir="ltr">{amount(food.protein)}</bdi>
                  </span>
                  <span className="cb-macro">
                    <small>کربوهیدرات</small>
                    <bdi dir="ltr">{amount(food.carbs)}</bdi>
                  </span>
                  <span className="cb-macro">
                    <small>چربی</small>
                    <bdi dir="ltr">{amount(food.fat)}</bdi>
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}

        <p className="cb-library-foot">
          <Info size={14} aria-hidden="true" />
          <span>
            مقدارها تقریبی و برای واحد پیش‌فرض هر غذا هستند؛ درشت‌مغذی‌ها بر حسب گرم‌اند. کاتالوگ محلی
            زنترا 124 غذا در 15 دسته دارد.
          </span>
        </p>
      </section>

      <section className="cb-roadmap" aria-labelledby="cb-roadmap-title">
        <header className="cb-sec-head">
          <div className="cb-sec-copy">
            <span className="section-label">IN THE WORKS</span>
            <h2 id="cb-roadmap-title">چه چیزهایی سر سفره می‌آید</h2>
            <p>آنچه با باز شدن کالری‌شمار در دسترس خواهد بود:</p>
          </div>
        </header>
        <div className="cb-roadmap-grid">
          {ROADMAP.map(({ icon: Icon, title, body }) => (
            <article className="cb-feature" key={title}>
              <span className="cb-feature-icon" aria-hidden="true"><Icon size={18} /></span>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </article>
          ))}
        </div>
        <p className="cb-roadmap-foot">
          <Info size={14} aria-hidden="true" />
          <span>اسکن بارکد محصولات با Open Food Facts انجام می‌شود؛ اگر محصولی پیدا نشد، ثبت سریع دستی جایگزین است.</span>
        </p>
      </section>

      <aside className="cb-why" aria-labelledby="cb-why-title">
        <span className="cb-why-icon" aria-hidden="true"><Info size={18} /></span>
        <div>
          <span className="section-label">WHY BETA</span>
          <h2 id="cb-why-title">چرا عجله نمی‌کنیم؟</h2>
          <p>
            عدد کالری وقتی مفید است که قابل اعتماد باشد. تا وقتی کاتالوگ کامل‌تر و محاسبهٔ هدف شفاف
            نشده، کالری‌شمار به‌عنوان یک شمارندهٔ نیمه‌کاره نشان داده نمی‌شود؛ هر چیزی که اینجا
            می‌بینی پیش‌نمایش است، نه وعدهٔ نهایی.
          </p>
        </div>
      </aside>
    </div>
  )
}
