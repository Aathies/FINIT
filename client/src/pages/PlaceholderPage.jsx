import { Link } from 'react-router-dom'
import PageContainer from '../components/common/PageContainer.jsx'
import SectionHeading from '../components/common/SectionHeading.jsx'

function PlaceholderPage({ title, notFound = false }) {
  return (
    <PageContainer as="main" className="page-shell">
      <div className="mx-auto flex min-h-[70vh] w-full max-w-4xl flex-col justify-center gap-5">
        <p className="section-heading__eyebrow">FINIT / PRODUCTIVITY</p>
        <SectionHeading
          as="h1"
          className="mb-0"
          description={
            notFound
              ? 'This route does not exist.'
              : 'This route is a placeholder. No product feature is implemented here yet.'
          }
          title={title}
        />
        <Link className="button button--secondary w-fit" to="/">
          Return to foundation
        </Link>
      </div>
    </PageContainer>
  )
}

export default PlaceholderPage
