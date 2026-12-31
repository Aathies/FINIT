import { useState } from 'react'
import { cn } from '../../utils/cn.js'

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function Avatar({ alt, className, name = 'TaskPilot user', size = 'md', src }) {
  const [imageFailed, setImageFailed] = useState(false)
  const accessibleName = alt || name

  return (
    <span
      aria-label={accessibleName}
      className={cn(
        'avatar',
        size === 'sm' && 'avatar--sm',
        size === 'lg' && 'avatar--lg',
        className,
      )}
      role="img"
    >
      {src && !imageFailed ? (
        <img alt="" onError={() => setImageFailed(true)} src={src} />
      ) : (
        getInitials(name) || 'T'
      )}
    </span>
  )
}

export default Avatar
