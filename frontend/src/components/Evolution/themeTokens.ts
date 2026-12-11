import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'

/**
 * Theme tokens, read at runtime so the3D world follows the active theme
 * (and the design-system rule that new code carries no hardcoded colour —
 * these values come from `themes.css`, never from source literals).
 */
const TOKEN_NAMES = [
  '--bg', '--surface', '--surface-2', '--line', '--muted',
  '--accent', '--accent-bright', '--success',
] as const

export type ThemeTokens = Record<(typeof TOKEN_NAMES)[number], string>

function readTokens(): ThemeTokens {
  const computed = getComputedStyle(document.documentElement)
  const tokens = {} as ThemeTokens
  for (const name of TOKEN_NAMES) tokens[name] = computed.getPropertyValue(name).trim()
  return tokens
}

/** Re-reads the tokens whenever the theme (or motion mode) switches. */
export function useThemeTokens(): ThemeTokens {
  const [tokens, setTokens] = useState<ThemeTokens>(readTokens)
  useEffect(() => {
    const observer = new MutationObserver(() => setTokens(readTokens()))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class', 'data-motion'],
    })
    return () => observer.disconnect()
  }, [])
  return tokens
}

/** A token value → THREE colour; `0` (black) when the token is missing. */
export function tokenColor(value: string, fallback: number = 0): THREE.Color {
  return value ? new THREE.Color(value) : new THREE.Color(fallback)
}

/** Memoised set of the colours the scene needs, rebuilt only on theme change. */
export function useSceneColors(): Record<'ground' | 'fog' | 'stone' | 'accent' | 'accentBright' | 'success', THREE.Color> {
  const tokens = useThemeTokens()
  return useMemo(() => ({
    ground: tokenColor(tokens['--surface-2']).multiplyScalar(0.5),
    fog: tokenColor(tokens['--bg']),
    stone: tokenColor(tokens['--line']),
    accent: tokenColor(tokens['--accent']),
    accentBright: tokenColor(tokens['--accent-bright']),
    success: tokenColor(tokens['--success']),
  }), [tokens])
}
