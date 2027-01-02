import { useEffect, useId, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from 'lucide-react'
import { modalOverlay, modalPanel } from '../../utils/motion.js'
import Button from './Button.jsx'

function Modal({ children, description, footer, onClose, open, title }) {
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const onCloseRef = useRef(onClose)
  const titleId = useId()
  const descriptionId = useId()
  const shouldReduceMotion = useReducedMotion()
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) {
      return undefined
    }

    const previouslyFocused = document.activeElement
    closeButtonRef.current?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const focusable = Array.from(
        dialogRef.current?.querySelectorAll(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ) || [],
      )
      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (!first || !last) {
        event.preventDefault()
        dialogRef.current?.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus()
      }
    }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          animate="visible"
          className="modal-backdrop"
          exit={shouldReduceMotion ? undefined : 'exit'}
          initial={shouldReduceMotion ? false : 'hidden'}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              onClose()
            }
          }}
          variants={shouldReduceMotion ? undefined : modalOverlay}
        >
          <motion.section
            aria-describedby={description ? descriptionId : undefined}
            aria-labelledby={titleId}
            aria-modal="true"
            className="modal"
            initial={shouldReduceMotion ? false : 'hidden'}
            animate="visible"
            exit={shouldReduceMotion ? undefined : 'exit'}
            ref={dialogRef}
            role="dialog"
            tabIndex={-1}
            variants={shouldReduceMotion ? undefined : modalPanel}
          >
            <header className="modal__header">
              <div>
                <h2 className="m-0 text-card-title font-semibold" id={titleId}>
                  {title}
                </h2>
                {description && (
                  <p className="mt-1 text-small text-text-secondary" id={descriptionId}>
                    {description}
                  </p>
                )}
              </div>
              <Button
                aria-label="Close dialog"
                className="shrink-0"
                icon={<X />}
                onClick={onClose}
                ref={closeButtonRef}
                size="icon"
                variant="ghost"
              />
            </header>
            <div className="modal__body">{children}</div>
            {footer && <footer className="modal__footer">{footer}</footer>}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default Modal
