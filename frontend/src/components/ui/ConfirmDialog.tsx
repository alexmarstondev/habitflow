import { useCallback, useRef, useState } from 'react'
import { Modal } from './Modal'
import { Button } from './Button'

export type ConfirmRequest = {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
}

/**
 * The one confirmation dialog.
 *
 * The app used `window.confirm(...)` in four places — an unstyled browser
 * modal that blocks automation and never matches the design system. This
 * resolves the same question through the canonical `Modal`, so call sites stay
 * linear: `if (!(await confirm({ title, message }))) return`.
 *
 * Render `dialog` once inside the component's JSX.
 */
export function useConfirm() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const resolver = useRef<((answer: boolean) => void) | null>(null)

  const confirm = useCallback((next: ConfirmRequest) => new Promise<boolean>((resolve) => {
    resolver.current?.(false)
    resolver.current = resolve
    setRequest(next)
  }), [])

  const settle = useCallback((answer: boolean) => {
    const resolve = resolver.current
    resolver.current = null
    setRequest(null)
    resolve?.(answer)
  }, [])

  const dialog = request
    ? <Modal open title={request.title} onClose={() => settle(false)}
      footer={<>
        <Button variant="ghost" onClick={() => settle(false)}>{request.cancelLabel ?? 'انصراف'}</Button>
        <Button variant={request.tone ?? 'primary'} onClick={() => settle(true)}>
          {request.confirmLabel ?? 'تایید'}
        </Button>
      </>}>
      <p>{request.message}</p>
    </Modal>
    : null

  return { confirm, dialog }
}
