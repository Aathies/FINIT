import { useEffect, useState } from 'react'
import { Activity, CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import { getHealth } from '../../services/api.js'

function BackendStatus() {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()

    getHealth({ signal: controller.signal })
      .then(setHealth)
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setError(requestError.message)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [])

  if (loading) {
    return (
      <section
        aria-live="polite"
        className="flex items-center gap-3 rounded-xl border border-white/10 bg-card p-5 text-slate-300"
        role="status"
      >
        <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-primary" />
        <span>Checking backend connection…</span>
      </section>
    )
  }

  if (error) {
    return (
      <section
        aria-live="polite"
        className="flex items-start gap-3 rounded-xl border border-red-400/30 bg-card p-5 text-red-200"
        role="alert"
      >
        <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <div>
          <h2 className="font-medium">Backend connection failed</h2>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      </section>
    )
  }

  return (
    <section
      aria-live="polite"
      className="flex items-start gap-3 rounded-xl border border-success/30 bg-card p-5 text-slate-200"
      role="status"
    >
      <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
      <div>
        <h2 className="font-medium">Backend connected</h2>
        <p className="mt-1 text-sm text-slate-400">
          <Activity aria-hidden="true" className="mr-1 inline size-4 align-text-bottom" />
          {health.message} · {health.environment}
        </p>
      </div>
    </section>
  )
}

export default BackendStatus
