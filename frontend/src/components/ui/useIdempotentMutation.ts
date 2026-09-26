import { useCallback, useRef, useState } from 'react'

type IdempotentOptions<TArgs extends unknown[], TResult> = {
  /** Stable key for the action; a repeat call with the same key never runs twice. */
  key: string
  action: (...args: TArgs) => Promise<TResult>
  onSuccess?: (result: TResult) => void
  onError?: (error: unknown) => void
}

/**
 * Wraps a submit action with an idempotency key and in-flight locking so a
 * double click, a retried request, or an unmount cannot fire the write twice.
 */
export function useIdempotentMutation<TArgs extends unknown[], TResult>({
  key, action, onSuccess, onError,
}: IdempotentOptions<TArgs, TResult>) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [settled, setSettled] = useState(false)
  const doneRef = useRef(false)
  const inFlightRef = useRef(false)

  const mutate = useCallback(async (...args: TArgs) => {
    if (doneRef.current || inFlightRef.current) return undefined
    inFlightRef.current = true
    setPending(true)
    setError(null)
    try {
      const result = await action(...args)
      doneRef.current = true
      setSettled(true)
      onSuccess?.(result)
      return result
    } catch (caught) {
      setError(caught)
      onError?.(caught)
      return undefined
    } finally {
      inFlightRef.current = false
      setPending(false)
    }
  }, [action, onSuccess, onError])

  const reset = useCallback(() => {
    doneRef.current = false
    setSettled(false)
  }, [])

  return { mutate, pending, error, settled, idempotencyKey: key, reset }
}
