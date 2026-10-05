import { describe, expect, it, vi } from 'vitest'
import { useRef } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useFocusTrap } from '../lib/useFocusTrap'

function Harness({ onEscape }: { onEscape: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref, true, onEscape)
  return (
    <div ref={ref} tabIndex={-1}>
      <button>first</button>
      <button>middle</button>
      <button>last</button>
    </div>
  )
}

describe('useFocusTrap', () => {
  it('moves focus into the dialog when it opens', () => {
    render(<Harness onEscape={() => {}} />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'first' }))
  })

  it('falls back to the dialog itself when it has no focusable children', () => {
    function Empty() {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref, true, () => {})
      return <div ref={ref} tabIndex={-1} data-testid="dialog">hi</div>
    }
    render(<Empty />)
    expect(document.activeElement).toBe(screen.getByTestId('dialog'))
  })

  it('wraps Tab from the last focusable back to the first', async () => {
    const user = userEvent.setup()
    render(<Harness onEscape={() => {}} />)
    screen.getByRole('button', { name: 'last' }).focus()
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'first' }))
  })

  it('wraps Shift+Tab from the first focusable to the last', async () => {
    const user = userEvent.setup()
    render(<Harness onEscape={() => {}} />)
    screen.getByRole('button', { name: 'first' }).focus()
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'last' }))
  })

  it('keeps Tab inside the dialog when focus is on a middle item', async () => {
    const user = userEvent.setup()
    render(<Harness onEscape={() => {}} />)
    screen.getByRole('button', { name: 'middle' }).focus()
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'last' }))
  })

  it('calls onEscape on Escape', async () => {
    const onEscape = vi.fn()
    const user = userEvent.setup()
    render(<Harness onEscape={onEscape} />)
    await user.keyboard('{Escape}')
    expect(onEscape).toHaveBeenCalledTimes(1)
  })

  it('restores focus to the previously focused element on unmount', () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const { unmount } = render(<Harness onEscape={() => {}} />)
    screen.getByRole('button', { name: 'middle' }).focus()
    unmount()
    expect(document.activeElement).toBe(outside)
    outside.remove()
  })
})
