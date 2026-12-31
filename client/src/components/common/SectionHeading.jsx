import { cn } from '../../utils/cn.js'

function SectionHeading({
  actions,
  as: Heading = 'h2',
  className,
  description,
  eyebrow,
  title,
}) {
  return (
    <div className={cn('section-heading', className)}>
      <div className="section-heading__copy">
        {eyebrow && <p className="section-heading__eyebrow">{eyebrow}</p>}
        <Heading className="section-heading__title">{title}</Heading>
        {description && <p className="section-heading__description">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export default SectionHeading
