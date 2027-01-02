import nodemailer from 'nodemailer'

export function createPasswordResetMailer(smtp, createTransport = nodemailer.createTransport) {
  const transporter = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    ...(smtp.user
      ? { auth: { user: smtp.user, pass: smtp.pass } }
      : {}),
  })

  return async function sendPasswordResetCode({ email, code }) {
    await transporter.sendMail({
      from: smtp.from,
      to: email,
      subject: 'Your FINIT password reset code',
      text: `Your FINIT password reset code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
    })
  }
}
