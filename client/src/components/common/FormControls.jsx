import { forwardRef, useId } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { cn } from '../../utils/cn.js'

function FieldFeedback({ error, helperText, id }) {
  if (error) {
    return (
      <p className="field__error" id={`${id}-error`}>
        {error}
      </p>
    )
  }

  if (helperText) {
    return (
      <p className="field__hint" id={`${id}-hint`}>
        {helperText}
      </p>
    )
  }

  return null
}

export const Input = forwardRef(function Input(
  {
    className,
    error,
    helperText,
    id,
    label,
    prefixIcon,
    suffixIcon,
    type = 'text',
    'aria-describedby': describedBy,
    ...props
  },
  ref,
) {
  const generatedId = useId()
  const inputId = id || generatedId
  const leadingIcon = prefixIcon || (type === 'search' ? <Search aria-hidden="true" /> : null)
  const feedbackId = error
    ? `${inputId}-error`
    : helperText
      ? `${inputId}-hint`
      : undefined
  const ariaDescribedBy = [describedBy, feedbackId].filter(Boolean).join(' ') || undefined

  return (
    <div className="field">
      {label && (
        <label className="field__label" htmlFor={inputId}>
          {label}
        </label>
      )}
      <div className="field__control-wrap">
        {leadingIcon && (
          <span aria-hidden="true" className="field__icon field__icon--start">
            {leadingIcon}
          </span>
        )}
        {suffixIcon && (
          <span aria-hidden="true" className="field__icon field__icon--end">
            {suffixIcon}
          </span>
        )}
        <input
          ref={ref}
          aria-describedby={ariaDescribedBy}
          aria-invalid={error ? true : undefined}
          className={cn(
            'field__input',
            leadingIcon && 'field__input--with-start',
            suffixIcon && 'field__input--with-end',
            className,
          )}
          id={inputId}
          type={type}
          {...props}
        />
      </div>
      <FieldFeedback error={error} helperText={helperText} id={inputId} />
    </div>
  )
})

export const Textarea = forwardRef(function Textarea(
  { className, error, helperText, id, label, 'aria-describedby': describedBy, ...props },
  ref,
) {
  const generatedId = useId()
  const inputId = id || generatedId
  const feedbackId = error
    ? `${inputId}-error`
    : helperText
      ? `${inputId}-hint`
      : undefined
  const ariaDescribedBy = [describedBy, feedbackId].filter(Boolean).join(' ') || undefined

  return (
    <div className="field">
      {label && (
        <label className="field__label" htmlFor={inputId}>
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        aria-describedby={ariaDescribedBy}
        aria-invalid={error ? true : undefined}
        className={cn('field__textarea', className)}
        id={inputId}
        {...props}
      />
      <FieldFeedback error={error} helperText={helperText} id={inputId} />
    </div>
  )
})

export function Select({
  children,
  className,
  error,
  helperText,
  id,
  label,
  options = [],
  placeholder = 'Select an option',
  'aria-describedby': describedBy,
  ...props
}) {
  const generatedId = useId()
  const selectId = id || generatedId
  const feedbackId = error
    ? `${selectId}-error`
    : helperText
      ? `${selectId}-hint`
      : undefined
  const ariaDescribedBy = [describedBy, feedbackId].filter(Boolean).join(' ') || undefined

  return (
    <div className="field">
      {label && (
        <label className="field__label" htmlFor={selectId}>
          {label}
        </label>
      )}
      <div className="field__select-wrap">
        <select
          aria-describedby={ariaDescribedBy}
          aria-invalid={error ? true : undefined}
          className={cn('field__select', className)}
          id={selectId}
          {...props}
        >
          <option value="">{placeholder}</option>
          {children ||
            options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
        </select>
        <ChevronDown aria-hidden="true" className="field__icon" />
      </div>
      <FieldFeedback error={error} helperText={helperText} id={selectId} />
    </div>
  )
}
