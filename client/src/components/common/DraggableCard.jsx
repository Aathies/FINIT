import { motion, useReducedMotion, useSpring } from 'framer-motion'
import { springTransition } from '../../utils/motion.js'
import { cn } from '../../utils/cn.js'

function DraggableCard({
  children,
  className,
  label = 'Draggable sample card',
  onDragEnd,
}) {
  const reduceMotion = useReducedMotion()
  const x = useSpring(0, springTransition)

  function handleKeyDown(event) {
    if (reduceMotion) {
      return
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const delta = event.key === 'ArrowLeft' ? -12 : 12
      x.set(Math.max(-48, Math.min(48, x.get() + delta)))
    } else if (event.key === 'Home') {
      event.preventDefault()
      x.set(0)
    }
  }

  function handleDragEnd(event, info) {
    x.set(0)
    onDragEnd?.(event, info)
  }

  return (
    <motion.div
      aria-label={
        reduceMotion
          ? `${label}. Motion is reduced, so this preview is stationary.`
          : `${label}. Drag horizontally or use the arrow keys; press Home to reset.`
      }
      aria-roledescription={reduceMotion ? undefined : 'draggable card'}
      className={cn('drag-card', className)}
      drag={reduceMotion ? false : 'x'}
      dragConstraints={{ left: -48, right: 48 }}
      dragElastic={0.12}
      dragMomentum={false}
      dragSnapToOrigin
      onDragEnd={handleDragEnd}
      onKeyDown={handleKeyDown}
      role="group"
      style={{ x }}
      tabIndex={reduceMotion ? undefined : 0}
    >
      {children}
    </motion.div>
  )
}

export default DraggableCard
