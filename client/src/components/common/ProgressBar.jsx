import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '../../utils/cn.js'

function ProgressBar({
  className,
  label,
  max = 100,
  showValue = false,
  size = 'md',
  value = 0,
  variant = 'primary',
}) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100
  const safeValue = Number.isFinite(value) ? Math.min(Math.max(value, 0), safeMax) : 0
  const percent = Math.round((safeValue / safeMax) * 100)
  const shouldReduceMotion = useReducedMotion()

  return (
    <div className={cn('progress', `progress--${variant}`, `progress--${size}`, className)}>
      {showValue && (
        <div className="mb-2 flex items-center justify-between text-small">
          <span className="text-text-secondary">{label || 'Progress'}</span>
          <span className="mono text-text-primary">{percent}%</span>
        </div>
      )}
      <div
        aria-label={label || 'Progress'}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={percent}
        className="progress__track"
        role="progressbar"
      >
        <motion.div
          className="progress__fill"
          initial={false}
          animate={{ width: `${percent}%` }}
          transition={{
            duration: shouldReduceMotion ? 0 : 0.45,
            ease: [0.2, 0.8, 0.2, 1],
          }}
        />
      </div>
    </div>
  )
}

export default ProgressBar
