import { useEffect, useState } from 'react'

/** Reactive media-query match, used for responsive layout decisions. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  )

  useEffect(() => {
    const mql = window.matchMedia(query)
    const handler = () => setMatches(mql.matches)
    handler()
    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [query])

  return matches
}

/** True on viewports wide enough for the desktop sidebar layout. */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 900px)')
}
