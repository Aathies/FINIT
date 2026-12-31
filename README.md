# FINIT — TaskPilot

FINIT is an AI-powered productivity SaaS application. Its product, TaskPilot, helps users turn goals into dated tasks and track progress.

The backend requires Node.js 22 or newer for the official Google GenAI SDK.

## Development foundation

- `client/` — React and Vite frontend (JavaScript)
- `server/` — Node.js and Express REST API
- `docs/PROJECT_REQUIREMENTS.md` — permanent assignment requirements checklist

The frontend root (`/`) is a responsive TaskPilot product preview with an animated Neural Vortex and a local-only goal sandbox. The sandbox generates sample tasks in browser memory; it does not call an AI provider or persist its sample data. Sign-up and login use the Express authentication API, and the protected dashboard, goals, goal details, and tasks pages use the MongoDB-backed API. Goal details offer authenticated Gemini and Cloudflare Workers AI task-planning options. The reusable design system is available at `/design-system`, and the original foundation/health diagnostic is available at `/foundation` during development. Email reminders and calendar integrations are not implemented.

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
- `GEMINI_API_KEY` to a Gemini API key from Google AI Studio to enable AI planning.
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` to enable Fast AI Generator.
- `CLOUDFLARE_AI_MODEL` to select the Workers AI model; it defaults to `@cf/google/gemma-4-26b-a4b-it`.

The API refuses to start if the MongoDB URI or JWT secret is missing or invalid. AI provider configuration is checked when the corresponding plan is requested, so either or both planners can be configured independently. Gemini uses `POST /api/ai/generate-plan`; Fast AI Generator uses `POST /api/ai/generate-plan/fast`. Keep credentials only in the ignored `server/.env`; never paste them into source code, the client environment, commits, or chat. `CLIENT_URL` must exactly match the frontend origin. The production API uses secure cross-site cookies; keep the production CORS origin restricted to the deployed frontend. Never use a `VITE_` variable for an AI credential.

Authentication endpoints are `POST /api/auth/signup`, `POST /api/auth/register` (backward-compatible alias), `POST /api/auth/login`, `GET /api/auth/me`, and `POST /api/auth/logout`. Registration and login are rate-limited, and state-changing requests use origin-checked CSRF protection. A seven-day JWT is kept in an HTTP-only cookie; the browser does not store it in local storage. The client checks `/api/auth/me` when its auth provider mounts, and protected routes redirect unauthenticated users to sign in. Development cookies use `SameSite=Lax`; production cookies use `SameSite=None; Secure` for cross-site deployments.

Logout clears the session cookie in the current browser. The API does not maintain a JWT denylist: a previously copied token remains valid until its seven-day expiry. Immediate server-side revocation would require stateful token tracking and is not part of this phase.

Goal endpoints are `GET/POST /api/goals` and `GET/PUT/DELETE /api/goals/:id`. Task endpoints are `GET/POST /api/tasks`, `GET/PUT/DELETE /api/tasks/:id`, and `PATCH /api/tasks/:id/complete` or `/undo`. Every resource endpoint requires the session cookie; mutations also require the CSRF token. Goal deletion is refused while it has associated tasks; move or delete those tasks first. Progress is calculated from the authenticated owner's tasks and is never stored as a user-editable percentage. Due dates are date-only `YYYY-MM-DD` strings to avoid UTC timestamp shifts.

### AI goal planning

Goal details offer both **Generate AI Plan** (Gemini) and **Fast AI Generator** (Cloudflare Workers AI). Each action is authenticated, bound to the currently selected goal, protected by CSRF, and uses an idempotency key. Both persist validated tasks to MongoDB and refresh goal progress; the buttons cannot submit competing plans at the same time.

Fast AI Generator sends the goal and up to 20 existing task summaries to the server-side Cloudflare Workers AI chat-completions endpoint at `https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1/chat/completions`. It uses `CLOUDFLARE_AI_MODEL` (default `@cf/google/gemma-4-26b-a4b-it`), Bearer authentication, and a required `create_tasks` function tool whose arguments contain `{ "tasks": [{ "title": "...", "date": "YYYY-MM-DD" }] }`. The server has a bounded 20-second timeout and no retry loop. It rejects malformed function calls, invalid dates, duplicate task titles, dates outside the remaining goal period, and empty or oversized task lists before saving. New Cloudflare tasks use the existing `Task` schema and its default description/priority values. Fast-provider errors are mapped to safe user-facing errors; API credentials and authorization headers are never logged or sent to the frontend.

To configure it, set `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and optionally `CLOUDFLARE_AI_MODEL` in the ignored `server/.env`. The model default is `@cf/google/gemma-4-26b-a4b-it`. Keep the Cloudflare token restricted to the necessary account permissions and server-side only. Automated tests mock Cloudflare responses; the feature is not considered live-verified unless the authenticated application endpoint has been tested with real configuration.

### Gemini goal planning

On a goal details page, **Generate AI Plan** sends `POST /api/ai/generate-plan` with `{ "goalId": "<goal-id>" }`, the session cookie, a CSRF token, and a UUID `Idempotency-Key`. The backend checks ownership, supplies the current date using the account timezone (never a frontend date), and includes at most 20 existing task titles, dates, and statuses as context. It calls the official `@google/genai` Gemini GenerateContent API with the centralized `gemini-helium` model, minimal thinking, a 4096-token output cap, and a required `create_tasks` function call using `toolConfig.functionCallingConfig` in `ANY` mode. The application sets no per-request or overall timeout and sends no timeout-based abort signal; a request may remain pending until Gemini or the underlying transport responds or terminates it. This does not imply Google's infrastructure has no deadlines. SDK retries are disabled and automatic continuation is disabled. The application allows at most one retry for HTTP 408 and 5xx responses; HTTP 429 quota/rate-limit responses are returned immediately and are not retried. Genuine connection and transport-timeout failures, authentication errors, and validation errors are not retried. Retry-After is honored up to 1.5 seconds for retryable failures. Safe failure diagnostics include provider error class, status/code when available, timeout classification, attempt count, and Gemini duration without logging prompts or credentials. A normal text response or malformed function call is rejected. Server-side validation rejects malformed, duplicate, past, out-of-period, or excessive task lists before persistence.

If Gemini reports `RESOURCE_EXHAUSTED`, check quota for the Google project that owns the key in [AI Studio rate limits](https://aistudio.google.com/rate-limit). Creating another key in the same exhausted project does not restore project quota; use a Google project with available Gemini quota, then set `GEMINI_API_KEY` in `server/.env`. Whether billing is required depends on the project, model, and available quota tier; the provider response must be checked for the exact quota and billing requirement. Never place the key in client configuration, source control, or chat.

Validated tasks are inserted together in a MongoDB transaction and associated with the authenticated user and goal. A unique task index makes concurrent retries with the same idempotency key save only one batch; the repeated request returns the already-created tasks. The endpoint returns `{ "success": true, "replayed": false, "tasks": [...] }` with HTTP 201 for a new plan, or HTTP 200 and `"replayed": true` for an idempotent retry. Duration-only server logs report Gemini, validation, task-persistence, and total endpoint timings without logging prompts, credentials, or user data. Provider, timeout, quota, invalid-plan, and save errors return safe API messages. A separate preview/edit/approval step is not currently implemented; generated tasks are saved after the user explicitly selects the action.

The backend test suite mocks Gemini and MongoDB; it makes no paid or external AI requests and does not verify a live Atlas connection. Run `npm test` in `server/` and `npm run build` in `client/`. No lint script is currently configured.

`client/.env.example` can be copied to `client/.env` if you need to override the local API URL. Never commit `.env` files or put server credentials in the client.

See [docs/PROJECT_REQUIREMENTS.md](docs/PROJECT_REQUIREMENTS.md) for the mandatory features, technology stack, AI workflow, bonuses, and final submission checklist. See [docs/FEATURE_SPECIFICATION.md](docs/FEATURE_SPECIFICATION.md) for the product scope and planned architecture.
