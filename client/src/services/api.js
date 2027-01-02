const configuredApiBaseUrl = import.meta.env.VITE_API_URL?.trim()
const apiBaseUrl = (
  configuredApiBaseUrl || (import.meta.env.DEV ? 'http://localhost:5000/api' : '')
).replace(/\/+$/, '')

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

function getApiBaseUrl() {
  if (!apiBaseUrl) {
    throw new ApiError(
      'The FINIT API URL is not configured. Set VITE_API_URL for this deployment.',
      0,
      'API_URL_NOT_CONFIGURED',
    )
  }
  return apiBaseUrl
}

async function requestJson(path, { body, headers = {}, method = 'GET', signal } = {}) {
  const baseUrl = getApiBaseUrl()
  let response

  try {
    response = await fetch(`${baseUrl}${path}`, {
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
      `Could not reach the FINIT API at ${baseUrl}. Check that the backend is running.`,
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

export function getEmailVerificationStatus() {
  return requestJson('/auth/verification/status')
}

export function resendEmailVerification() {
  return sendAuthMutation('/auth/verification/resend', {})
}

export function verifyEmailAddress(token) {
  return sendAuthMutation('/auth/verify-email', { token })
}

export function registerUser({ name, email, password }) {
  return sendAuthMutation('/auth/signup', { name, email, password })
}

export function loginUser({ email, password }) {
  return sendAuthMutation('/auth/login', { email, password })
}

export function requestPasswordReset(email) {
  return sendAuthMutation('/auth/forgot-password', { email })
}

export function resendPasswordResetCode(email) {
  return sendAuthMutation('/auth/forgot-password/resend', { email })
}

export function verifyPasswordResetCode(email, code) {
  return sendAuthMutation('/auth/forgot-password/verify', { email, code })
}

export function resetPassword({ resetToken, password, confirmPassword }) {
  return sendAuthMutation('/auth/forgot-password/reset', {
    resetToken,
    password,
    confirmPassword,
  })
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

export function generateGoalPlan(goalId, idempotencyKey, options = {}) {
  return sendAuthMutation(
    '/ai/generate-plan',
    { goalId, ...options },
    'POST',
    { 'Idempotency-Key': idempotencyKey },
  )
}

export function generateFastGoalPlan(goalId, idempotencyKey, options = {}) {
  return sendAuthMutation(
    '/ai/generate-plan/fast',
    { goalId, ...options },
    'POST',
    { 'Idempotency-Key': idempotencyKey },
  )
}

export async function exportCalendar(goalId) {
  const baseUrl = getApiBaseUrl()
  const query = goalId
    ? `?${new URLSearchParams({ goalId: String(goalId) })}`
    : ''
  let response

  try {
    response = await fetch(`${baseUrl}/calendar/export.ics${query}`, {
      credentials: 'include',
      headers: { Accept: 'text/calendar, application/json' },
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error
    }
    throw new Error(
      `Could not reach the FINIT API at ${baseUrl}. Check that the backend is running.`,
      { cause: error },
    )
  }

  if (!response.ok) {
    let payload = {}
    try {
      payload = await response.json()
    } catch {
      payload = {}
    }
    throw new ApiError(
      payload.message || `The FINIT API request failed (HTTP ${response.status}).`,
      response.status,
      payload.code,
    )
  }

  if (!response.headers.get('Content-Type')?.toLowerCase().includes('text/calendar')) {
    throw new ApiError('The FINIT API returned an invalid calendar file.', response.status)
  }

  return response.blob()
}

export function suggestTaskReschedules(taskIds) {
  return sendAuthMutation('/ai/reschedule-suggestions', { taskIds })
}

export function proposeTaskReschedule({
  goalId,
  taskId,
  newDate,
  instructions = '',
}) {
  return sendAuthMutation('/ai/task-changes/reschedule-propose', {
    goalId,
    taskId,
    newDate,
    instructions,
  })
}

export function proposeTaskChanges({
  goalId,
  instructions,
  provider = 'cloudflare',
}) {
  return sendAuthMutation('/ai/task-changes/propose', {
    goalId,
    instructions,
    provider,
  })
}

export function applyTaskChanges({ goalId, approvalToken }) {
  return sendAuthMutation('/ai/task-changes/apply', { goalId, approvalToken })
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
