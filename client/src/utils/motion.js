const easeOut = [0.22, 1, 0.36, 1]

export const springTransition = {
  type: 'spring',
  stiffness: 360,
  damping: 30,
  mass: 0.75,
}

export const fadeIn = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.32, ease: easeOut } },
}

export const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.38, ease: easeOut } },
}

export const fadeDown = {
  hidden: { opacity: 0, y: -12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.34, ease: easeOut } },
}

export const scaleIn = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { ...springTransition, stiffness: 260 },
  },
}

export const staggerChildren = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.07,
      delayChildren: 0.04,
    },
  },
}

export const pageTransition = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.24, ease: easeOut } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } },
}

export const modalOverlay = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18 } },
  exit: { opacity: 0, transition: { duration: 0.14 } },
}

export const modalPanel = {
  hidden: { opacity: 0, y: 10, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { ...springTransition, stiffness: 300 },
  },
  exit: { opacity: 0, y: 6, scale: 0.99, transition: { duration: 0.12 } },
}

export const hoverLift = {
  rest: { y: 0 },
  hover: { y: -3, transition: { duration: 0.18, ease: easeOut } },
}

export const buttonPress = {
  rest: { scale: 1 },
  pressed: { scale: 0.975, transition: springTransition },
}
