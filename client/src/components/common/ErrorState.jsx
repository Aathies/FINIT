import { CircleAlert } from 'lucide-react'
import Card from './Card.jsx'

function ErrorState({
  action,
  description = 'Please try again. If the problem continues, try again later.',
  icon,
  title = 'Something went wrong',
}) {
  return (
    <Card className="error-state">
      <span aria-hidden="true" className="state__icon">
        {icon || <CircleAlert />}
      </span>
      <h3 className="state__title">{title}</h3>
      <p className="state__description">{description}</p>
      {action}
    </Card>
  )
}

export default ErrorState
