import logoUrl from '../assets/brand/zentra-logo.png'

/**
 * Zentra brand mark.
 *
 * Reuse the product's official mark anywhere the brand icon appears.
 */
export function BrandMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      className={`brand-mark ${className}`.trim()}
      src={logoUrl}
      alt=""
      style={{
        display: 'block',
        width: size,
        height: size,
        objectFit: 'contain',
        background: 'transparent',
        border: 0,
        borderRadius: 0,
        boxShadow: 'none',
      }}
      aria-hidden="true"
    />
  )
}
