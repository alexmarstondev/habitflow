import type { ButtonHTMLAttributes, ReactNode } from 'react'

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Required: icon-only controls must still expose an accessible name. */
  label: string
  tone?: 'default' | 'accent' | 'danger'
  children: ReactNode
}

/** Icon-only button. `label` is mandatory so it is never unlabelled. */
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
