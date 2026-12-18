import rainSvg from './scenes/rain.svg?raw'
import academiaSvg from './scenes/academia.svg?raw'
import nightSvg from './scenes/night.svg?raw'
import forestSvg from './scenes/forest.svg?raw'
import minimalSvg from './scenes/minimal.svg?raw'
import futureSvg from './scenes/future.svg?raw'

/**
 * Focus environment registry (unified brief section C): the timer sits inside
 * a place, not on a flat panel. Each scene is hand-authored inline SVG — the
 * same approach as `components/Hero/WelcomeArt.tsx` (no network request, no
 * layout shift, sharp at any DPR) and the repo's documented art direction of
 * illustration contained to one section rather than a full-page backdrop.
 *
 * `.svg` files are outside the designSystem hex scan (glob is ts/tsx/css), so
 * the artwork owns its palette while every layout/scrim rule in FocusPage.css
 * stays token-only. Animations inside each scene are CSS-only and die under
 * the global reduced-motion kill-switch in motion.css.
 *
 * Kept out of FocusScene.tsx so that file stays component-only for fast refresh.
 */

export const SCENE_STORAGE_KEY = 'zentra-focus-scene-v1'

export type SceneId = 'rain' | 'academia' | 'night' | 'forest' | 'minimal' | 'future' | 'none'

export const SCENES: { id: SceneId; label: string; art: string | null }[] = [
  { id: 'rain', label: 'کتابخانهٔ بارانی', art: rainSvg },
  { id: 'academia', label: 'آکادمیک تاریک', art: academiaSvg },
  { id: 'night', label: 'میز کار شبانه', art: nightSvg },
  { id: 'forest', label: 'کلبهٔ جنگل', art: forestSvg },
  { id: 'minimal', label: 'اتاق تاریک', art: minimalSvg },
  { id: 'future', label: 'فضای کار آینده', art: futureSvg },
  { id: 'none', label: 'بدون صحنه', art: null },
]

const SCENE_IDS = new Set(SCENES.map((scene) => scene.id))

/** Stored choice, else the rainy-library default the reference shows. */
export function readStoredScene(): SceneId {
  try {
    const raw = window.localStorage.getItem(SCENE_STORAGE_KEY)
    if (raw && SCENE_IDS.has(raw as SceneId)) return raw as SceneId
  } catch { /* storage can throw in private mode; the default is fine */ }
  return 'rain'
}

export function storeScene(id: SceneId): void {
  try { window.localStorage.setItem(SCENE_STORAGE_KEY, id) } catch { /* non-fatal */ }
}
