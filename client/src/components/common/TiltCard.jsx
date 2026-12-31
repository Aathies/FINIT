import { useMotionValue, useReducedMotion, useSpring, motion } from 'framer-motion'
import { springTransition } from '../../utils/motion.js'
import { cn } from '../../utils/cn.js'

function TiltCard({ children, className, maxTilt = 5 }) {
  const reduceMotion = useReducedMotion()
  const rotateX = useMotionValue(0)
  const rotateY = useMotionValue(0)
  const springX = useSpring(rotateX, springTransition)
  const springY = useSpring(rotateY, springTransition)

  function handlePointerMove(event) {
    if (reduceMotion || event.pointerType !== 'mouse') {
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    const offsetX = (event.clientX - bounds.left) / bounds.width - 0.5
    const offsetY = (event.clientY - bounds.top) / bounds.height - 0.5
    rotateX.set(-offsetY * maxTilt * 2)
    rotateY.set(offsetX * maxTilt * 2)
  }

  function resetTilt() {
    rotateX.set(0)
    rotateY.set(0)
  }

  return (
    <motion.div
      className={cn('tilt-card', className)}
      onPointerLeave={resetTilt}
      onPointerMove={handlePointerMove}
      style={{
        rotateX: springX,
        rotateY: springY,
        transformPerspective: 900,
      }}
    >
      {children}
    </motion.div>
  )
}

export default TiltCard
