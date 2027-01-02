# FINIT — TaskPilot

FINIT is an AI-powered productivity SaaS application. Its product, TaskPilot, helps users turn goals into dated tasks and track progress.

The backend requires Node.js 22 or newer for the official Google GenAI SDK.

## Development foundation

- `client/` — React and Vite frontend (JavaScript)
- `server/` — Node.js and Express REST API
- `docs/PROJECT_REQUIREMENTS.md` — permanent assignment requirements checklist

The frontend root (`/`) is a responsive TaskPilot product preview with an animated Neural Vortex and a local-only goal sandbox. The sandbox generates sample tasks in browser memory; it does not call an AI provider or persist its sample data. Sign-up and login use the Express authentication API, and the protected dashboard, goals, goal details, and tasks pages use the MongoDB-backed API. **Generate AI Plan** uses Cloudflare Workers AI; Gemini is reserved for AI-assisted rescheduling of overdue tasks. Daily task reminders use the backend scheduler and configured SMTP service. Authenticated users can export dated tasks and goal deadlines as an all-day `.ics` calendar; no external calendar-provider integration is required. The reusable design system is available at `/design-system`, and the original foundation/health diagnostic is available at `/foundation` during development.

## Run locally

Install dependencies once in each application folder:

```powershell
Set-Location .\client
npm install
Set-Location ..\server
npm install
```

Run the backend security tests (they do not require Atlas credentials):

```powershell
Set-Location .\server
npm test
```

Run the frontend and backend in separate terminals:

```powershell
# Terminal 1
Set-Location .\client
npm run dev
```

```powershell
# Terminal 2
Set-Location .\server
npm run dev
```

The frontend is available at `http://localhost:5173`. The backend health endpoint is `http://localhost:5000/api/health`.

If `server/.env` does not exist, copy `server/.env.example` to create it. Otherwise preserve its existing values and add or update the required variables:

- `MONGODB_URI` to your MongoDB Atlas connection string.
- `JWT_SECRET` to a locally generated random secret of at least 32 bytes.
- `GEMINI_API_KEY` to a Gemini API key from Google AI Studio to enable missed-task rescheduling only.
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` to enable **Generate AI Plan**.
- `CLOUDFLARE_AI_MODEL` to select the Workers AI model; it defaults to `@cf/google/gemma-4-26b-a4b-it`.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` to enable password recovery, email verification, daily task digests, and individual task reminders. SMTP is optional for the rest of the API, but all six values must be supplied together; password recovery and verification requests return HTTP 503, and reminders are disabled while SMTP is unconfigured.
- `TASK_REMINDER_HOUR` to choose the local reminder hour from 0 through 23. It defaults to 8:00 AM.

The API refuses to start if the MongoDB URI or JWT secret is missing or invalid. Cloudflare configuration is checked when a plan is requested; Gemini configuration is checked only when an overdue task is rescheduled with AI. `POST /api/ai/generate-plan` and the backward-compatible `/api/ai/generate-plan/fast` both use Cloudflare. Gemini is used only by the missed-task rescheduling proposal. Keep credentials only in the ignored `server/.env`; never paste them into source code, the client environment, commits, or chat. `CLIENT_URL` must exactly match the frontend origin. The production API uses secure cross-site cookies; keep the production CORS origin restricted to the deployed frontend. Never use a `VITE_` variable for an AI credential.

When SMTP is configured, the backend runs one scheduler every minute. It checks users' local times using their `timezone` field; missing or invalid timezones fall back to `Asia/Kolkata`. Only accounts with `isEmailVerified` set to `true` and a valid email address are eligible.

The daily digest remains configured by `TASK_REMINDER_HOUR` (default 8:00 AM) and contains the user's pending, incomplete tasks due on their current local date. Separately, a task can have an optional individual email reminder time, entered in 24-hour `HH:mm` format in the user's timezone. An individual reminder is sent on that task's date-only due date; its time is not stored as a UTC timestamp. Tasks without a due date cannot have a reminder. Completed, deleted, disabled, overdue, or already-passed reminders are not sent, and missed first attempts are not caught up later. After a delivery failure, up to five attempts use increasing backoff, but retries stop when that occurrence's local calendar date ends. If a digest and individual reminder are due together, they are separate emails with separate delivery records.

New signups default to unverified and receive a verification link by email. Links contain a cryptographically random token, expire after 24 hours, and are single-use; only a SHA-256 hash is stored in MongoDB. Authenticated users can resend a link with `POST /api/auth/verification/resend` (60-second per-account cooldown); `GET /api/auth/verification/status` reports the signed-in user's status. The public `POST /api/auth/verify-email` endpoint consumes the token and marks the account verified only after a valid, unexpired challenge is found. Invalid, expired, and reused tokens receive the same response. Verification email delivery has only been tested with mocked SMTP, not a live mail server.

Daily digest delivery state is stored in MongoDB with a unique user/local-date key. Individual delivery state uses a separate collection with a unique user/task/local-date/reminder-time key. Concurrent runs share atomic claims, successful sends are recorded only after SMTP resolves, and SMTP failures are tracked for controlled retries. A process failure after SMTP accepts a message but before MongoDB records success can still result in a later retry and duplicate email; SMTP and MongoDB cannot provide a shared exactly-once transaction. Daily and individual reminder delivery have only been tested with mocked SMTP, not a live mail server. Mongoose creates the individual-delivery collection and indexes when the backend connects; no manual data migration or additional environment variable is required.

Authentication endpoints are `POST /api/auth/signup`, `POST /api/auth/register` (backward-compatible alias), `POST /api/auth/login`, `GET /api/auth/me`, and `POST /api/auth/logout`. Registration and login are rate-limited, and state-changing requests use origin-checked CSRF protection. A seven-day JWT is kept in an HTTP-only cookie; the browser does not store it in local storage. The client checks `/api/auth/me` when its auth provider mounts, and protected routes redirect unauthenticated users to sign in. Development cookies use `SameSite=Lax`; production cookies use `SameSite=None; Secure` for cross-site deployments.

Logout clears the session cookie in the current browser. The API does not maintain a JWT denylist: a previously copied token remains valid until its seven-day expiry. Immediate server-side revocation would require stateful token tracking and is not part of this phase.

Goal endpoints are `GET/POST /api/goals` and `GET/PUT/DELETE /api/goals/:id`. Task endpoints are `GET/POST /api/tasks`, `GET/PUT/DELETE /api/tasks/:id`, and `PATCH /api/tasks/:id/complete` or `/undo`. Every resource endpoint requires the session cookie; mutations also require the CSRF token. Deleting a goal verifies ownership and removes its associated tasks and individual task-reminder delivery records; MongoDB transactions are used where supported, with an ordered cleanup fallback for standalone deployments. Progress is calculated from the authenticated owner's tasks and is never stored as a user-editable percentage. Due dates are date-only `YYYY-MM-DD` strings to avoid UTC timestamp shifts.

### AI goal planning

Goal details offer **Generate AI Plan** through Cloudflare Workers AI. The request is authenticated, bound to the currently selected goal, protected by CSRF, and uses an idempotency key. The server validates the generated tasks before persisting them and refreshing goal progress.

Both planners accept an optional exact count (1–25), position-specific task titles, and additional instructions for unspecified tasks. The backend validates count, requested positions, dates, and duplicates before saving; it retries once when count or position constraints are missed, then rejects the plan without persistence.

**Ask AI to adjust tasks** uses Cloudflare to create a preview for additions, updates, removals, or rescheduling. Task numbers are 1-based and match the displayed goal task order. Completed tasks are protected, and no changes are applied until approval. Approval previews expire after five minutes and are rejected if the goal or task list changes.

**Generate AI Plan** sends the goal and up to 20 existing task summaries to the server-side Cloudflare Workers AI chat-completions endpoint at `https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1/chat/completions`. It uses `CLOUDFLARE_AI_MODEL` (default `@cf/google/gemma-4-26b-a4b-it`), Bearer authentication, and a required `create_tasks` function tool whose arguments contain `{ "tasks": [{ "title": "...", "date": "YYYY-MM-DD" }] }`. The server has a bounded 20-second timeout and no retry loop. It rejects malformed function calls, invalid dates, duplicate task titles, dates outside the remaining goal period, and empty or oversized task lists before saving. New Cloudflare tasks use the existing `Task` schema and its default description/priority values. Provider errors are mapped to safe user-facing errors; API credentials and authorization headers are never logged or sent to the frontend.

To configure it, set `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and optionally `CLOUDFLARE_AI_MODEL` in the ignored `server/.env`. The model default is `@cf/google/gemma-4-26b-a4b-it`. Keep the Cloudflare token restricted to the necessary account permissions and server-side only. Automated tests mock Cloudflare responses; the feature is not considered live-verified unless the authenticated application endpoint has been tested with real configuration.

### Gemini missed-task rescheduling

An incomplete overdue task in a goal can be rescheduled through **Reschedule with AI**. The user chooses a new local date and may add instructions. `POST /api/ai/task-changes/reschedule-propose` verifies ownership, task status, overdue status in the account timezone, and the requested date before asking Gemini for a structured proposal. By default, only the selected task moves; broader changes are allowed only when requested. The proposal is validated and displayed without writing to MongoDB. Approval uses the existing task-change token and atomic apply flow; tokens expire after five minutes and become invalid if the goal or task list changes. Completed tasks, task IDs, task order, and the goal deadline are preserved.

Rescheduling changes only due dates, preserving any configured individual reminder time. Individual reminder deliveries are keyed by task, scheduled date, and time, so the new date is a distinct occurrence and old delivery state cannot block it. Gemini credentials stay on the backend in `GEMINI_API_KEY` and are never returned to the client. Automated tests use a mocked Gemini client and do not make external or paid AI requests; real Gemini rescheduling has not been verified unless explicitly run against the authenticated application with real configuration.

The backend test suite mocks Gemini and MongoDB; it makes no paid or external AI requests and does not verify a live Atlas connection. Run `npm test` in both `server/` and `client/`, and `npm run build` in `client/`. No lint script is currently configured.

`client/.env.example` can be copied to `client/.env` for local API and canonical-site configuration. The development server defaults to `http://localhost:5000/api`; production builds require `VITE_API_URL` to point to the deployed API base (including `/api`). Set `VITE_SITE_URL` to the public frontend origin to generate a canonical URL for the landing page. Both are public client settings, not secrets. Never commit `.env` files or put server credentials in the client.

### Calendar export

`GET /api/calendar/export.ics` downloads the signed-in user's dated tasks and goal deadlines. Pass an optional `goalId` query parameter to export one owned goal and its tasks. The endpoint authenticates the session, scopes every query to that user, returns 404 for a goal owned by someone else, and avoids exposing database IDs in event UIDs. Since tasks store date-only due dates rather than start/end instants, events use RFC 5545 all-day dates with an exclusive next-day `DTEND`; the calendar includes the account's effective IANA timezone as metadata and does not shift dates or invent event times.

### Deployment preparation

The repository includes a Vercel SPA fallback in `client/vercel.json` and a Render Blueprint in `render.yaml`. These are configuration templates; no application has been deployed and no provider domains or credentials are included.

- **Vercel:** set the project root to `client`, build with `npm run build`, and publish `dist`. Configure `VITE_API_URL` as the full API URL ending in `/api`; optionally set `VITE_SITE_URL` to the frontend origin for the landing-page canonical URL.
- **Render:** use the root `render.yaml` Blueprint. Supply `MONGODB_URI` and the exact frontend origin for `CLIENT_URL`; the Blueprint generates `JWT_SECRET` and prompts for the Cloudflare account ID/token. Configure optional `GEMINI_API_KEY` for missed-task proposals and all six `SMTP_*` variables together for verification, password recovery, and reminders. Render supplies `PORT`.
- Keep `CLIENT_URL` equal to the browser-visible frontend origin. Production cookies are `SameSite=None; Secure`; browser third-party-cookie restrictions can affect default Vercel/Render cross-site hostnames. Prefer frontend/API custom domains under the same registrable domain or a same-origin API proxy, then verify signup, login, refresh, logout, and CSRF in the target browsers.
- `/api/health` reports database readiness. Add provider credentials only in their dashboards, then verify the live Atlas connection, AI endpoints, SMTP delivery, and health check separately. Local automated tests do not prove any of those external integrations.

The landing page has route-aware title/description/social metadata, an optional canonical URL, and a social-card image. Private routes are marked `noindex` after client routing; `robots.txt` disallows API paths while allowing crawlers to see page metadata.

See [docs/PROJECT_REQUIREMENTS.md](docs/PROJECT_REQUIREMENTS.md) for the mandatory features, technology stack, AI workflow, bonuses, and final submission checklist. See [docs/FEATURE_SPECIFICATION.md](docs/FEATURE_SPECIFICATION.md) for the product scope and planned architecture.
