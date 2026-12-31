# FINIT (TaskPilot) — Project Requirements

This document is the persistent checklist for the FINIT assignment. The **mandatory** requirements must be completed for the final application. **Bonus** requirements are additional and do not replace mandatory work.

## 1. Required technology stack — Mandatory

- [ ] Frontend: React with Vite
- [ ] Backend: Node.js with Express
- [ ] Database: MongoDB Atlas
- [ ] ODM: Mongoose
- [ ] Authentication: JSON Web Tokens (JWT)
- [ ] Password hashing: bcrypt
- [ ] AI: Gemini API with function calling
- [ ] Scheduled automation: node-cron
- [ ] Email: Nodemailer
- [ ] Frontend deployment: Vercel
- [ ] Backend deployment: Render

## 2. Authentication and data — Mandatory

- [ ] Users can sign up and log in.
- [ ] JWT protects authenticated routes.
- [ ] User, goal, and task data persist in MongoDB Atlas through Mongoose.
- [ ] The backend exposes REST API endpoints.
- [ ] Credentials and secrets are supplied through environment variables, not committed to source control.
- [ ] Passwords are hashed with bcrypt.

## 3. Mandatory application features

- [ ] Users can enter a goal and receive an AI-generated task plan.
- [ ] Tasks are displayed by date, and users can mark tasks as completed.
- [ ] Users can edit and delete tasks.
- [ ] Each goal displays a progress bar.
- [ ] The application automatically sends daily email reminders for tasks due that day.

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

- [ ] Schedule daily automation with node-cron.
- [ ] Identify tasks due that day and send reminder emails using Nodemailer.
- [ ] Keep SMTP credentials in environment variables.

## 6. Bonus features

- [ ] AI-assisted re-planning of missed tasks.
- [ ] Calendar export as an `.ics` file.

## 7. Deployment — Mandatory

- [ ] Deploy the frontend to Vercel.
- [ ] Deploy the backend to Render.
- [ ] Configure production secrets as deployment environment variables; do not commit credentials.
- [ ] Record the live application URL for the final submission.

## 8. Final submission — Mandatory

- [ ] Publish the project in a GitHub repository.
- [ ] Provide the live application URL.
- [ ] Prepare a two-minute demonstration video.
- [ ] Complete the README with screenshots, installation instructions, technology explanation, and AI workflow explanation.

## 9. Security checklist

- [ ] Never commit MongoDB, Gemini, SMTP, or JWT credentials.
- [ ] Keep local environment files ignored by Git.
- [ ] Generate the JWT secret locally during a later implementation phase.

## 10. Development boundary

Phase 1 covers only workspace setup, Git initialization, `.gitignore`, and this requirements checklist. Do not implement application features or install application dependencies during Phase 1.
