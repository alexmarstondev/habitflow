import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  loading?: boolean
  icon?: ReactNode
  block?: boolean
}

/** Canonical button. Variants map to the existing theme tokens only. */
export function Button({
  variant = 'secondary',
  loading = false,
  icon,
  block = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const variantClass = variant === 'secondary' ? '' : ` ${variant}`
  return <button
    type={type}
    className={`btn${variantClass}${block ? ' block' : ''}${loading ? ' is-loading' : ''} ${className}`.trim()}
    disabled={disabled || loading}
    aria-busy={loading || undefined}
    {...rest}
  >
    {loading ? <span className="btn-spinner" aria-hidden="true" /> : icon}
    {children}
  </button>
}
