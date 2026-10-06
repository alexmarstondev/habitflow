import { Tabs } from '../components/ui/Tabs'
import ChallengesPanel from './ChallengesPage'
import AchievementsPanel from './AchievementsPage'

export type CompetitionTab = 'challenges' | 'achievements'

type Props = {
  /** Which tab the path is on. The route stays truthful about what is on screen. */
  tab: CompetitionTab
  onTabChange: (next: CompetitionTab) => void
}

/**
 * Challenges and achievements are ONE destination (Section 22).
 *
 * Both panels keep their own body, filters and summary; the header, the tab bar
 * and the route live here so the sidebar holds a single "رقابت و افتخار" entry
 * instead of two doors to the same page. `/challenges` and `/achievements` both
 * resolve to this component and select the matching tab, which keeps refresh,
 * back/forward, the command palette and Profile's "see all achievements" link
 * pointing at the panel the user expects.
 */
export default function CompetitionPage({ tab, onTabChange }: Props) {
  return <div className="page-view">
    <header className="page-header">
      <div>
        <span className="section-label">COMPETE &amp; WIN</span>
        <h1>رقابت <em>و افتخار</em></h1>
        <p className="page-sub">چالش‌های رسمی و گروهی زنترا، در کنار دستاوردهایی که در طول مسیر باز کرده‌ای.</p>
      </div>
    </header>

    <Tabs
      value={tab}
      onChange={onTabChange}
      label="بخش رقابت"
      tabs={[
        { value: 'challenges', label: 'چالش‌ها' },
        { value: 'achievements', label: 'دستاوردها' },
      ]}
    />

    {tab === 'challenges' ? <ChallengesPanel /> : <AchievementsPanel />}
  </div>
}