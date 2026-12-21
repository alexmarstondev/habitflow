import {
  Activity, Apple, Award, BarChart3, Bell, CalendarDays, ClipboardCheck, Flame, GitBranch,
  LayoutDashboard, Medal, Palette, Plus, Settings, ShieldCheck, Sun, Target, Timer, Trophy,
  User, UserPlus, Users, type LucideIcon, type LucideProps,
} from 'lucide-react'

/**
 * The one place where a product concept becomes an icon (Home rebuild spec):
 * one library (lucide-react), one stroke, one name per meaning. Navigation and
 * Home ask for a NAME here instead of importing their own icon, so the same
 * concept can never render as two different glyphs in two different places.
 */
const ZENTRA_ICONS = {
  home: LayoutDashboard,
  habit: Flame,
  checklist: ClipboardCheck,
  focus: Timer,
  calories: Apple,
  progress: BarChart3,
  activity: Activity,
  leaderboard: Trophy,
  challenge: Medal,
  achievement: Award,
  group: Users,
  friends: UserPlus,
  // Unread notices — Home's ZENTRA PLACE reads them as the same bell the
  // topbar uses for the notification centre.
  bell: Bell,
  calendar: CalendarDays,
  profile: User,
  settings: Settings,
  appearance: Palette,
  connections: GitBranch,
  admin: ShieldCheck,
  plus: Plus,
  // Gamification concepts that are not navigation destinations. They live here
  // for the same reason as the rest: a streak shown on Home, in the landing
  // badge showcase and in Challenges must be the same glyph everywhere.
  streak: Flame,
  perfectDay: Sun,
  target: Target,
} satisfies Record<string, LucideIcon>

export type ZentraName = keyof typeof ZENTRA_ICONS

type ZentraIconProps = {
  name: ZentraName
  size?: number
  strokeWidth?: number
} & Omit<LucideProps, 'name'>

export function ZentraIcon({ name, size = 17, strokeWidth = 1.7, ...rest }: ZentraIconProps) {
  const Icon = ZENTRA_ICONS[name]
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" {...rest} />
}
