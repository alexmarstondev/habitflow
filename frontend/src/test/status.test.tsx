import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Modal } from '../components/ui/Modal'
import { dragOffset } from '../lib/sheetGesture'

describe('EmptyState', () => {
  it('renders the copy as direct <b>/<p> children so the stylesheet applies', () => {
    const { container } = render(<EmptyState title="عنوان" description="توضیح" />)
    const root = container.firstElementChild
    expect(root).toHaveClass('empty-state')
    expect(root?.querySelector(':scope > b')).toHaveTextContent('عنوان')
    expect(root?.querySelector(':scope > p')).toHaveTextContent('توضیح')
    // The old markup wrapped copy in an unstyled div, which silently dropped
    // the `.empty-state p` rules. Guard against that regressing.
    expect(root?.querySelector('.empty-state-body')).toBeNull()
  })

  it('is announced as a status region', () => {
    render(<EmptyState title="عنوان" />)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('maps every variant to the class the stylesheet actually ships', () => {
    const cases = [
      ['default', 'empty-state'],
      ['illustrated', 'empty-state illustrated'],
      ['compact', 'empty-state compact'],
      ['inline', 'empty-state inline'],
      ['groups', 'empty-state groups-empty'],
      ['hero', 'empty-illustrated'],
    ] as const
    for (const [variant, expected] of cases) {
      const { container, unmount } = render(<EmptyState variant={variant} title="x" />)
      expect(container.firstElementChild?.className, `variant ${variant}`).toBe(expected)
      unmount()
    }
  })

  it('suppresses the default icon on the inline variant', () => {
    const { container } = render(<EmptyState variant="inline" title="x" />)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('renders the action after the copy, then trailing children', () => {
    render(
      <EmptyState title="عنوان" action={<button>عمل</button>}>
        <small>پیوست</small>
      </EmptyState>,
    )
    const root = screen.getByRole('status')
    expect(root.querySelector(':scope > button')).toHaveTextContent('عمل')
    expect(root.querySelector(':scope > small')).toHaveTextContent('پیوست')
  })
})

describe('ErrorState', () => {
  it('announces as an alert and shows the raw message verbatim', () => {
    render(<ErrorState title="دسترسی ناموفق" message="API error 500: boom" />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('API error 500: boom')
    expect(alert).toHaveTextContent('دسترسی ناموفق')
  })

  it('renders a default icon only when there is a title to anchor it', () => {
    const { container, unmount } = render(<ErrorState title="ناموفق" message="x" />)
    expect(container.querySelector('svg')).not.toBeNull()
    unmount()

    // A bare error string must render exactly as it did before the migration.
    const bare = render(<ErrorState message="x" />)
    expect(bare.container.querySelector('svg')).toBeNull()
  })
})

const grip = (container: HTMLElement) => container.querySelector('.modal-grabber') as HTMLElement
const panelOf = (container: HTMLElement) => container.querySelector('.modal-panel') as HTMLElement

function drag(container: HTMLElement, from: number, to: number) {
  // jsdom reports zero layout, so give the panel a real height for the
  // distance threshold to be evaluated against.
  Object.defineProperty(panelOf(container), 'offsetHeight', { configurable: true, value: 600 })
  const g = grip(container)
  fireEvent.pointerDown(g, { pointerId: 1, pointerType: 'touch', clientY: from })
  fireEvent.pointerMove(g, { pointerId: 1, pointerType: 'touch', clientY: to })
}

describe('Modal', () => {
  // This jsdom build has no matchMedia at all, so install one we control:
  // the dialog is a swipe-dismissable bottom sheet only below 720px.
  const originalMatchMedia = window.matchMedia
  let phone = true

  beforeEach(() => {
    phone = true
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: query.includes('min-width') ? !phone : false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as MediaQueryList),
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    })
  })

  it('is a dialog with an accessible name and announces modal', () => {
    render(<Modal open onClose={() => {}} title="برگه">محتوا</Modal>)
    const dialog = screen.getByRole('dialog', { name: 'برگه' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it('closes on Escape and releases the scroll lock', () => {
    const onClose = vi.fn()
    const { rerender, unmount } = render(<Modal open onClose={onClose} title="برگه">x</Modal>)
    expect(document.body.style.overflow).toBe('hidden')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(<Modal open={false} onClose={onClose} title="برگه">x</Modal>)
    unmount()
    expect(document.body.style.overflow).not.toBe('hidden')
  })

  it('moves focus into the dialog and closes from the close button', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Modal open onClose={onClose} title="برگه">x</Modal>)

    await waitFor(() => expect(document.activeElement).toHaveAttribute('role', 'dialog'))

    await user.click(screen.getByRole('button', { name: 'بستن' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes when the backdrop itself is pressed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { container } = render(<Modal open onClose={onClose} title="برگه">x</Modal>)
    await user.click(container.querySelector('.modal-backdrop') as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ignores a short drag — that is a scroll, not a dismiss', () => {
    const onClose = vi.fn()
    const { container } = render(<Modal open onClose={onClose} title="برگه">x</Modal>)
    drag(container, 0, 8)
    fireEvent.pointerUp(grip(container), { pointerId: 1, pointerType: 'touch', clientY: 8 })
    expect(onClose).not.toHaveBeenCalled()
    expect(panelOf(container)).not.toHaveClass('is-dismissing')
    vi.restoreAllMocks()
  })

  it('follows the finger and dismisses when dragged far enough', async () => {
    const onClose = vi.fn()
    const { container } = render(<Modal open onClose={onClose} title="برگه">x</Modal>)

    drag(container, 0, 400)
    // damped, not 1:1 — dragOffset(400) === 352.2, so the sheet reads as
    // "peel away" rather than "follow every pixel"
    const applied = panelOf(container).style.transform.match(/translateY\(([\d.]+)px\)/)
    expect(applied).not.toBeNull()
    expect(Number(applied?.[1])).toBeCloseTo(dragOffset(400), 5)

    fireEvent.pointerUp(grip(container), { pointerId: 1, pointerType: 'touch', clientY: 400 })
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 1500 })
  })

  it('ignores a mouse drag — those users get the close button', () => {
    const onClose = vi.fn()
    const { container } = render(<Modal open onClose={onClose} title="برگه">x</Modal>)
    const g = grip(container)
    fireEvent.pointerDown(g, { pointerId: 1, pointerType: 'mouse', clientY: 0 })
    fireEvent.pointerMove(g, { pointerId: 1, pointerType: 'mouse', clientY: 500 })
    fireEvent.pointerUp(g, { pointerId: 1, pointerType: 'mouse', clientY: 500 })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ignores a touch drag once the dialog is centred (>=720px)', () => {
    phone = false
    const onClose = vi.fn()
    const { container } = render(<Modal open onClose={onClose} title="برگه">x</Modal>)
    const g = grip(container)
    fireEvent.pointerDown(g, { pointerId: 1, pointerType: 'touch', clientY: 0 })
    fireEvent.pointerMove(g, { pointerId: 1, pointerType: 'touch', clientY: 500 })
    fireEvent.pointerUp(g, { pointerId: 1, pointerType: 'touch', clientY: 500 })
    expect(onClose).not.toHaveBeenCalled()
    expect(panelOf(container).style.transform).toBe('')
  })
})
