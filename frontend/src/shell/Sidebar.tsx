import { ChevronLeft } from 'lucide-react'
import { BrandMark } from '../components/Brand'
import { NAV_SECTIONS, ADMIN_NAV_ITEM, type View } from '../lib/nav'

type SidebarProps = {
  view: View
  onNavigate: (view: View) => void
  collapsed: boolean
  onToggleCollapse: () => void
  levelEmoji?: string
  levelNumber?: number
  isAdmin?: boolean
}

export function Sidebar({ view, onNavigate, collapsed, onToggleCollapse, levelEmoji, levelNumber, isAdmin }: SidebarProps) {
  const sections = isAdmin
    ? [...NAV_SECTIONS, { items: [ADMIN_NAV_ITEM] }]
    : NAV_SECTIONS
  return <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
    <div className="sidebar-brand">
      <BrandMark size={collapsed ? 30 : 34} />
      {!collapsed && (
        <div className="brand-copy">
          <b>ZENTRA</b>
          <small>Personal Growth OS</small>
        </div>
      )}
      {!collapsed && <span className="theme-graffiti" aria-hidden="true" />}
      <button className="collapse-btn" onClick={onToggleCollapse}
        aria-label={collapsed ? 'Ø¨Ø§Ø² Ú©Ø±Ø¯Ù† Ù…Ù†Ùˆ' : 'Ø¬Ù…Ø¹ Ú©Ø±Ø¯Ù† Ù…Ù†Ùˆ'} title="Tab + B">
        <ChevronLeft size={15} />
      </button>
    </div>

    {levelNumber != null && !collapsed && (
      <div className="sidebar-level">
        <span>{levelEmoji}</span>
        <div><small>LEVEL</small><b>{levelNumber}</b></div>
      </div>
    )}

    <nav className="sidebar-nav" role="navigation" aria-label="Ù†Ø§ÙˆØ¨Ø±ÛŒ Ø§ØµÙ„ÛŒ">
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
          {section.items.map(({ view: key, icon: Icon, label, shortcut }) => (
            <button
              key={key}
              className={`side-item ${view === key ? 'active' : ''}`}
              onClick={() => onNavigate(key)}
              data-tooltip={label}
              aria-current={view === key ? 'page' : undefined}
            >
              <Icon size={17} strokeWidth={1.7} />
              {!collapsed && <span>{label}</span>}
              {!collapsed && shortcut && <kbd>{shortcut}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </nav>

    {!collapsed && (
      <div className="sidebar-foot">
        <span className="sf-heart">ðŸ’œ</span>
        <span className="sf-text">ØªÙ‚Ø¯ÛŒÙ… Ø¨Ù‡ <em>M</em></span>
      </div>
    )}
  </aside>
}
