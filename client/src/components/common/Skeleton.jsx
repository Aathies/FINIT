import { cn } from '../../utils/cn.js'

function Skeleton({
  className,
  height = '1rem',
  shape = 'rect',
  style,
  width = '100%',
  ...props
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'skeleton',
        shape === 'circle' && 'rounded-full',
        shape === 'text' && 'rounded-md',
        className,
      )}
      style={{ height, width, ...style }}
      {...props}
    />
  )
}

export default Skeleton
