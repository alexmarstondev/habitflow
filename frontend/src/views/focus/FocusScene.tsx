import { Image as ImageIcon } from 'lucide-react'
import { SCENES, type SceneId } from './sceneRegistry'

/** The scene layer inside the timer card — `null` for «بدون صحنه». */
export function FocusSceneLayer({ id }: { id: SceneId }) {
  const art = SCENES.find((scene) => scene.id === id)?.art ?? null
  if (!art) return null
  return <div className="focus-scene" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
}

/**
 * Scene chooser in the focus actions bar: one summary row, a floating strip of
 * live thumbnails (the same SVGs, motion frozen), native <details> so it is
 * keyboard-operable without popover plumbing.
 */
export function ScenePicker({ scene, onPick }: { scene: SceneId; onPick: (id: SceneId) => void }) {
  return (
    <details className="scene-details">
      <summary className="btn scene-entry"><ImageIcon size={16} /><span>صحنه</span></summary>
      <div className="scene-strip" role="radiogroup" aria-label="صحنهٔ پس‌زمینهٔ تمرکز">
        {SCENES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={scene === s.id}
            className={`scene-thumb${scene === s.id ? ' is-active' : ''}`}
            onClick={() => onPick(s.id)}
          >
            <span className="scene-thumb-art" aria-hidden="true">
              {s.art
                ? <span className="scene-thumb-art-inner" dangerouslySetInnerHTML={{ __html: s.art }} />
                : <span className="scene-thumb-none">—</span>}
            </span>
            <span className="scene-thumb-label">{s.label}</span>
          </button>
        ))}
      </div>
    </details>
  )
}
