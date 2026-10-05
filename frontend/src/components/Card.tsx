import { createElement, type ComponentPropsWithoutRef, type ElementType } from 'react'

type CardVariant = 'default' | 'elevated' | 'glass'

type CardProps<T extends ElementType> = {
  as?: T
  variant?: CardVariant
} & ComponentPropsWithoutRef<T>

export function Card<T extends ElementType = 'div'>({
  as,
  variant = 'default',
  className = '',
  ...props
}: CardProps<T>) {
  const Element = as ?? 'div'
  const variantClass = variant === 'default' ? '' : ` ${variant}`
  return createElement(Element, {
    ...props,
    className: `card${variantClass}${className ? ` ${className}` : ''}`,
  })
}
