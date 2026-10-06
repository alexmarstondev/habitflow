import { ChevronLeft } from 'lucide-react'
import { BrandMark } from '../components/Brand'
import { Avatar } from '../components/ui/Avatar'
import { ZentraIcon } from '../components/ui/ZentraIcon'
import { toFaDigits } from '../lib/format'
import { NAV_SECTIONS, ADMIN_NAV_ITEM, navOwner, type View } from '../lib/nav'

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

export function Sidebar({ view, onNavigate, collapsed, onToggleCollapse, name, photoUrl, avatarIcon, levelEmoji, levelNumber, isAdmin }: SidebarProps) {
  // The merged challenges/achievements page has one entry, so the entry lights
  // up for both of its tabs.
  const active = navOwner(view)
  const sections = isAdmin
    ? [...NAV_SECTIONS, { items: [ADMIN_NAV_ITEM] }]
    : NAV_SECTIONS
  const displayName = (name ?? '').trim()
  const firstName = displayName ? displayName.split(/\s+/)[0] : ''
  return <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
    <div className="sidebar-brand">
      <BrandMark size={collapsed ? 30 : 34} />
      {!collapsed && (
        <div className="brand-copy">
          <b>ZENTRA</b>
        </div>
      )}
      {!collapsed && <span className="theme-graffiti" aria-hidden="true"><BrandMark size={17} /></span>}
      <button className="collapse-btn" onClick={onToggleCollapse}
        aria-label={collapsed ? 'باز کردن منو' : 'جمع کردن منو'} title="Ctrl+B">
        <ChevronLeft size={16} />
      </button>
    </div>

    {!collapsed && (firstName ? (
      <button type="button" className="sidebar-identity" onClick={() => onNavigate('profile')}
        aria-label={`پروفایل ${displayName}`}>
        <Avatar photoUrl={photoUrl} icon={avatarIcon} name={displayName || 'کاربر'} size={34} />
        <span className="si-copy">
          <b>{firstName}</b>
          <small>{levelNumber != null ? `سطح ${toFaDigits(String(levelNumber))}` : 'پروفایل'}</small>
        </span>
        {levelEmoji && <i className="si-emoji" aria-hidden="true">{levelEmoji}</i>}
      </button>
    ) : levelNumber != null ? (
      <div className="sidebar-level">
        <span>{levelEmoji}</span>
        <div><small>سطح</small><b>{levelNumber}</b></div>
      </div>
    ) : null)}

    <nav className="sidebar-nav" role="navigation" aria-label="ناوبری اصلی">
      {sections.map((section, idx) => (
        <div className="nav-group" key={section.title ?? `sec-${idx}`}>
          {section.title && !collapsed && (
            section.view ? (
              <button
                type="button"
                className={`nav-group-title clickable ${view === section.view ? 'active' : ''}`}
                onClick={() => onNavigate(section.view as View)}
              >
                {section.title}
              </button>
            ) : (
              <div className="nav-group-title">{section.title}</div>
            )
          )}
          {section.items.map(({ view: key, icon, label, shortcut, soon }) => (
            <button
              key={key}
              className={`side-item ${active === key ? 'active' : ''}`}
              onClick={() => onNavigate(key)}
              data-tooltip={label}
              aria-current={active === key ? 'page' : undefined}
            >
              <ZentraIcon name={icon} size={17} />
              {!collapsed && <span>{label}</span>}
              {/* A not-yet-shipped destination trades its shortcut for the badge. */}
              {!collapsed && soon && <i className="chip-soon nav-soon">به‌زودی</i>}
              {!collapsed && !soon && shortcut && <kbd>{shortcut}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </nav>

    {!collapsed && (
      <div className="sidebar-foot">
        <span className="sf-text">تقدیم به M 💜</span>
      </div>
    )}
  </aside>
}
