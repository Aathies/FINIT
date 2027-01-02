import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'

function BrandLockup({
  ariaLabel = 'FINIT home',
  className,
  markClassName,
  onClick,
  textClassName,
  to = '/',
}) {
  return (
    <Link
      aria-label={ariaLabel}
      className={className}
      onClick={onClick}
      to={to}
    >
      <span
        aria-hidden="true"
        className={`brand-lockup__mark ${markClassName || ''}`}
      >
        <Sparkles />
      </span>
      <span className={`brand-lockup__text ${textClassName || ''}`}>
        <strong>FINIT</strong>
      </span>
    </Link>
  )
}

export default BrandLockup
