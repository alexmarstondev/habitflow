import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { Sheet } from '../components/ui/Sheet'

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

describe('Sheet', () => {
  it('renders as a modal dialog with an accessible name', () => {
    render(<Sheet open onClose={() => {}} title="برگه">محتوا</Sheet>)
    expect(screen.getByRole('dialog', { name: 'برگه' })).toBeInTheDocument()
  })

  it('closes on Escape and releases the scroll lock', async () => {
    const onClose = vi.fn()
    const { rerender, unmount } = render(<Sheet open onClose={onClose} title="برگه">x</Sheet>)
    expect(document.body.style.overflow).toBe('hidden')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(<Sheet open={false} onClose={onClose} title="برگه">x</Sheet>)
    unmount()
    expect(document.body.style.overflow).not.toBe('hidden')
  })

  it('closes from the close button and moves focus into the sheet on open', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Sheet open onClose={onClose} title="برگه">x</Sheet>)

    await waitFor(() => expect(document.activeElement).toHaveAttribute('role', 'dialog'))

    await user.click(screen.getByRole('button', { name: 'بستن' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes when the backdrop itself is pressed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { container } = render(<Sheet open onClose={onClose} title="برگه">x</Sheet>)
    const layer = container.querySelector('.zentra-sheet-layer') as HTMLElement
    await user.click(layer)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
