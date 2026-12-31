import { motion } from 'framer-motion'
import { cn } from '../../utils/cn.js'

const variantClasses = {
  default: '',
  elevated: 'card--elevated',
  interactive: 'card--interactive',
  glass: 'card--glass',
  highlighted: 'card--highlighted',
  spotlight: 'card--spotlight',
}

function Card({
  children,
  className,
  description,
  footer,
  header,
  onPointerMove,
  title,
  variant = 'default',
  ...props
}) {
  const isInteractive = variant === 'interactive'
  const hasBody = children !== undefined && children !== null && children !== false

  function handlePointerMove(event) {
    if (variant === 'spotlight') {
      const bounds = event.currentTarget.getBoundingClientRect()
      event.currentTarget.style.setProperty('--pointer-x', `${event.clientX - bounds.left}px`)
      event.currentTarget.style.setProperty('--pointer-y', `${event.clientY - bounds.top}px`)
    }
    onPointerMove?.(event)
  }

  return (
    <motion.article
      className={cn(
        'surface-card',
        variantClasses[variant] || '',
        className,
      )}
      onPointerMove={handlePointerMove}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      whileHover={isInteractive ? { y: -2 } : undefined}
      {...props}
    >
      {(header || title || description) && (
        <div className="card__header">
          {header || (
            <div>
              {title && <h3 className="m-0 text-card-title font-semibold">{title}</h3>}
              {description && (
                <p className="mt-1 text-small text-text-secondary">{description}</p>
              )}
            </div>
          )}
        </div>
      )}
      {hasBody && <div className="card__body">{children}</div>}
      {footer && <div className="card__footer">{footer}</div>}
    </motion.article>
  )
}

export default Card
