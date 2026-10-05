import { useRef, type MouseEvent } from 'react'
import { useMediaQuery } from '../lib/useMediaQuery'
import { Button, type ButtonProps } from './Button'

type MagneticButtonProps = ButtonProps & {
  strength?: number
}

/**
 * Button that subtly follows the cursor on fine pointers (desktop) for a
 * premium, physical feel. Disabled on touch devices and when the user has
 * reduced-motion enabled. The transform is layered on top of the .btn
 * press/hover system defined in motion.css.
 */
export function MagneticButton({ strength = 0.18, onMouseMove, onMouseLeave, ...props }: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement>(null)
  const finePointer = useMediaQuery('(pointer: fine)')

  function onMove(event: MouseEvent<HTMLButtonElement>) {
    if (!ref.current || !finePointer) return
    if (document.documentElement.dataset.motion === 'reduced') return
    const rect = ref.current.getBoundingClientRect()
    const x = event.clientX - (rect.left + rect.width / 2)
    const y = event.clientY - (rect.top + rect.height / 2)
    ref.current.style.transform = `translate(${x * strength}px, ${y * strength}px)`
  }

  function onLeave() {
    if (ref.current) ref.current.style.transform = ''
  }

  return (
    <Button
      ref={ref}
      onMouseMove={(event) => {
        onMouseMove?.(event)
        onMove(event)
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event)
        onLeave()
      }}
      {...props}
    >
      {props.children}
    </Button>
  )
}
