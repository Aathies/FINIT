import assert from 'node:assert/strict'
import test from 'node:test'
import { createPasswordResetMailer } from '../services/passwordResetMailer.js'

test('password reset mailer sends the code without exposing SMTP settings', async () => {
  let transportSettings
  let message
  const sendCode = createPasswordResetMailer(
    {
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      user: 'smtp-user',
      pass: 'smtp-password',
      from: 'no-reply@example.test',
    },
    (settings) => {
      transportSettings = settings
      return {
        async sendMail(outgoingMessage) {
          message = outgoingMessage
        },
      }
    },
  )

  await sendCode({ email: 'user@example.test', code: '004271' })

  assert.deepEqual(transportSettings, {
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    auth: { user: 'smtp-user', pass: 'smtp-password' },
  })
  assert.equal(message.from, 'no-reply@example.test')
  assert.equal(message.to, 'user@example.test')
  assert.match(message.text, /004271/)
  assert.match(message.text, /expires in 10 minutes/)
})
