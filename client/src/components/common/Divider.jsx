function Divider({ className = '', orientation = 'horizontal' }) {
  const isVertical = orientation === 'vertical'

  return (
    <hr
      aria-orientation={isVertical ? 'vertical' : undefined}
      className={`divider${isVertical ? ' divider--vertical' : ''} ${className}`.trim()}
      role="separator"
    />
  )
}

export default Divider
