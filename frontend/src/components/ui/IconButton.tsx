import type { ButtonHTMLAttributes, ReactNode } from 'react'

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * Accessible name for icon-only controls. Omit it when the button's own
   * content already carries the name (e.g. an avatar with initials) — then the
   * name comes from content, which also keeps WCAG 2.5.3 label-in-name intact.
   */
  label?: string
  tone?: 'default' | 'accent' | 'danger'
  children: ReactNode
}

/** Icon-only button. `label` is the usual way to name it; omit only when the content names it. */
export function IconButton({ label, tone = 'default', className = '', children, type = 'button', ...rest }: IconButtonProps) {
  const toneClass = tone === 'default' ? '' : ` ${tone === 'accent' ? 'accent-btn' : 'danger-btn'}`
  return <button
    type={type}
    className={`icon-btn${toneClass} ${className}`.trim()}
    aria-label={label}
    title={rest.title ?? label}
    {...rest}
  >
    {children}
  </button>
}
