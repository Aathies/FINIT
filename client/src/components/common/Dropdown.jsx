import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import Button from './Button.jsx'

function Dropdown({ items, label = 'More options' }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const menuId = useId()

  function focusFirstItem() {
    menuRef.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus()
  }

  useEffect(() => {
    if (!open) {
      return undefined
    }

    const focusFrame = requestAnimationFrame(focusFirstItem)

    function closeOnOutsidePointer(event) {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }

    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      cancelAnimationFrame(focusFrame)
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  function handleMenuKeyDown(event) {
    const menuItems = Array.from(
      menuRef.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') || [],
    )
    const currentIndex = menuItems.indexOf(document.activeElement)
    let nextIndex

    if (event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % menuItems.length
    } else if (event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + menuItems.length) % menuItems.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = menuItems.length - 1
    }

    if (nextIndex !== undefined && menuItems.length > 0) {
      event.preventDefault()
      menuItems[nextIndex].focus()
    }
  }

  function handleSelect(item) {
    item.onSelect?.()
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div className="dropdown" ref={rootRef}>
      <Button
        aria-controls={menuId}
        aria-expanded={open}
        aria-haspopup="menu"
        icon={<ChevronDown />}
        iconPosition="end"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        ref={triggerRef}
        variant="secondary"
      >
        {label}
      </Button>
      {open && (
        <div
          className="dropdown__menu"
          id={menuId}
          onKeyDown={handleMenuKeyDown}
          ref={menuRef}
          role="menu"
        >
          {items.map((item) => (
            <button
              className="dropdown__item"
              disabled={item.disabled}
              key={item.label}
              onClick={() => handleSelect(item)}
              role="menuitem"
              type="button"
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default Dropdown
