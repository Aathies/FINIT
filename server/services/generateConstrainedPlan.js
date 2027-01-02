import { HttpError } from '../errors/HttpError.js'

const RETRYABLE_PLAN_CONSTRAINTS = new Set([
  'AI_TASK_COUNT_MISMATCH',
  'AI_TASK_POSITION_MISMATCH',
])

export async function generateConstrainedPlan({
  generatePlan,
  context,
  validate,
}) {
  let correction
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let result
    try {
      result = await generatePlan({
        ...context,
        ...(correction ? { correction } : {}),
      })
    } catch (error) {
      if (!RETRYABLE_PLAN_CONSTRAINTS.has(error?.code)) {
        throw error
      }
      if (attempt === 1) {
        throw new HttpError(
          502,
          'AI_PLAN_CONSTRAINTS_UNMET',
          'The AI planner could not meet the requested task count or positions. Please revise your instructions and try again.',
        )
      }
      correction = error.message
      continue
    }
    try {
      return validate(result)
    } catch (error) {
      if (
        !RETRYABLE_PLAN_CONSTRAINTS.has(error?.code) ||
        attempt === 1
      ) {
        if (RETRYABLE_PLAN_CONSTRAINTS.has(error?.code)) {
          throw new HttpError(
            502,
            'AI_PLAN_CONSTRAINTS_UNMET',
            'The AI planner could not meet the requested task count or positions. Please revise your instructions and try again.',
          )
        }
        throw error
      }
      correction = error.message
    }
  }

  throw new HttpError(
    502,
    'AI_PLAN_CONSTRAINTS_UNMET',
    'The AI planner could not meet the requested task count or positions. Please revise your instructions and try again.',
  )
}
