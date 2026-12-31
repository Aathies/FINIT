import { useId } from 'react'

function Tooltip({ children, content }) {
  const tooltipId = useId()

  return (
    <span aria-describedby={tooltipId} className="tooltip" tabIndex={0}>
      {children}
      <span className="tooltip__content" id={tooltipId} role="tooltip">
        {content}
      </span>
    </span>
  )
}

export default Tooltip
