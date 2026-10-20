import art from './empty-search.svg?raw'

/**
 * Decorative empty-search mark. Inline so `currentColor` follows the active
 * theme; the parent sets the colour. No text is baked into the artwork.
 */
export function EmptySearchArt({ className = '' }: { className?: string }) {
  return (
    <span
      className={`empty-search-art ${className}`.trim()}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: art }}
    />
  )
}
