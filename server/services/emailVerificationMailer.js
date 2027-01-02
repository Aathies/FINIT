import nodemailer from 'nodemailer'

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function createEmailVerificationMailer(
  smtp,
  createTransport = nodemailer.createTransport,
) {
  const transporter = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 60_000,
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.pass } } : {}),
  })

  return async function sendEmailVerification({
    email,
    name,
    verificationUrl,
  }) {
    const greeting = name ? `Hello ${name},` : 'Hello,'
    const safeGreeting = escapeHtml(greeting)
    const safeVerificationUrl = escapeHtml(verificationUrl)

    await transporter.sendMail({
      from: smtp.from,
      to: email,
      subject: 'Verify your FINIT email address',
      text: [
        greeting,
        '',
        'Verify your email address to complete your FINIT account setup:',
        verificationUrl,
        '',
        'This link expires in 24 hours and can only be used once.',
        'If you did not create a FINIT account, you can ignore this email.',
      ].join('\n'),
      html: `<!doctype html><html><body><main><h1>Welcome to FINIT</h1><p>${safeGreeting}</p><p>Verify your email address to complete your account setup.</p><p><a href="${safeVerificationUrl}">Verify email address</a></p><p>This link expires in 24 hours and can only be used once. If you did not create a FINIT account, you can ignore this email.</p></main></body></html>`,
    })
  }
}
