import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { HttpError } from '../errors/HttpError.js'

const PROPOSAL_LIFETIME_MS = 5 * 60 * 1000

function invalidApproval() {
  throw new HttpError(
    400,
    'INVALID_TASK_CHANGE_APPROVAL',
    'This task-change approval is invalid. Request a new preview.',
  )
}

export function fingerprintTasks(tasks) {
  const snapshot = tasks.map((task) => ({
    id: String(task._id ?? task.id),
    title: task.title,
    description: task.description || '',
    dueDate: task.dueDate || null,
    status: task.status,
    priority: task.priority,
    updatedAt: task.updatedAt ? new Date(task.updatedAt).toISOString() : null,
  }))
  return createHash('sha256')
    .update(JSON.stringify(snapshot))
    .digest('base64url')
}

export function fingerprintGoal(goal) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        title: goal.title,
        description: goal.description || '',
        startDate: goal.startDate || null,
        targetDate: goal.targetDate || null,
        status: goal.status || null,
        updatedAt: goal.updatedAt
          ? new Date(goal.updatedAt).toISOString()
          : null,
      }),
    )
    .digest('base64url')
}

export function createTaskChangeApprovalToken(
  { ownerId, goalId, goal, tasks, operations, now = Date.now() },
  secret,
) {
  const payload = {
    ownerId: String(ownerId),
    goalId: String(goalId),
    goalFingerprint: fingerprintGoal(goal),
    taskFingerprint: fingerprintTasks(tasks),
    operations,
    expiresAt: now + PROPOSAL_LIFETIME_MS,
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = createHmac('sha256', secret)
    .update(`task-change-approval:${encoded}`)
    .digest('base64url')
  return `${encoded}.${signature}`
}

export function verifyTaskChangeApprovalToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string') {
    invalidApproval()
  }
  const parts = token.split('.')
  if (
    parts.length !== 2 ||
    !/^[A-Za-z0-9_-]+$/.test(parts[0]) ||
    !/^[A-Za-z0-9_-]{43}$/.test(parts[1])
  ) {
    invalidApproval()
  }

  const expected = createHmac('sha256', secret)
    .update(`task-change-approval:${parts[0]}`)
    .digest()
  const supplied = Buffer.from(parts[1], 'base64url')
  if (
    supplied.length !== expected.length ||
    supplied.toString('base64url') !== parts[1] ||
    !timingSafeEqual(supplied, expected)
  ) {
    invalidApproval()
  }

  let payload
  try {
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
  } catch {
    invalidApproval()
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    !Array.isArray(payload.operations) ||
    !Number.isFinite(payload.expiresAt)
  ) {
    invalidApproval()
  }
  if (payload.expiresAt <= now) {
    throw new HttpError(
      410,
      'TASK_CHANGE_PROPOSAL_EXPIRED',
      'This task-change preview expired. Request a new preview.',
    )
  }
  return payload
}
