import { cn } from '../../utils/cn.js'

function Badge({ children, className, icon, variant = 'default', withDot = false }) {
  return (
    <span className={cn('badge', `badge--${variant}`, className)}>
      {withDot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {icon}
      {children}
    </span>
  )
}

export default Badge
