/**
 * Zentra brand mark.
 *
 * The former wolf-face raster mark was a decorative mascot, which Section 7
 * explicitly forbids next to the wordmark. The shell now renders a typographic
 * monogram built from theme tokens, so it adapts to every theme. The original
 * asset is still used for the PWA icon/manifest (public/), not in the UI.
 */
export function BrandMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      className={`brand-mark ${className}`.trim()}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.52) }}
      aria-hidden="true"
    >
      Z
    </span>
  )
}
