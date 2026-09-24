import type { TextareaHTMLAttributes } from 'react'
import './ZentraTextarea.css'

type ZentraTextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>

export function ZentraTextarea({ className = '', ...props }: ZentraTextareaProps) {
  return <textarea className={`zentra-textarea ${className}`.trim()} {...props} />
}
