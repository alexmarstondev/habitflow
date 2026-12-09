import { ChevronLeft } from 'lucide-react'
import { motion } from 'motion/react'
import { BrandMark } from '../components/Brand'
import { Avatar } from '../components/ui/Avatar'
import { ZentraIcon } from '../components/ui/ZentraIcon'
import { toFaDigits } from '../lib/format'
import { NAV_SECTIONS, ADMIN_NAV_ITEM, navOwner, type View } from '../lib/nav'

/**
 * A premium application sidebar, not a list of links.
 *
 * What changed and why:
 * - One active indicator that *moves* between items (Motion's shared-layout
 *   `layoutId`) instead of a hard border on whichever button happens to be
 *   active. Moving is what makes the nav feel like one surface.
 * - Group titles are quiet and only carry information; the account section
 *   no longer repeats destinations (the identity block IS the profile door).
 * - Nine destinations, not sixteen — see NAV_SECTIONS for where the rest live.
 * - The collapse control is a seam pill anchored to the sidebar itself
 *   (vertically centred, half over the edge), not a stray dot in the corner.
 * - Collapsed state is a first-class layout, not a hidden-label state.
 */
type SidebarProps = {
  view: View
  onNavigate: (view: View) => void
  collapsed: boolean
  onToggleCollapse: () => void
  name?: string
  photoUrl?: string | null
  avatarIcon?: string | null
  levelEmoji?: string
  levelNumber?: number
  isAdmin?: boolean
}

export function Sidebar({
  view, onNavigate, collapsed, onToggleCollapse,
  name, photoUrl, avatarIcon, levelEmoji, levelNumber, isAdmin,
}: SidebarProps) {
  // The merged challenges/achievements page has one entry, so the entry lights
  // up for both of its tabs.
  const active = navOwner(view)
  const sections = isAdmin
    ? [...NAV_SECTIONS, { items: [ADMIN_NAV_ITEM] }]
    : NAV_SECTIONS

  const displayName = (name ?? '').trim()
  const firstName = displayName ? displayName.split(/\s+/)[0] : ''
  // The identity block is the profile door, so it lights up for /profile the
  // way a nav item would (navOwner deliberately leaves profile unowned).
  const profileActive = view === 'profile'

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="ناوبری اصلی">
      <div className="sidebar-brand">
        <BrandMark size={collapsed ? 30 : 34} />
        {!collapsed && <span className="brand-wordmark">ZENTRA</span>}
      </div>

      {/* Anchored to the sidebar (not the brand row) so it can sit on the seam,
          vertically centred, in both states. */}
      <button
        className="collapse-btn"
        onClick={onToggleCollapse}
        aria-label={collapsed ? 'باز کردن منو' : 'جمع کردن منو'}
        aria-expanded={!collapsed}
        title="Ctrl+B"
      >
        <ChevronLeft size={14} />
      </button>

      {/* Identity, then navigation. One click to the profile either way.
          No aria-label: the name comes from content (sr-only prefix + the
          visible name/level) so label-in-name can never split on it. */}
      {!collapsed && firstName ? (
        <button
          type="button"
          className={`sidebar-identity ${profileActive ? 'is-active' : ''}`}
          onClick={() => onNavigate('profile')}
        >
          <span className="sr-only">پروفایل</span>
          <Avatar photoUrl={photoUrl} icon={avatarIcon} name={displayName || 'کاربر'} size={36} ring decorative />
          <span className="si-copy">
            <b>{firstName}</b>
            <small>
              {levelNumber != null ? `سطح ${toFaDigits(String(levelNumber))}` : 'پروفایل'}
            </small>
          </span>
          {levelEmoji && <i className="si-emoji" aria-hidden="true">{levelEmoji}</i>}
        </button>
      ) : collapsed && levelNumber != null ? (
        <button
          type="button"
          className={`sidebar-identity is-collapsed ${profileActive ? 'is-active' : ''}`}
          onClick={() => onNavigate('profile')}
          data-tooltip={firstName || 'پروفایل'}
        >
          <span className="sr-only">پروفایل</span>
          <Avatar photoUrl={photoUrl} icon={avatarIcon} name={displayName || 'کاربر'} size={34} decorative />
        </button>
      ) : null}

      <nav className="sidebar-nav">
        {sections.map((section, idx) => (
          <div className="nav-group" key={section.title ?? `sec-${idx}`}>
            {section.title && !collapsed && (
              <div className="nav-group-title">{section.title}</div>
            )}
            {section.items.map(({ view: key, icon, label }) => {
              const isActive = active === key
              return (
                <button
                  key={key}
                  className={`side-item ${isActive ? 'active' : ''}`}
                  onClick={() => onNavigate(key)}
                  data-tooltip={label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {/* One indicator that slides between items rather than a
                      border that blinks on and off. */}
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active"
                      className="side-item-active"
                      aria-hidden="true"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <ZentraIcon name={icon} size={17} />
                  {/* The label stays in the DOM even when the rail collapses
                      (as screen-reader-only text) — otherwise icon-only buttons
                      have NO accessible name at all (Lighthouse button-name). */}
                  <span className={collapsed ? 'sr-only' : undefined}>{label}</span>
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="sidebar-foot">
          <span className="sf-text">تقدیم به M 💜</span>
        </div>
      )}
    </aside>
  )
}