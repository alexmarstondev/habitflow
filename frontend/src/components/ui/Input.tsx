import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  icon?: ReactNode
}

export function Input({ label, hint, error, icon, className = '', id, ...rest }: InputProps) {
  const generated = useId()
  const inputId = id ?? generated
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined
  return <div className={`field${error ? ' has-error' : ''} ${className}`.trim()}>
    {label && <label className="field-label" htmlFor={inputId}>{label}</label>}
    <div className="field-control">
      {icon && <span className="field-icon" aria-hidden="true">{icon}</span>}
      <input
        id={inputId}
        className="field-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
    </div>
    {error ? <small className="field-error" id={`${inputId}-error`}>{error}</small>
      : hint ? <small className="field-hint" id={`${inputId}-hint`}>{hint}</small> : null}
  </div>
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode; error?: ReactNode }

export function TextArea({ label, error, className = '', id, ...rest }: TextAreaProps) {
  const generated = useId()
  const inputId = id ?? generated
  return <div className={`field${error ? ' has-error' : ''} ${className}`.trim()}>
    {label && <label className="field-label" htmlFor={inputId}>{label}</label>}
    <textarea id={inputId} className="field-input" aria-invalid={error ? true : undefined} {...rest} />
    {error && <small className="field-error">{error}</small>}
  </div>
}
