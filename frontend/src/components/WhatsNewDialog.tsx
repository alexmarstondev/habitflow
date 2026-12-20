import { CheckSquare, ListChecks, Palette, Salad, Timer, Trophy } from 'lucide-react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import type { WhatsNewIcon, WhatsNewRelease } from '../lib/whatsNew'
import './WhatsNewDialog.css'

/**
 * The "what's new" dialog: one release, its real highlights, one dismissal.
 *
 * Deliberately plain — a list, a footnote about alpha, and a single primary
 * action. The data comes from `lib/whatsNew.ts` (shipped features only), so
 * this component can never drift into advertising something that does not
 * exist yet. App owns when it opens; the dialog only reports the dismissal.
 */
const ICONS: Record<WhatsNewIcon, typeof ListChecks> = {
  habit: ListChecks,
  focus: Timer,
  checklist: CheckSquare,
  progress: Trophy,
  themes: Palette,
  nutrition: Salad,
}

export function WhatsNewDialog({ release, onDismiss }: { release: WhatsNewRelease; onDismiss: () => void }) {
  return (
    <Modal open onClose={onDismiss} className="wide whats-new" title={`چه خبر در ${release.version}؟`}>
      <span className="whats-new__badge">{release.label}</span>
      <ul className="whats-new__list">
        {release.items.map((item) => {
          const Icon = ICONS[item.icon]
          return (
            <li key={item.title} className="whats-new__item">
              <span className="whats-new__icon" aria-hidden="true"><Icon size={16} /></span>
              <div className="whats-new__copy">
                <b>{item.title}</b>
                <p>{item.body}</p>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="whats-new__note">{release.note}</p>
      <div className="whats-new__actions">
        <Button variant="primary" onClick={onDismiss}>متوجه شدم</Button>
      </div>
    </Modal>
  )
}
