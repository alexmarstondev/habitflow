import {
  Activity, BarChart3, Medal, Swords, Trophy, Sparkles, ArrowLeft, type LucideIcon,
} from 'lucide-react'
import type { View } from '../shell/Sidebar'

type GrowthCard = {
  view: View
  icon: LucideIcon
  title: string
  desc: string
  accent: string
}

const CARDS: GrowthCard[] = [
  { view: 'activity', icon: Activity, title: 'فعالیت', desc: 'آخرین عادت‌ها، استریک‌ها و XP کسب‌شده', accent: '#36c5f0' },
  { view: 'analytics', icon: BarChart3, title: 'تحلیل', desc: 'الگوهای رفتاری، نمودارهای پیشرفت و نرخ موفقیت', accent: '#7c5cff' },
  { view: 'leaderboard', icon: Medal, title: 'لیدربرد', desc: 'رده‌بندی کاربران و جایگاه تو در چالش‌ها', accent: '#f5a623' },
  { view: 'challenges', icon: Swords, title: 'چالش‌ها', desc: 'چالش‌های گروهی و فردی برای انگیزه بیشتر', accent: '#ed4956' },
  { view: 'achievements', icon: Trophy, title: 'دستاوردها', desc: 'نشان‌ها و دستاوردهایی که باز کرده‌ای', accent: '#ffd166' },
]

export default function GrowthCenterPage({ onNavigate }: { onNavigate: (view: View) => void }) {
  return <main className="growth-center" dir="rtl">
    <div className="page-intro">
      <div>
        <span className="section-label">GROWTH CENTER</span>
        <h1>مرکز رشد</h1>
        <p className="page-sub">همه ابزارهای رشد شخصی در یک جا — از فعالیت روزانه تا رقابت و دستاوردها.</p>
      </div>
      <Sparkles size={26} className="growth-glow" />
    </div>

    <div className="growth-grid">
      {CARDS.map(({ view, icon: Icon, title, desc, accent }) => (
        <button key={view} className="growth-card" onClick={() => onNavigate(view)}
          style={{ ['--card-accent' as string]: accent }}>
          <span className="growth-card-icon"><Icon size={20} strokeWidth={1.7} /></span>
          <b>{title}</b>
          <small>{desc}</small>
          <span className="growth-card-go">باز کردن <ArrowLeft size={13} /></span>
        </button>
      ))}
    </div>
  </main>
}
