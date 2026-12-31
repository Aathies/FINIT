const apiBaseUrl = (
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
).replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

async function requestJson(path, { body, headers = {}, method = 'GET', signal } = {}) {
  let response

  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      method,
      signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error
    }

    throw new Error(
      `Could not reach the FINIT API at ${apiBaseUrl}. Check that the backend is running.`,
      { cause: error },
    )
  }

  let payload

  try {
    payload = await response.json()
  } catch {
    throw new ApiError(
      `The FINIT API returned an invalid response (HTTP ${response.status}).`,
      response.status,
    )
  }

  if (!response.ok) {
    throw new ApiError(
      payload.message || `The FINIT API request failed (HTTP ${response.status}).`,
      response.status,
      payload.code,
    )
  }

  return payload
}

async function sendAuthMutation(path, body, method = 'POST', extraHeaders = {}) {
  const csrfResponse = await requestJson('/auth/csrf')
  if (typeof csrfResponse.csrfToken !== 'string') {
    throw new ApiError('The FINIT API did not return a request verification token.')
  }

  return requestJson(path, {
    body,
    headers: { 'X-CSRF-Token': csrfResponse.csrfToken, ...extraHeaders },
    method,
  })
}

export async function getHealth({ signal } = {}) {
  const health = await requestJson('/health', { signal })
  if (health.success !== true) {
    throw new ApiError(
      health.message || 'The FINIT API health check failed.',
      503,
    )
  }
  return health
}

export function getCurrentUser() {
  return requestJson('/auth/me')
}

export function registerUser({ name, email, password }) {
  return sendAuthMutation('/auth/signup', { name, email, password })
}

export function loginUser({ email, password }) {
  return sendAuthMutation('/auth/login', { email, password })
}

export function logoutUser() {
  return sendAuthMutation('/auth/logout', {})
}

export function getGoals() {
  return requestJson('/goals')
}

export function getGoal(id) {
  return requestJson(`/goals/${encodeURIComponent(id)}`)
}

export function generateGoalPlan(goalId, idempotencyKey) {
  return sendAuthMutation(
    '/ai/generate-plan',
    { goalId },
    'POST',
    { 'Idempotency-Key': idempotencyKey },
  )
}

export function generateFastGoalPlan(goalId, idempotencyKey) {
  return sendAuthMutation(
    '/ai/generate-plan/fast',
    { goalId },
    'POST',
    { 'Idempotency-Key': idempotencyKey },
  )
}

export function createGoal(goal) {
  return sendAuthMutation('/goals', goal)
}

export function updateGoal(id, goal) {
  return sendAuthMutation(`/goals/${encodeURIComponent(id)}`, goal, 'PUT')
}

export function deleteGoal(id) {
  return sendAuthMutation(`/goals/${encodeURIComponent(id)}`, {}, 'DELETE')
}

export function getTasks(filters = {}) {
  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value))
    }
  }
  const query = searchParams.toString()
  return requestJson(`/tasks${query ? `?${query}` : ''}`)
}

export function getTask(id) {
  return requestJson(`/tasks/${encodeURIComponent(id)}`)
}

export function createTask(task) {
  return sendAuthMutation('/tasks', task)
}

export function updateTask(id, task) {
  return sendAuthMutation(`/tasks/${encodeURIComponent(id)}`, task, 'PUT')
}

export function completeTask(id) {
  return sendAuthMutation(`/tasks/${encodeURIComponent(id)}/complete`, {}, 'PATCH')
}

export function undoTask(id) {
  return sendAuthMutation(`/tasks/${encodeURIComponent(id)}/undo`, {}, 'PATCH')
}

export function deleteTask(id) {
  return sendAuthMutation(`/tasks/${encodeURIComponent(id)}`, {}, 'DELETE')
}
