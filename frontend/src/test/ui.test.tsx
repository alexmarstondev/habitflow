import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { IconButton } from '../components/ui/IconButton'
import { ProgressBar } from '../components/ui/ProgressBar'
import { ProgressRing } from '../components/ui/ProgressRing'
import { Select } from '../components/ui/Select'
import { Switch } from '../components/ui/Switch'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { TextArea } from '../components/ui/Input'
import { useConfirm } from '../components/ui/ConfirmDialog'
import { updateWithViewTransition } from '../lib/viewTransition'

describe('Button', () => {
  it('shows a loading state and blocks double submits', async () => {
    const user = userEvent.setup()
    let calls = 0
    function Harness() {
      const [pending, setPending] = useState(false)
      return <Button
        loading={pending}
        onClick={() => {
          calls += 1
          setPending(true)
        }}
      >ثبت</Button>
    }
    render(<Harness />)
    const button = screen.getByRole('button', { name: 'ثبت' })
    await user.click(button)
    await waitFor(() => expect(button).toBeDisabled())
    expect(calls).toBe(1)
  })
})

describe('IconButton', () => {
  it('always exposes an accessible name', () => {
    render(<IconButton label="حذف"><span aria-hidden="true">×</span></IconButton>)
    expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument()
  })
})

describe('TextArea', () => {
  it('connects its hint and errors to the control without dropping external descriptions', () => {
    const { rerender } = render(
      <TextArea label="یادداشت" hint="اختیاری" aria-describedby="form-help" />,
    )
    const control = screen.getByLabelText('یادداشت')
    const hintDescription = control.getAttribute('aria-describedby') ?? ''
    expect(hintDescription).toContain('form-help')
    expect(hintDescription).toContain('-hint')

    rerender(<TextArea label="یادداشت" hint="اختیاری" error="این فیلد لازم است" />)
    expect(control).toHaveAttribute('aria-invalid', 'true')
    expect(control).toHaveAttribute('aria-describedby', expect.stringContaining('-error'))
    expect(control).toHaveAccessibleDescription('این فیلد لازم است')
  })
})

describe('View transitions', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-motion')
    Reflect.deleteProperty(document, 'startViewTransition')
  })

  it('updates synchronously inside the native transition', () => {
    const startViewTransition = vi.fn((update: () => void) => {
      update()
      return { finished: Promise.resolve() }
    })
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: startViewTransition,
    })
    const update = vi.fn()

    updateWithViewTransition(update)

    expect(startViewTransition).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
  })

  it('skips the transition when reduced motion is requested', () => {
    document.documentElement.dataset.motion = 'reduced'
    const startViewTransition = vi.fn()
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: startViewTransition,
    })
    const update = vi.fn()

    updateWithViewTransition(update)

    expect(startViewTransition).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledOnce()
  })

  it('scopes the named stacking context to the running transition', async () => {
    let resolveFinished: () => void = () => undefined
    const finished = new Promise<void>((resolve) => { resolveFinished = resolve })
    const startViewTransition = vi.fn((update: () => void) => {
      update()
      return { finished }
    })
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: startViewTransition,
    })
    const root = document.documentElement

    updateWithViewTransition(vi.fn())
    expect(startViewTransition).toHaveBeenCalledOnce()
    expect(root.classList.contains('is-view-transitioning')).toBe(true)

    resolveFinished()
    await finished
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(root.classList.contains('is-view-transitioning')).toBe(false)
  })
})

describe('Progress primitives', () => {
  it('clamps out-of-range values instead of overflowing', () => {
    const { rerender } = render(<ProgressBar value={140} label="پیشرفت" />)
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '100')
    rerender(<ProgressBar value={-20} label="پیشرفت" />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })

  it('clamps the ring value and labels it', () => {
    render(<ProgressRing value={-5} label="تمرکز" />)
    const ring = screen.getByRole('img')
    expect(ring).toHaveAttribute('aria-label', expect.stringContaining('0%') as unknown as string)
  })
})

describe('Select', () => {
  const options = [
    { value: 'a', label: 'الف' },
    { value: 'b', label: 'ب', disabled: true },
    { value: 'c', label: 'ج' },
  ]

  it('is a custom listbox, not a native select', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [value, setValue] = useState('a')
      return <Select aria-label="دسته" value={value} options={options} onChange={setValue} />
    }
    render(<Harness />)
    expect(document.querySelector('select')).toBeNull()
    const trigger = screen.getByRole('combobox')
    await user.click(trigger)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'ج' }))
    expect(trigger).toHaveTextContent('ج')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('supports keyboard selection', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Select aria-label="دسته" value="a" options={options} onChange={onChange} />)
    const trigger = screen.getByRole('combobox')
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith('c')
  })
})

describe('Switch', () => {
  it('exposes role=switch with the correct state and toggles', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [on, setOn] = useState(false)
      return <Switch label="کاهش انیمیشن" checked={on} onChange={setOn} />
    }
    render(<Harness />)
    const control = screen.getByRole('switch', { name: 'کاهش انیمیشن' })
    expect(control).toHaveAttribute('aria-checked', 'false')
    await user.click(control)
    expect(control).toHaveAttribute('aria-checked', 'true')
  })
})

describe('SegmentedControl', () => {
  it('marks exactly one tab as selected', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [value, setValue] = useState('month')
      return <SegmentedControl label="بازه" value={value} onChange={setValue}
        options={[{ value: 'month', label: 'ماه' }, { value: 'year', label: 'سال' }]} />
    }
    render(<Harness />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.filter((tab) => tab.getAttribute('aria-selected') === 'true')).toHaveLength(1)
    await user.click(screen.getByRole('tab', { name: 'سال' }))
    expect(screen.getByRole('tab', { name: 'سال' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('useConfirm', () => {
  function Harness({ onAnswer }: { onAnswer: (value: boolean) => void }) {
    const { confirm, dialog } = useConfirm()
    return <>
      <button onClick={() => { void confirm({ title: 'حذف مورد', message: 'برای همیشه حذف شود؟', confirmLabel: 'حذف کن' }).then(onAnswer) }}>ask</button>
      {dialog}
    </>
  }

  it('resolves true from the confirm action and closes the dialog', async () => {
    const user = userEvent.setup()
    let answer: boolean | null = null
    render(<Harness onAnswer={(value) => { answer = value }} />)

    await user.click(screen.getByRole('button', { name: 'ask' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'حذف کن' }))
    await waitFor(() => expect(answer).toBe(true))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('resolves false when the dialog is dismissed with Escape', async () => {
    const user = userEvent.setup()
    let answer: boolean | null = null
    render(<Harness onAnswer={(value) => { answer = value }} />)

    await user.click(screen.getByRole('button', { name: 'ask' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(answer).toBe(false))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
