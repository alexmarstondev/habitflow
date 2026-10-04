import { useCallback, useEffect, useRef, useState } from 'react'

export type ToastTone = 'ok' | 'error' | 'info'

/**
 * Canonical toast behaviour.
 *
 * Views used to copy `const [toast, setToast] = useState('')` plus a
 * `window.setTimeout(() => setToast(''), ms)` per call site: each site ended up
 * owning its own timers, so a new toast could be wiped by an older pending one.
 * The timer lives here instead, next to the `Toast` component that renders it.
 *
 * Render `{message && <Toast message={message} tone={tone} onDismiss={dismiss} />}`.
 */
export function useToast(defaultMs = 3500) {
  const [message, setMessage] = useState('')
  const [tone, setTone] = useState<ToastTone>('info')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setMessage('')
  }, [])

  const showToast = useCallback((text: string, ms?: number, nextTone: ToastTone = 'info') => {
    window.clearTimeout(timer.current)
    setTone(nextTone)
    setMessage(text)
    timer.current = window.setTimeout(() => setMessage(''), ms ?? defaultMs)
  }, [defaultMs])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return { message, tone, showToast, dismiss }
}
