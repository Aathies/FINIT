import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion'
import { springTransition } from '../../utils/motion.js'
import Button from './Button.jsx'

function MagneticButton(props) {
  const reduceMotion = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const springX = useSpring(x, springTransition)
  const springY = useSpring(y, springTransition)

  function handlePointerMove(event) {
    if (reduceMotion || event.pointerType !== 'mouse') {
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    x.set((event.clientX - bounds.left - bounds.width / 2) * 0.12)
    y.set((event.clientY - bounds.top - bounds.height / 2) * 0.12)
  }

  function resetPosition() {
    x.set(0)
    y.set(0)
  }

  return (
    <motion.span
      className="inline-flex"
      onPointerLeave={resetPosition}
      onPointerMove={handlePointerMove}
      style={{ x: springX, y: springY }}
    >
      <Button {...props} />
    </motion.span>
  )
}

export default MagneticButton
