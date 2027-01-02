import { forwardRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '../../utils/cn.js'

const variantClasses = {
  primary: 'button--primary',
  secondary: 'button--secondary',
  outline: 'button--outline',
  ghost: 'button--ghost',
  destructive: 'button--destructive',
}

const sizeClasses = {
  sm: 'button--sm',
  md: '',
  lg: 'button--lg',
  icon: 'button--icon',
}

const Button = forwardRef(function Button(
  {
    children,
    className,
    disabled = false,
    icon,
    iconPosition = 'start',
    loading = false,
    onClick,
    ripple = false,
    size = 'md',
    type = 'button',
    variant = 'primary',
    ...props
  },
  ref,
) {
  const [rippleKey, setRippleKey] = useState(0)
  const isDisabled = disabled || loading
  const leadingIcon = loading ? (
    <LoaderCircle aria-hidden="true" className="button__spinner" />
  ) : iconPosition === 'start' ? (
    icon
  ) : null
  const trailingIcon =
    !loading && iconPosition === 'end' ? icon : null

  function handleClick(event) {
    if (ripple && !isDisabled) {
      setRippleKey((key) => key + 1)
    }
    onClick?.(event)
  }

  return (
    <button
      ref={ref}
      aria-busy={loading || undefined}
      className={cn(
        'button',
        variantClasses[variant] || variantClasses.primary,
        sizeClasses[size] ?? '',
        className,
      )}
      disabled={isDisabled}
      onClick={handleClick}
      type={type}
      {...props}
    >
      <span className="button__content">
        {leadingIcon && <span className="button__icon">{leadingIcon}</span>}
        {children}
        {trailingIcon && <span className="button__icon">{trailingIcon}</span>}
      </span>
      {ripple && rippleKey > 0 && (
        <span
          key={rippleKey}
          aria-hidden="true"
          className="button__ripple"
          style={{ left: '50%', top: '50%' }}
        />
      )}
    </button>
  )
})

export default Button
