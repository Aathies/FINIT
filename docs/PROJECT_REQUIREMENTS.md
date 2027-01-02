# FINIT (TaskPilot) — Project Requirements

This document is the persistent checklist for the FINIT assignment. The **mandatory** requirements must be completed for the final application. **Bonus** requirements are additional and do not replace mandatory work.

## 1. Required technology stack — Mandatory

- [x] Frontend: React with Vite
- [x] Backend: Node.js with Express
- [x] Database integration: MongoDB through Mongoose (live Atlas credentials/connection remain unverified)
- [x] ODM: Mongoose
- [x] Authentication: JSON Web Tokens (JWT)
- [x] Password hashing: bcrypt
- [ ] AI: Gemini API with function calling for plan generation (the current plan generator uses Cloudflare Workers AI)
- [x] Scheduled automation: node-cron
- [x] Email: Nodemailer (live SMTP delivery remains unverified)
- [ ] Frontend deployment: Vercel
- [ ] Backend deployment: Render

**Implementation-status note:** Checked items describe repository implementation and automated coverage, not live third-party verification. The current goal planner uses Cloudflare Workers AI; Gemini is used only for overdue-task rescheduling, so the original Gemini plan-generation requirement remains unmet. No deployment or live email delivery has been performed.

## 2. Authentication and data — Mandatory

- [x] Users can sign up and log in.
- [x] JWT protects authenticated routes.
- [x] User, goal, and task data persist through Mongoose (Atlas connection not live-verified).
- [x] The backend exposes REST API endpoints.
- [x] Credentials and secrets are supplied through environment variables, not committed to source control.
- [x] Passwords are hashed with bcrypt.

## 3. Mandatory application features

- [x] Users can enter a goal and receive an AI-generated task plan (Cloudflare Workers AI).
- [x] Tasks are displayed by date, and users can mark tasks as completed.
- [x] Users can edit and delete tasks.
- [x] Each goal displays a progress bar.
- [x] The application schedules daily email reminders for tasks due that day (delivery tests use mocked SMTP).

## 4. Gemini function-calling workflow — Mandatory

The backend must:

- [ ] Receive a user's goal and today's date.
- [ ] Send both the goal and date to Gemini with a function definition named `create_tasks`.
- [ ] Define structured function arguments that include task titles and dates.
- [ ] Receive Gemini's function call and its arguments.
- [ ] Validate the generated tasks before using them.
- [ ] Save validated tasks in MongoDB.
- [ ] Make the generated tasks available for display in the frontend.

## 5. Daily email automation — Mandatory

- [x] Schedule daily automation with node-cron.
- [x] Identify tasks due that day and send reminder emails using Nodemailer.
- [x] Keep SMTP credentials in environment variables.

## 6. Bonus features

- [ ] AI-assisted re-planning of missed tasks.
- [x] Calendar export as an owner-scoped `.ics` file (dated tasks and goal deadlines).

## 7. Deployment — Mandatory

- [ ] Deploy the frontend to Vercel (configuration prepared; deployment not performed).
- [ ] Deploy the backend to Render (Blueprint prepared; deployment not performed).
- [ ] Configure production secrets as deployment environment variables; do not commit credentials.
- [ ] Record the live application URL for the final submission.

## 8. Final submission — Mandatory

- [ ] Publish the project in a GitHub repository.
- [ ] Provide the live application URL.
- [ ] Prepare a two-minute demonstration video.
- [ ] Complete the README with screenshots, installation instructions, technology explanation, and AI workflow explanation.

## 9. Security checklist

- [x] Never commit MongoDB, Gemini, SMTP, or JWT credentials.
- [x] Keep local environment files ignored by Git.
- [x] Production Blueprint generates `JWT_SECRET`; no secret value is stored in the repository.

## 10. Development boundary

This was the historical Phase 1 boundary. Application features have since been implemented; treat the status notes and remaining unchecked deployment/submission items above as current.
