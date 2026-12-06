import logoBase from '../assets/brand/zentra-logo-base.png'
import logoAccent from '../assets/brand/zentra-logo-accent.png'

/**
 * Zentra brand mark.
 *
 * Reuse the product's official mark anywhere the brand icon appears.
 * The mark is two layers: the static artwork, plus its red swoosh painted
 * with the active theme's --accent (see frontend/scripts/split_brand.py),
 * so the brand colour follows the theme instead of staying red.
 */
export function BrandMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      className={`brand-mark ${className}`.trim()}
      style={{ position: 'relative', display: 'block', width: size, height: size, background: 'transparent', border: 0, borderRadius: 0, boxShadow: 'none' }}
      aria-hidden="true"
    >
      <span
        className="brand-mark__accent"
        style={{
          position: 'absolute',
          inset: 0,
          background: 'var(--accent)',
          WebkitMaskImage: `url(${logoAccent})`,
          maskImage: `url(${logoAccent})`,
          WebkitMaskSize: 'contain',
          maskSize: 'contain',
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
          WebkitMaskPosition: 'center',
          maskPosition: 'center',
        }}
      />
      <img
        src={logoBase}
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
      />
    </span>
  )
}
