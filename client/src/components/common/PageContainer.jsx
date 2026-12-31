import { cn } from '../../utils/cn.js'

function PageContainer({ as: Element = 'div', children, className, ...props }) {
  return (
    <Element className={cn('page-container', className)} {...props}>
      {children}
    </Element>
  )
}

export default PageContainer
