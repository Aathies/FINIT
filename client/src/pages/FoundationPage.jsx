import { Link } from 'react-router-dom'
import BackendStatus from '../components/common/BackendStatus.jsx'
import Card from '../components/common/Card.jsx'
import PageContainer from '../components/common/PageContainer.jsx'
import SectionHeading from '../components/common/SectionHeading.jsx'

function FoundationPage() {
  return (
    <PageContainer as="main" className="page-shell">
      <div className="mx-auto flex w-full max-w-4xl flex-col justify-center gap-8">
        <div>
          <p className="section-heading__eyebrow">FINIT / FOUNDATION</p>
          <SectionHeading
            as="h1"
            className="mb-0"
            description="The application foundation is ready. Product features will be introduced in later phases."
            title="Development foundation"
          />
        </div>

        {import.meta.env.DEV && (
          <Card
            description="Local API connectivity diagnostic"
            title="Backend connection"
            variant="elevated"
          >
            <BackendStatus />
          </Card>
        )}

        <nav aria-label="Foundation routes" className="flex flex-wrap gap-3">
          <Link className="button button--primary" to="/design-system">
            Explore design system
          </Link>
          <Link className="button button--secondary" to="/login">
            Login placeholder
          </Link>
          <Link className="button button--secondary" to="/signup">
            Sign-up placeholder
          </Link>
          <Link className="button button--secondary" to="/dashboard">
            Dashboard placeholder
          </Link>
        </nav>
      </div>
    </PageContainer>
  )
}

export default FoundationPage
