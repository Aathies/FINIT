import { Inbox } from 'lucide-react'
import Card from './Card.jsx'

function EmptyState({
  action,
  description = 'Your plans will appear here when you add them.',
  icon,
  title = 'Nothing here yet',
}) {
  return (
    <Card className="empty-state">
      <span aria-hidden="true" className="state__icon">
        {icon || <Inbox />}
      </span>
      <h3 className="state__title">{title}</h3>
      <p className="state__description">{description}</p>
      {action}
    </Card>
  )
}

export default EmptyState
