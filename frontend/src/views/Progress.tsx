import { Suspense, lazy, useState, type ComponentType, type LazyExoticComponent } from 'react'
import { Activity, BarChart3, Medal, Target, Swords, Trophy, type LucideIcon } from 'lucide-react'

const ActivityPage = lazy(() => import('./ActivityPage'))
const AnalyticsPage = lazy(() => import('./AnalyticsPage'))
const LeaderboardPage = lazy(() => import('./Leaderboard').then((m) => ({ default: m.LeaderboardPage })))
const GoalsPage = lazy(() => import('./GoalsPage'))
const ChallengesPage = lazy(() => import('./ChallengesPage'))
const AchievementsPage = lazy(() => import('./AchievementsPage'))

type Tab = { key: string; label: string; icon: LucideIcon; Comp: LazyExoticComponent<ComponentType> }

const TABS: Tab[] = [
  { key: 'activity', label: 'فعالیت', icon: Activity, Comp: ActivityPage },
  { key: 'analytics', label: 'تحلیل', icon: BarChart3, Comp: AnalyticsPage },
  { key: 'leaderboard', label: 'لیدربرد', icon: Medal, Comp: LeaderboardPage },
  { key: 'goals', label: 'اهداف', icon: Target, Comp: GoalsPage },
  { key: 'challenges', label: 'چالش‌ها', icon: Swords, Comp: ChallengesPage },
  { key: 'achievements', label: 'دستاوردها', icon: Trophy, Comp: AchievementsPage },
]

export default function Progress() {
  const [tab, setTab] = useState('activity')
  const active = TABS.find((t) => t.key === tab) ?? TABS[0]
  const Active = active.Comp
  return (
    <div className="progress-view stagger">
      <div className="page-header">
        <div>
          <span className="section-label">PROGRESS</span>
          <h1>پیشرفت <em>شما</em></h1>
        </div>
      </div>
      <div className="range-tabs progress-tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={tab === t.key ? 'active' : ''}
            onClick={() => setTab(t.key)}
            aria-current={tab === t.key ? 'page' : undefined}
          >
            <t.icon size={14} strokeWidth={1.8} /> {t.label}
          </button>
        ))}
      </div>
      <Suspense fallback={<div className="loading-inline">در حال بارگذاری…</div>}>
        <Active />
      </Suspense>
    </div>
  )
}
