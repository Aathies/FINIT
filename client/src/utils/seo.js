const ROUTE_METADATA = {
  '/': {
    title: 'FINIT — Personal Goals and Productivity',
    description:
      'Turn personal goals into practical plans, track progress, and adjust your schedule as life changes with FINIT.',
  },
  '/foundation': {
    title: 'FINIT — Product Foundation',
    description: 'Learn about the FINIT TaskPilot product foundation.',
  },
  '/login': {
    title: 'Sign in | FINIT',
    description: 'Sign in to manage your FINIT goals and tasks.',
  },
  '/signup': {
    title: 'Create your account | FINIT',
    description: 'Create a FINIT account to plan goals and track progress.',
  },
  '/forgot-password': {
    title: 'Reset your password | FINIT',
    description: 'Request a secure password reset for your FINIT account.',
  },
  '/verify-email': {
    title: 'Verify your email | FINIT',
    description: 'Verify the email address associated with your FINIT account.',
  },
  '/design-system': {
    title: 'FINIT — Design System',
    description: 'Preview the FINIT interface components and design tokens.',
  },
  '/dashboard': {
    title: 'Dashboard | FINIT',
    description: 'Review your FINIT goals, tasks, and progress.',
  },
  '/goals': {
    title: 'Goals | FINIT',
    description: 'Manage your FINIT goals and track progress.',
  },
  '/tasks': {
    title: 'Tasks | FINIT',
    description: 'Review and manage your FINIT tasks.',
  },
}

export function getRouteMetadata(pathname) {
  const page =
    ROUTE_METADATA[pathname] ||
    (/^\/goals\/[^/]+$/.test(pathname)
      ? {
          title: 'Goal details | FINIT',
          description: 'View the tasks and progress for your FINIT goal.',
        }
      : {
          title: 'Page not found | FINIT',
          description: 'The requested FINIT page could not be found.',
        })

  return {
    ...page,
    robots: pathname === '/' ? 'index,follow' : 'noindex,follow',
  }
}

export function getCanonicalUrl(siteUrl, pathname) {
  if (pathname !== '/' || typeof siteUrl !== 'string' || !siteUrl.trim()) {
    return null
  }

  try {
    const url = new URL(siteUrl)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return null
    }
    return `${url.origin}/`
  } catch {
    return null
  }
}
