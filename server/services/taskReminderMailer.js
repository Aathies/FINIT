import nodemailer from 'nodemailer'

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function formatLocalDate(localDate) {
  const date = new Date(`${localDate}T00:00:00.000Z`)
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(date)
}

function createSmtpTransport(smtp, createTransport) {
  return createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 60_000,
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.pass } } : {}),
  })
}

export function createTaskReminderMailer(
  smtp,
  createTransport = nodemailer.createTransport,
) {
  const transporter = createSmtpTransport(smtp, createTransport)

  return async function sendTaskReminder({ email, name, localDate, tasks }) {
    const dateLabel = formatLocalDate(localDate)
    const taskLines = tasks.map(
      (task) =>
        `- ${task.title} — ${task.goalName || 'Personal task'}; due ${dateLabel}`,
    )
    const taskRows = tasks
      .map(
        (task) =>
          `<li><strong>${escapeHtml(task.title)}</strong><br><span>Goal: ${escapeHtml(
            task.goalName || 'Personal task',
          )}</span><br><span>Due: ${escapeHtml(dateLabel)}</span></li>`,
      )
      .join('')
    const greeting = name ? `Hello ${name},` : 'Hello,'

    await transporter.sendMail({
      from: smtp.from,
      to: email,
      subject: `Your FINIT tasks for ${dateLabel}`,
      text: [
        greeting,
        '',
        `Here are your FINIT tasks due on ${dateLabel}:`,
        ...taskLines,
        '',
        'Keep making progress, one step at a time.',
      ].join('\n'),
      html: `<!doctype html><html><body><main><h1>FINIT daily task reminder</h1><p>${escapeHtml(
        greeting,
      )}</p><p>Here are your tasks due on <strong>${escapeHtml(
        dateLabel,
      )}</strong>:</p><ul>${taskRows}</ul><p>Keep making progress, one step at a time.</p></main></body></html>`,
    })
  }
}

export function createIndividualTaskReminderMailer(
  smtp,
  createTransport = nodemailer.createTransport,
) {
  const transporter = createSmtpTransport(smtp, createTransport)

  return async function sendIndividualTaskReminder({
    email,
    name,
    task,
    scheduledLocalDate,
    scheduledTime,
    timezone,
  }) {
    const dateLabel = formatLocalDate(scheduledLocalDate)
    const greeting = name ? `Hello ${name},` : 'Hello,'
    const goalName = task.goalName || 'Personal task'
    const timeLabel = `${scheduledTime} ${timezone}`

    await transporter.sendMail({
      from: smtp.from,
      to: email,
      subject: 'Your FINIT task reminder',
      text: [
        greeting,
        '',
        `A reminder for: ${task.title}`,
        `Goal: ${goalName}`,
        `Scheduled: ${timeLabel}`,
        `Due: ${dateLabel}`,
        '',
        'Keep making progress, one step at a time.',
      ].join('\n'),
      html: `<!doctype html><html><body><main><h1>FINIT task reminder</h1><p>${escapeHtml(
        greeting,
      )}</p><p>A reminder for <strong>${escapeHtml(
        task.title,
      )}</strong>.</p><p>Goal: ${escapeHtml(
        goalName,
      )}</p><p>Scheduled: <strong>${escapeHtml(
        timeLabel,
      )}</strong></p><p>Due: ${escapeHtml(
        dateLabel,
      )}</p><p>Keep making progress, one step at a time.</p></main></body></html>`,
    })
  }
}
