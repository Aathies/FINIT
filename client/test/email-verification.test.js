import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createSingleSubmissionGuard } from '../src/utils/singleSubmission.js'

const verificationPage = await readFile(
  new URL('../src/pages/EmailVerificationPage.jsx', import.meta.url),
  'utf8',
)

test('verification action submits only once when activated repeatedly', async () => {
  const submitOnce = createSingleSubmissionGuard()
  let resolveRequest
  let submissionCount = 0
  const request = new Promise((resolve) => {
    resolveRequest = resolve
  })

  const firstSubmission = submitOnce(() => {
    submissionCount += 1
    return request
  })
  const duplicateSubmission = submitOnce(() => {
    submissionCount += 1
    return Promise.resolve()
  })

  assert.equal(submissionCount, 1)
  assert.equal(duplicateSubmission, null)
  assert.equal(firstSubmission, request)

  resolveRequest({ success: true })
  assert.deepEqual(await firstSubmission, { success: true })
})

test('StrictMode effect replay cannot submit before explicit user action', () => {
  const handlerStart = verificationPage.indexOf('async function handleVerification')
  const handlerEnd = verificationPage.indexOf('async function handleResend', handlerStart)
  const requestCall = verificationPage.indexOf('verifyEmailAddress(token)')

  assert.notEqual(handlerStart, -1)
  assert.notEqual(handlerEnd, -1)
  assert.ok(requestCall >= handlerStart && requestCall < handlerEnd)
  assert.match(verificationPage, /onClick={handleVerification}/)
})
