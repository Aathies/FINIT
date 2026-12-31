# FINIT — TaskPilot Product Feature Specification

**Document status:** Product requirements and implementation plan  
**Scope:** Personal productivity for an individual authenticated user  
**Implementation status:** The current foundation and implemented Phase 5–7 behavior are identified below. Remaining requirements are product intent, not claims of implementation.

## 1. Product overview

TaskPilot is FINIT's premium AI-powered personal productivity platform. A user records individual goals, plans dated tasks, schedules and completes work, and reviews progress. Gemini and Cloudflare Workers AI can propose goal plans, while the user remains in control of changes to their schedule.

The product is for one person managing their own information. Goals, tasks, schedules, profile data, notifications, and analytics belong to the authenticated user. There are no shared workspaces or other users' tasks.

### Current foundation

Phase 1–4 established the project setup, API health route, visual design system, and responsive product-preview landing page. The landing page includes an in-browser, local-only goal sandbox; its sample tasks are not sent to an AI provider or persisted. Phase 5 provides MongoDB/Mongoose-backed account registration and login, bcrypt password hashing, JWT sessions in HTTP-only cookies, CSRF protection, and a protected account dashboard. Phase 6 adds authenticated, owner-scoped goal and task CRUD, derived goal progress, and real dashboard summaries. Phase 7 adds backend-only Gemini and Cloudflare Workers AI function-calling planners on goal details; validated generated tasks are persisted to MongoDB. `/design-system` remains available, and the original foundation/health diagnostic is at `/foundation`. Atlas authentication and live AI calls require private `server/.env` configuration and must be verified with the user's Atlas cluster and provider credentials. Email and calendar integrations are not implemented. Other product features remain planned until implemented and verified against the acceptance requirements below.

## 2. Product scope

### In scope

- Personal goals, tasks, schedules, reminders, and productivity history.
- AI-generated proposals that the user can review and approve.
- User-owned profile, settings, and files.
- Personal productivity dashboards and analytics.

### Explicitly excluded

- Employee or workforce management.
- Assigning work to employees or managing team members.
- Team meetings, team collaboration, and shared team workspaces.
- Employee performance statistics.

Do not add `teamId`, employee ownership, or shared-workspace assumptions to the initial data model. If collaboration is ever considered, it requires a separate product decision and security model.

## 3. Essential product features

These features define the initial personal productivity experience. The assignment-mandated subset is identified again in the compliance checklist.

### 3.1 Personal dashboard

The authenticated dashboard should include:

- A personalized welcome, profile summary, and current date.
- Today's task count and completed, pending, overdue, and in-progress counts.
- Active goals and a progress indicator for each goal.
- Today's tasks, with clear completion status and useful date/time information.
- A productivity overview based on the signed-in user's actual records.
- Quick actions to create a goal or task and open AI planning.

Counts and progress must be derived from the current user's persisted data. Do not use static demo values in the product dashboard.

### 3.2 Date navigation

- Display a horizontal date selector with the current date highlighted.
- Support previous/next navigation and selecting a specific date.
- Show tasks scheduled or due on the selected date.
- Interpret dates using the user's configured IANA timezone so a task does not appear on the wrong local day.

### 3.3 Goal management

Users can create, view, edit, and delete their own goals. A goal supports a title, optional description, start date, target date, status, and associated tasks.

- Goal status must be visible and manageable.
- Recommended goal lifecycle values are `active`, `paused`, `completed`, and `archived`.
- Goal progress is calculated from its tasks: completed tasks divided by total associated tasks.
- A goal with no tasks has 0% progress.
- Deleting a goal must have a deliberate policy for its tasks (for example, confirm and delete associated tasks, or require reassignment); do not silently orphan or delete data.
- Goal and task access must be scoped to the authenticated owner.

### 3.4 Task management

Users can create tasks manually, view details, edit, delete, complete, and undo completion. A task can belong to a goal or be a standalone personal task.

- Support task title, due date, optional description, status, and later scheduling/priority fields.
- Use `pending`, `in_progress`, and `completed` as task states; overdue remains a date-derived view, not a separate state.
- Display tasks by date and support pending, completed, and overdue views.
- Search, filter, and sort tasks by date, status, priority, and goal as those fields become available.
- Overdue is derived from a task's due date in the user's timezone when the task is not completed; avoid a stale manually-maintained overdue flag.
- Completion records a completion timestamp. Reopening a task removes its current completed state without erasing relevant history.
- All edit/delete/complete operations must verify that the task belongs to the authenticated user.

### 3.5 Task statistics

The product should report:

- Today's tasks.
- Total pending tasks.
- Completed tasks.
- Overdue tasks.
- Tasks currently in progress.

Statistics must be calculated from actual user data and use the user's timezone for day boundaries. Empty accounts should show empty/zero states rather than fabricated activity.

### 3.6 Profile management

Users can view their profile, edit their name and profile information, add or change a profile image, change their password, and log out. Logging out should have a confirmation where it is presented as a consequential action.

Profile changes must be scoped to the authenticated user. Profile images use the attachment/object-storage approach in Section 6.7, not MongoDB binary fields.

## 4. Advanced productivity features

These are planned product enhancements. They must not delay the mandatory initial product.

### 4.1 Hourly scheduling

- Let users set task start and end times.
- Present an hourly daily timeline in chronological order.
- Detect overlapping scheduled intervals and make conflicts visible.
- Allow a user to reschedule a task.
- Use the user's timezone consistently for input, display, conflict checks, reminders, and calendar export.
- AI may recommend a schedule, but the user reviews and approves changes.

### 4.2 Task priority

Support **high**, **medium**, and **low** priority, including filtering and sorting. Priority should be an optional task field with a documented default; it must not replace due-date or completion status.

### 4.3 File attachments

Allow users to attach PDFs, JPG/PNG images, and common document formats to their own goals or tasks.

- Store files in a managed cloud object-storage service, not as large MongoDB binary documents.
- Persist only attachment metadata and an opaque storage key/reference in MongoDB.
- Enforce file size and content-type allowlists; do not trust the client-provided filename or MIME type.
- Use short-lived signed upload/download URLs or an equivalent access-controlled flow.
- The storage provider is a later implementation decision.

### 4.4 Notification centre

Provide user-scoped in-app notifications for:

- Upcoming task reminders.
- Overdue tasks.
- Goal deadlines and completed goals.
- AI re-planning suggestions.
- Important productivity updates.

Users can mark notifications read. Notifications should link only to resources the user owns and should not expose another user's data.

### 4.5 Productivity analytics

Planned metrics include daily completion rate, weekly/monthly productivity, completed-task history, goal completion statistics, trends, activity heatmap, streaks, and planned-versus-completed tasks.

- Use actual persisted task history, not only the current task state.
- Define each metric and its timezone/date boundaries.
- Do not present projections or estimates as historical facts.
- Start with basic summaries; advanced analytics are P2.

### 4.6 Account preferences

Provide timezone, language, preferred reminder time, notification preferences, profile image, and personal account settings. Preferences are private to the account.

The required daily email reminder path remains a core feature and defaults to enabled. Later channel preferences may refine timing and delivery, but must not remove the assignment's automated daily reminders from the default product behavior.

## 5. Authentication and account requirements

### 5.1 Core authentication — P0

- Sign up with email and password, log in, and log out.
- Hash passwords with bcrypt; never store or log plaintext passwords.
- Authenticate protected frontend routes and backend API endpoints with JWT.
- Validate inputs and return safe, useful authentication errors.
- Apply sensitive operations only to the authenticated account.

### 5.2 Password management — P1

- Forgot-password request and secure password reset.
- Change password for an authenticated user.
- Password validation.
- Expiring, single-use reset tokens. Store a hash of a reset token rather than a reusable plaintext token where persisted.
- Do not reveal whether an email address has an account in password-reset responses.

### 5.3 Email verification — P2

- Verify email addresses with an OTP or verification code.
- Expire codes, limit attempts, mark successful codes consumed, and provide a rate-limited resend action.
- Generate codes with a cryptographically secure source and store a protected/hash representation.
- Use the existing Nodemailer/SMTP integration; never expose SMTP credentials to the frontend.

### 5.4 Optional Google OAuth — P2

Google sign-in may be added after the email/password workflow is stable. Apple, Facebook, and phone-number login are explicitly out of the initial authentication scope.

### 5.5 Security baseline

- Never store plaintext passwords or expose JWT, Gemini, Cloudflare, MongoDB, or SMTP secrets.
- Keep reset and verification tokens short-lived, single-use, and protected at rest.
- Validate and rate-limit login, registration, password reset, verification, and resend endpoints.
- Do not trust user IDs, ownership, roles, or resource IDs supplied by the client.
- Consider secure, HttpOnly, SameSite cookie/token handling before implementing authentication; document the final token transport and CSRF strategy for the deployed frontend/backend origins.

## 6. AI capabilities

AI features are advisory. They must be scoped to the current user's data and must not silently alter saved tasks.

### 6.1 AI Goal Planner — P0

The required `create_tasks` flow is:

1. Accept an authenticated goal ID and retrieve the goal using both its ID and the verified owner ID.
2. Derive today's date on the backend in the account timezone and include at most 20 concise existing-task summaries.
3. Call the official `@google/genai` Gemini GenerateContent API using the centralized `gemini-helium` model, minimal thinking, a 4096-token output limit, and a required `create_tasks` function declaration in `tools` with `toolConfig.functionCallingConfig` set to `ANY`.
4. Receive the function-call step and validate task count, exact fields, titles/descriptions, calendar dates, date range, priorities, and duplicate titles on the backend.
5. Persist only a fully validated batch as pending tasks associated with the authenticated owner and goal; refresh the goal detail and progress in the frontend.

The implemented endpoint is `POST /api/ai/generate-plan` with `{ "goalId": "<mongo-object-id>" }`, a session cookie, CSRF token, and UUID `Idempotency-Key`. It returns saved tasks with HTTP 201; a retry with the same key returns the original batch with HTTP 200. MongoDB transactions prevent partial task batches, and a unique partial index prevents duplicate batches from concurrent retries. Gemini credentials stay on the backend in `GEMINI_API_KEY`; missing configuration, provider rate limits, genuine provider/transport timeouts, invalid function calls, and save errors return safe responses. Automated tests mock the provider and persistence and do not make external or paid calls.

The Gemini integration sets no application-level per-request timeout, overall deadline, or timer-driven abort signal. A request can remain pending until Gemini or its underlying transport responds or terminates it; this is not a claim that Google's infrastructure has no deadlines. Genuine provider and transport failures continue to be handled as errors.

Product safety still calls for users to review/edit proposals before persistence. The current Phase 7 flow persists after the user explicitly clicks **Generate AI Plan**, without a separate preview/approval step; preview, editing, and regeneration remain follow-up product work. Invalid or incomplete Gemini output is rejected and never saved.

### 6.1.1 Fast AI Generator — Cloudflare Workers AI

The separate authenticated endpoint is `POST /api/ai/generate-plan/fast` with the same goal-ID body, session cookie, CSRF token, and UUID idempotency header. It uses the server-only `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_AI_MODEL` environment variables; the default model is `@cf/google/gemma-4-26b-a4b-it`. The service calls the Cloudflare AI v1 chat-completions endpoint using Bearer authentication and required `create_tasks` function calling. It parses `choices[0].message.tool_calls[0].function.arguments`, validates its exact `{ tasks: [{ title, date }] }` shape, and applies backend calendar, goal-range, duplicate-title, and task-count validation before persisting existing `Task` records.

The UI exposes **Fast AI Generator** alongside the existing Gemini action. It sends only server-resolved goal details and at most 20 existing task summaries to the provider. The request has a bounded timeout and no retries; credentials and authorization headers remain backend-only, and provider errors are returned as safe messages. Idempotency keys are provider-scoped so a request cannot replay another planner's batch. Automated tests mock the provider and do not consume Cloudflare credits. The actual authenticated application endpoint has not been live-verified unless explicitly tested with real configuration.

### 6.2 AI Schedule Assistant — P2

Recommend dates and times using the user's existing schedule, goal deadlines, and reasonable task distribution. Detect conflicts before presenting a proposal. The user reviews and approves proposed schedule changes.

### 6.3 AI Re-planner — P1

- Identify missed tasks and remaining incomplete tasks for a goal.
- Ask Gemini for a revised proposal using the current date and relevant schedule context.
- Show proposed changes and let the user review, edit, and approve them.
- Save only approved changes.
- Never silently overwrite a user's existing schedule.

### 6.4 AI Productivity Insights — P2

Summarize goal progress, overdue goals, real productivity patterns, and possible next steps using actual user-owned history. Label recommendations as suggestions, not facts or guarantees. Minimize personal data included in Gemini prompts.

### 6.5 Daily AI Briefing — P2

Generate an optional morning summary of high-priority tasks and important deadlines. Reuse the existing scheduled email/reminder capability rather than creating a duplicate email system. The mandatory daily due-task reminder remains available even if AI briefing is not enabled or Gemini is unavailable.

### 6.6 Calendar export — P1

Export a user's tasks as an `.ics` file, including due dates and available start/end times. Use all-day events when no time is set. Escape ICS text values and generate dates/times in a way that preserves the user's timezone.

## 7. Settings and support

The product should provide:

- Profile and password settings.
- Notification and reminder settings.
- Timezone and language settings.
- Security and privacy settings.
- Privacy policy, terms and conditions, help, and support.
- Logout confirmation.
- Account deletion and full data export as P2 enhancements.

Account deletion must eventually define data-retention and attachment cleanup behavior. Data export must include only the requesting user's data. These account lifecycle features are not P0.

## 8. Authenticated application navigation

Organize the authenticated application around:

1. Dashboard.
2. My Goals.
3. AI Planner.
4. My Tasks.
5. Schedule & Calendar.
6. Analytics.
7. Notifications.
8. Settings & Profile.

Navigation should be clear on desktop and mobile, indicate the active section, and not expose authenticated pages to signed-out users. These are planned destinations, not pages implemented by this specification task.

## 9. Implementation priorities

### P0 — Required initial product

- Signup and login.
- Personal dashboard.
- Goal CRUD.
- Gemini AI goal planning with `create_tasks`.
- Task CRUD.
- Date-based task views and task completion.
- Goal progress.
- Automated daily email reminders for tasks due that day.
- Responsive application.
- Required Vercel frontend and Render backend deployment.

P0 is complete only when the original assignment requirements work end-to-end with persisted, user-scoped data. P1/P2 work must not delay it.

### P1 — Important enhancements

- Daily timeline and hourly scheduling foundation.
- Task priorities and descriptions.
- Calendar views and `.ics` calendar export.
- Profile editing.
- Forgot-password and change-password workflows.
- Notification centre.
- Basic productivity analytics.
- AI-assisted re-planning of missed tasks.

### P2 — Advanced enhancements

- File attachments.
- OTP/email verification.
- Google OAuth.
- Advanced analytics and activity heatmap.
- AI productivity insights.
- AI scheduling assistant.
- Daily AI briefing.
- Advanced preferences.
- Account data export and account deletion.

## 10. Technical architecture implications

The current architecture is a React/Vite JavaScript client and an Express ES-module API. The backend requires Node.js 22 or newer for the official Google GenAI SDK and includes the health and Phase 5 authentication routes, Phase 6 goal/task routes and models, and the Phase 7 AI planning route/service. Remaining business-feature endpoints and models described below are planned extensions. Keep the required stack unchanged.

### 10.1 Authentication and account

- **Frontend:** Signup/login forms, protected-route wrapper, profile and security settings.
- **Backend/API:** Authentication routes for registration, login, logout, reset, verification, and authenticated user profile; JWT authentication middleware.
- **Data:** `User` with normalized unique email, password hash, name, profile-image reference, verification state, timezone, locale, and preferences. A short-lived `AuthChallenge` or equivalent record can hold hashed reset/verification material, purpose, expiry, attempt count, and consumed time.
- **Integrations/dependencies:** Required bcrypt, JWT library, and Nodemailer/SMTP for email workflows. A rate-limiting package such as `express-rate-limit` is a justified candidate for sensitive endpoints when those routes are implemented. If Google OAuth is selected at P2, add only the Google OAuth/token-verification library needed for that flow.
- **Security:** Hash passwords and challenge tokens; expire and consume tokens; rate-limit; prevent account enumeration; keep secrets in server environment variables; use a deliberate token transport/CSRF strategy.

### 10.2 Dashboard and date navigation

- **Frontend:** The authenticated dashboard shows live goal/task counts, active goal progress, due-today tasks, and overdue tasks using the Phase 3 design system.
- **Backend/API:** The dashboard uses authenticated goal and task list endpoints; counts are derived from persisted, owner-scoped records.
- **Data:** `Task` and `Goal` queries are scoped to the authenticated owner. Due dates are stored as date-only `YYYY-MM-DD` strings and compared in the account timezone.
- **Integrations/dependencies:** Existing React, React Router, Express, Mongoose (required later), and native date/`Intl` APIs should be sufficient initially.
- **Security:** Derive owner identity from verified JWT claims; do not accept a client-supplied owner ID. Apply date boundaries using the user's timezone.

### 10.3 Goals and tasks

- **Frontend:** Implemented goal list/detail/edit forms and task list/edit controls with search and status/priority/goal filters, completion and undo actions.
- **Backend/API:** Authenticated `GET/POST/PUT/DELETE` goal/task endpoints plus task completion/undo endpoints validate input, IDs, ownership, and goal relationships.
- **Data:** `Goal` stores owner, title, description, date-only start/target dates, and status. `Task` stores owner, optional goal ID, title, description, date-only due date, status, priority, and completion timestamp. Compound indexes support common owner/date/status/goal queries.
- **Integrations/dependencies:** MongoDB Atlas and Mongoose are assignment-required. No separate UI or HTTP client library is required; the existing native `fetch` service can be extended.
- **Security:** Enforce ownership on every read and mutation, validate IDs and dates, and prevent cross-user goal/task references. Derive progress from task states rather than trusting a client percentage.

### 10.4 AI planning, scheduling, and re-planning

- **Frontend:** Implemented **Generate AI Plan** action on goal details, loading/error/success feedback, request de-duplication, and task/progress refresh. A plan preview/editor, regeneration and approval controls, schedule-conflict display, and re-planning review remain planned.
- **Backend/API:** Implemented authenticated `POST /api/ai/generate-plan` and `POST /api/ai/generate-plan/fast`. Keep Gemini and Cloudflare requests, credentials, and function declarations in backend services, not client code.
- **Data:** Validated output is persisted as existing `Task` records. Internal request/batch indexes on tasks provide idempotency and are excluded from API output. No duplicate goal/task model was introduced.
- **Integrations/dependencies:** Gemini uses the official `@google/genai` Gemini GenerateContent API and Gemini Helium model (`gemini-helium`); Cloudflare uses `@cf/google/gemma-4-26b-a4b-it` by default. `GEMINI_API_KEY` or `CLOUDFLARE_ACCOUNT_ID` plus `CLOUDFLARE_API_TOKEN` is optional at startup and required only for its matching planner. Automated tests mock both providers and MongoDB, without paid/provider requests. Use Node.js 22 or newer.
- **Security/performance:** Send only goal details and a bounded set of the owner's tasks to Gemini; validate model output; enforce per-user ownership; protect the key server-side; use CSRF protection; apply no application-level request timeout or timer-driven abort; retry at most once for HTTP 408/5xx responses, but do not retry HTTP 429 quota/rate-limit responses, genuine connection/transport timeouts, authentication, or validation errors; and enforce task-count/date/priority rules and idempotency. Safe provider diagnostics include error class, status/code when available, timeout classification, attempts, and Gemini duration; they exclude prompts, credentials, and user data. Duration logs also cover validation, persistence, and total request timings. A separate user approval step remains a product gap.
- **Security/performance:** Cloudflare credentials remain server-only; validate the required function call and exact task shape, enforce owner and goal date boundaries, use CSRF and provider-scoped idempotency, cap the request at 20 seconds, and do not retry. Never log tokens or authorization headers. Gemini has no application-level request timeout; genuine provider and transport errors continue to be handled. A separate user approval step remains a product gap.

### 10.5 Reminders and notifications

- **Frontend:** Notification centre, read/unread state, reminder preferences, and email preference controls.
- **Backend/API:** Notification listing/read endpoints and a reminder service that selects tasks due on the user's current local day.
- **Data:** `Notification` with owner, type, resource reference, created/read timestamps. Tasks and user preferences provide due dates and preferred reminder time. Add a delivery/idempotency record or equivalent to prevent duplicate sends.
- **Integrations/dependencies:** Required `node-cron` and Nodemailer/SMTP. AI briefing reuses this pipeline at P2.
- **Security:** Keep SMTP credentials server-side, validate destination email from the account, respect the user's timezone, avoid duplicate sends, and do not leak another user's task details.

### 10.6 Productivity analytics

- **Frontend:** Summary cards, historical views, trend visualizations, heatmap, and streak display, introduced incrementally.
- **Backend/API:** User-scoped aggregation endpoints for periods and goal/task history.
- **Data:** Current `Task` state supports basic counts. Accurate completion history and planned-versus-completed trends need immutable `TaskActivity` events or an equivalent history strategy.
- **Integrations/dependencies:** Start with server aggregation and native CSS/SVG. Select a chart library only if real analytics needs justify its additional bundle and maintenance cost.
- **Security:** Aggregate only authenticated-user records; define timezone and metric semantics; avoid presenting incomplete history as accurate trends.

### 10.7 Attachments and profile images

- **Frontend:** Upload controls, attachment list, file type/size feedback, and image preview.
- **Backend/API:** Authenticated upload authorization and metadata endpoints; use short-lived signed URLs or a controlled upload proxy.
- **Data:** `Attachment` metadata with owner, goal/task reference, storage key, verified MIME type, size, and timestamps. Do not store large binary content in MongoDB.
- **Integrations/dependencies:** Choose a managed cloud object-storage provider during P2 implementation; its SDK is justified only when the provider is selected.
- **Security:** Enforce allowlisted file types and size limits, use opaque keys and short-lived URLs, verify ownership on every download, and plan cleanup on deletion.

### 10.8 Calendar and export

- **Frontend:** Schedule/calendar views and an export action.
- **Backend/API:** User-scoped calendar data and `.ics` generation/download endpoint.
- **Data:** Task due date, optional start/end time, status, and timezone context.
- **Integrations/dependencies:** Generate the standard `.ics` format in the backend; do not add a calendar provider integration for the initial export.
- **Security:** Export only the requesting user's tasks; escape ICS content and avoid exposing internal IDs or private fields.

### 10.9 Preferences, support, and account lifecycle

- **Frontend:** Settings/profile subsections, policy/support links, logout confirmation, and later deletion/export flows.
- **Backend/API:** Authenticated profile/preferences updates; later account deletion and export jobs.
- **Data:** User preference fields; account lifecycle records only if needed for a defined workflow.
- **Integrations/dependencies:** Existing stack should cover the initial settings. Add a storage/export dependency only when the chosen implementation requires it.
- **Security:** Validate timezone/language values, protect account changes, require re-authentication or confirmation for sensitive lifecycle actions, and scope exports/deletion to the owner.

### 10.10 Deployment and configuration

- **Frontend:** Vercel deployment; expose only public `VITE_*` configuration.
- **Backend/API:** Render deployment; REST API, health checks, production CORS origin, and secret environment variables.
- **Data/integrations:** MongoDB Atlas, Gemini, SMTP, and later object storage remain server-side integrations.
- **Dependencies:** Keep the mandated technology stack. Add only feature-specific dependencies with a documented purpose.
- **Security:** Never place secrets in client environment variables, commits, logs, or error responses. Configure production CORS narrowly and verify deployed secrets separately.

### 10.11 Suggested data ownership and date conventions

- Every user-owned `Goal`, `Task`, `Notification`, and `Attachment` has an owner reference.
- A task may have an optional goal reference but never a team/employee owner.
- Store task due days in a timezone-safe representation (for example, a date-only `YYYY-MM-DD` value plus the user's IANA timezone context). Store scheduled instants consistently and retain the timezone used to display them.
- Use immutable activity/history records if analytics need to reconstruct prior completion and schedule states.
- Suggested indexes include normalized unique user email and owner/date, owner/status, and owner/goal task queries. Confirm indexes against actual query patterns during implementation.

## 11. Original assignment compliance checklist

These are final-project acceptance requirements, not claims of current implementation. All remain mandatory unless explicitly marked bonus.

### Required stack — Mandatory

- [ ] React with Vite frontend.
- [ ] Node.js with Express backend.
- [ ] MongoDB Atlas with Mongoose.
- [ ] JWT authentication.
- [ ] bcrypt password hashing.
- [ ] Gemini API with function calling named `create_tasks`.
- [ ] node-cron scheduled automation.
- [ ] Nodemailer email.
- [ ] Vercel frontend deployment.
- [ ] Render backend deployment.

### Five mandatory features

- [ ] User enters a goal and receives an AI-generated task plan.
- [ ] Tasks are displayed by date and can be marked completed.
- [ ] Users can edit and delete tasks.
- [ ] Each goal displays a progress bar.
- [ ] Daily automated email reminders are sent for tasks due that day.

### Gemini workflow — Mandatory

- [ ] Accept the user's goal and today's date.
- [ ] Send both to Gemini with a `create_tasks` function definition.
- [ ] Receive structured task titles and dates.
- [ ] Validate the generated tasks.
- [ ] Save approved, validated tasks in MongoDB.
- [ ] Return/display the generated plan in the frontend.

### Accounts, persistence, and API — Mandatory

- [ ] Signup and login.
- [ ] Secure password hashing and JWT-protected routes.
- [ ] Persistent user, goal, and task data.
- [ ] REST API endpoints.
- [ ] Credentials stored in environment variables, never in source/client bundles.

### Submission — Mandatory

- [ ] GitHub repository.
- [ ] Live application.
- [ ] Two-minute demonstration video.
- [ ] README with screenshots, installation instructions, technology explanation, and AI workflow explanation.

### Bonus

- [ ] AI-assisted re-planning of missed tasks.
- [ ] `.ics` calendar export.

## 12. Features intentionally excluded

- Employee management, employee task assignment, employee performance reporting, meetings, team collaboration, and shared workspaces.
- Apple, Facebook, and phone-number authentication in the initial product.
- Automatic AI changes to a saved schedule without user review/approval.
- Storing large file binaries directly in MongoDB.
- Treating sample design-system values as real user statistics.
- Implementing any product business logic as part of this specification document task.

## 13. Decisions to resolve before the relevant implementation phase

- Select the final JWT transport and CSRF strategy for the Vercel/Render origin arrangement.
- Select an object-storage provider and upload limits before attachments/profile images.
- Finalize default timezone/reminder-time behavior and daylight-saving handling before scheduled reminders.
- Define the deletion policy for goals with associated tasks.
- Define metric formulas, history retention, and streak rules before analytics.
- Confirm Gemini model/function schema, task-count limits, retry behavior, and user-facing fallback before AI planning.

These decisions do not change the original assignment requirements and should be resolved in their feature phase rather than by adding dependencies or implementation now.
