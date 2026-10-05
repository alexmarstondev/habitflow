import { forwardRef, type ButtonHTMLAttributes } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'destructive'

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
}

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'primary',
  secondary: 'secondary',
  tertiary: 'tertiary',
  ghost: 'ghost',
  destructive: 'danger',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, className = '', ...props },
  ref,
) {
  const variantClass = variant ? ` ${variantClasses[variant]}` : ''
  return <button ref={ref} className={`btn${variantClass}${className ? ` ${className}` : ''}`} {...props} />
})
