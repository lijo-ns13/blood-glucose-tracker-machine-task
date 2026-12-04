# Sweety — Blood Glucose Tracker

Sweety is a full-stack web application for recording daily blood glucose readings and reviewing personal trends. It combines a protected React dashboard with a layered TypeScript/Express API backed by PostgreSQL and Prisma.

> **Health note:** Sweety is a personal tracking tool, not a medical device or a substitute for professional medical advice.

## What it does

- Verify email with a time-limited, six-digit code before signing in; keep the dashboard behind JWT authentication.
- Record up to four readings per day: **Morning**, **Afternoon**, **Evening**, and **Night**.
- Create and edit readings for today. A user can only read or change their own data.
- Browse paginated reading history and filter the API by date, date range, month/year, or slot.
- Explore an interactive glucose chart with daily, Monday-based weekly, monthly, and custom date-range views, period comparisons, and daily summaries.
- Validate API inputs with Zod and enforce one reading per user/date/slot in the database.
- Send timezone-aware BullMQ email reminders when a daily reading slot is still empty.

## Technology

| Area             | Stack                                                        |
| ---------------- | ------------------------------------------------------------ |
| Frontend         | React 19, TypeScript, Vite, Recharts, responsive CSS         |
| Frontend testing | Vitest, React Testing Library, `user-event`, Jest DOM, jsdom |
| Backend          | Node.js, Express, TypeScript, Zod                            |
| Data             | PostgreSQL, Prisma ORM                                       |
| Cache and jobs   | Redis (report cache and BullMQ reminder queue)               |
| Email            | Nodemailer (account verification and scheduled reminders)    |
| Authentication   | JWT bearer tokens, bcrypt                                    |
| Backend quality  | Vitest, Jest, ESLint, TypeScript                             |

## Architecture

The backend follows a feature-based layered design:

```text
HTTP request
  -> route and middleware (authentication, Zod validation)
  -> controller
  -> service (business rules)
  -> repository (Prisma queries)
  -> PostgreSQL
```

DTOs and mappers keep API responses separate from database models. Reading queries apply authenticated ownership and filters in PostgreSQL, rather than loading records and filtering them in application memory.

```text
.
├── backend/
│   ├── prisma/                 # Prisma schema and migrations
│   ├── src/modules/
│   │   ├── auth/               # Registration, login, current-user endpoint
│   │   ├── readings/           # Reading list, create, and update
│   │   └── reports/            # User-scoped period and date-range analytics
│   └── tests/
└── frontend/
    └── src/
        ├── features/auth/
        ├── features/dashboard/
        └── features/readings/
```

## Requirements

- Node.js **20.19 or newer**
- npm
- PostgreSQL 14 or newer

## Run locally

### Run the backend with Docker Compose

The Compose stack runs the backend API, PostgreSQL, Redis, and a separate reminder worker.
PostgreSQL and Redis data are stored in named volumes.

Copy the Docker-specific example file without changing your existing `backend/.env`:

```powershell
Copy-Item .env.docker.example .env.docker
```

Edit `.env.docker` before use. Set a private `JWT_SECRET` of at least 32 characters and use a
strong local `POSTGRES_PASSWORD`; keep that password consistent with the password in
`DATABASE_URL`. This file is ignored by Git. The example is for local development, not
production secret management.

Docker environment variables:

| Variable                                                                                                            | Purpose                                                        |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`                                                                 | Initialize the PostgreSQL container                            |
| `DATABASE_URL`                                                                                                      | Backend connection string; use hostname `postgres`             |
| `REDIS_URL`                                                                                                         | Backend Redis URL; use hostname `redis`                        |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`                                                                        | BullMQ Redis connection                                        |
| `APP_TIMEZONE`                                                                                                      | Reminder timezone; defaults to `Asia/Kolkata`                  |
| `REMINDER_MORNING_TIME`, `REMINDER_AFTER_BREAKFAST_TIME`, `REMINDER_AFTER_LUNCH_TIME`, `REMINDER_AFTER_DINNER_TIME` | Local reminder times in `HH:mm`                                |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`                                  | SMTP settings for verification email and the reminder worker   |
| `OTP_EXPIRY_MINUTES`, `OTP_RESEND_COOLDOWN_SECONDS`, `OTP_MAX_ATTEMPTS`, `OTP_MAX_RESENDS_PER_HOUR`                 | Verification-code expiry and abuse limits                      |
| `NODE_ENV`, `PORT`                                                                                                  | Backend runtime mode and container port                        |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `BCRYPT_SALT_ROUNDS`                                                                | Authentication and password hashing                            |
| `CLIENT_URL`                                                                                                        | Allowed browser origin for CORS                                |
| `POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`, `API_HOST_PORT`                                                            | Optional host port mappings (defaults: `5432`, `6379`, `3000`) |

Build the API image and start the database/cache first:

```powershell
docker compose --env-file .env.docker config
docker compose --env-file .env.docker build
docker compose --env-file .env.docker up -d postgres redis
```

After PostgreSQL is healthy, apply the checked-in migrations once, then start the API:

```powershell
docker compose --env-file .env.docker run --rm migrate
docker compose --env-file .env.docker up -d
docker compose --env-file .env.docker ps
Invoke-RestMethod http://localhost:3000/health
```

The one-shot `migrate` service uses the build stage, which contains the Prisma CLI. The runtime
API image intentionally contains only production dependencies, so migrations are not run from
the API startup or through `docker compose exec backend`. The migration command uses
`prisma migrate deploy`, never `prisma migrate dev`.

Set the SMTP credentials in `.env.docker` before registering users or starting the reminder
worker. The API can start without SMTP configured, but registration email delivery requires it.
If Redis password authentication is enabled, keep `REDIS_URL` aligned with `REDIS_PASSWORD` for
the report cache.
Useful operations:

```powershell
docker compose --env-file .env.docker logs -f backend
docker compose --env-file .env.docker exec redis redis-cli ping
docker compose --env-file .env.docker exec postgres psql -U sweety -d sweety
docker compose --env-file .env.docker up -d postgres redis
docker compose --env-file .env.docker up -d backend
docker compose --env-file .env.docker build backend
docker compose --env-file .env.docker down
```

PostgreSQL is available to local tools at `localhost:5432` by default and Redis at
`localhost:6379`. If those host ports are already in use, set `POSTGRES_HOST_PORT` or
`REDIS_HOST_PORT` in `.env.docker`; the API host port is configurable with `API_HOST_PORT`.
Container-to-container connections use `postgres:5432` and `redis:6379`. The PostgreSQL
password for `psql` is the value of `POSTGRES_PASSWORD` in `.env.docker`. `down` preserves
named volumes; `docker compose down -v` deletes the database and Redis data.

To run only the API and its required dependencies, start PostgreSQL and Redis, run the migration
command above, then use `up -d backend`. After backend source changes, run `docker compose
--env-file .env.docker build backend` and `docker compose --env-file .env.docker up -d backend`.
The `reminder-worker` service registers recurring jobs and consumes reminder jobs. To run it
outside Compose, configure SMTP in `backend\.env`, start Redis and PostgreSQL, then start it in a
separate terminal:

```powershell
Set-Location .\backend
npm run reminders:worker
```

Default reminders are 10:00 Morning (fasting), 11:00 After breakfast, 15:00 After lunch, and
21:00 After dinner, in `APP_TIMEZONE`. The worker checks PostgreSQL immediately before delivery.
A unique database record per user/date/slot and deterministic queue IDs prevent repeat delivery
across worker instances and restarts. Failed email jobs retry with exponential backoff.

### 1. Configure PostgreSQL

Create a PostgreSQL database (for example, `sweety`) and make sure the database server is running.

### 2. Configure and run the backend

In PowerShell:

```powershell
Set-Location .\backend
npm install
Copy-Item .env.example .env
```

Edit `backend\.env` and set `DATABASE_URL` to your PostgreSQL connection string. Replace the example `JWT_SECRET` with a private random secret of at least 32 characters. The example defaults are:

| Variable                                                                                                            | Purpose                                           | Default                                     |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------- |
| `PORT`                                                                                                              | API port                                          | `3000`                                      |
| `DATABASE_URL`                                                                                                      | PostgreSQL connection                             | Local `sweety` database                     |
| `REDIS_URL`                                                                                                         | Optional report cache                             | `redis://localhost:6379`                    |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`                                                                        | BullMQ Redis connection                           | `localhost:6379`                            |
| `APP_TIMEZONE`                                                                                                      | Reminder timezone                                 | `Asia/Kolkata`                              |
| `REMINDER_MORNING_TIME`, `REMINDER_AFTER_BREAKFAST_TIME`, `REMINDER_AFTER_LUNCH_TIME`, `REMINDER_AFTER_DINNER_TIME` | Local reminder times                              | `10:00`, `11:00`, `15:00`, `21:00`          |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`                                  | SMTP settings for verification and reminder email | Gmail host, port `587`, `SMTP_SECURE=false` |
| `OTP_EXPIRY_MINUTES`                                                                                                | Verification-code lifetime                        | `5`                                         |
| `OTP_RESEND_COOLDOWN_SECONDS`                                                                                       | Minimum time between code resends                 | `60`                                        |
| `OTP_MAX_ATTEMPTS`                                                                                                  | Incorrect verification codes allowed per OTP      | `5`                                         |
| `OTP_MAX_RESENDS_PER_HOUR`                                                                                          | Resends allowed per account in an hour            | `5`                                         |
| `JWT_SECRET`                                                                                                        | Token signing secret                              | Replace before use                          |
| `JWT_EXPIRES_IN`                                                                                                    | Access-token lifetime                             | `1h`                                        |
| `BCRYPT_SALT_ROUNDS`                                                                                                | Password hashing work factor                      | `12`                                        |
| `CLIENT_URL`                                                                                                        | Allowed frontend origin                           | `http://localhost:5173`                     |

Generate Prisma Client, apply the migrations, then start the API:

```powershell
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

Run reminder tests without Redis or SMTP:

```powershell
npm run test:readings -- --runTestsByPath tests/reminders/reminder.service.jest.ts tests/reminders/reminder.scheduler.jest.ts tests/reminders/reminder.worker.jest.ts
```

The backend listens on `http://localhost:3000` by default. Check it with:

```powershell
Invoke-RestMethod http://localhost:3000/health
```

### 3. Configure and run the frontend

Open a second PowerShell terminal:

```powershell
Set-Location .\frontend
npm install
Copy-Item .env.example .env
npm run dev
```

The frontend opens at `http://localhost:5173` and calls `http://localhost:3000/api/v1` by default. To use another API address, set `VITE_API_BASE_URL` in `frontend\.env`. The backend's `CLIENT_URL` must match the browser origin.

Create an account in the UI and verify the emailed code before signing in. The JWT is sent as a
bearer token on protected API requests. Existing accounts are kept verified by the migration;
new registrations must complete email verification.

## API

Base URL: `http://localhost:3000/api/v1`

Protected endpoints require:

```http
Authorization: Bearer <accessToken>
```

### Authentication

| Method | Endpoint                    | Purpose                                                   |
| ------ | --------------------------- | --------------------------------------------------------- |
| `POST` | `/auth/register`            | Create an unverified account and send a verification code |
| `POST` | `/auth/verify-email`        | Verify an account with `email` and six-digit `otp`        |
| `POST` | `/auth/resend-verification` | Request another code with `email`                         |
| `POST` | `/auth/login`               | Authenticate with `email` and `password`                  |
| `GET`  | `/auth/me`                  | Return the authenticated user's safe profile              |

Registration returns a safe `user` and code-expiry/cooldown information, but does not issue a
token. Submit the code to `/auth/verify-email`, then sign in to receive an access token.
Verification codes are stored as keyed hashes, expire after `OTP_EXPIRY_MINUTES`, and are
protected by database-atomic attempt/resend limits plus IP rate limiting. Resend responses do not
reveal whether an account exists. SMTP failures trigger cleanup of the unverified registration;
the resend flow remains available if cleanup cannot complete.

### Readings

| Method  | Endpoint        | Purpose                                                    |
| ------- | --------------- | ---------------------------------------------------------- |
| `GET`   | `/readings`     | Return the authenticated user's paginated readings         |
| `POST`  | `/readings`     | Create a reading for today                                 |
| `PATCH` | `/readings/:id` | Update one of the authenticated user's readings from today |

Create a reading (replace the date with today's `APP_TIMEZONE` calendar date):

```http
POST /api/v1/readings
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "date": "2026-12-03",
  "slot": "MORNING",
  "value": 110
}
```

Reading values must be whole numbers from **40–600 mg/dL**. Each user may record at most one reading for each slot per day, with four slots maximum. Duplicate slots return `409 DUPLICATE_SLOT`; exceeding the daily maximum returns `409 MAX_READINGS_PER_DAY`.

Update one of your readings recorded today:

```http
PATCH /api/v1/readings/<reading-id>
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "date": "2026-12-03",
  "slot": "EVENING",
  "value": 125
}
```

The request date must still be today's `APP_TIMEZONE` calendar date. A reading owned by another user is returned as not found.

#### List filters and pagination

| Query parameter        | Default | Description                                                |
| ---------------------- | ------- | ---------------------------------------------------------- |
| `page`                 | `1`     | Positive integer page number                               |
| `limit`                | `10`    | Positive integer page size, maximum `100`                  |
| `date`                 | —       | Calendar date in `YYYY-MM-DD`                              |
| `startDate`, `endDate` | —       | Inclusive date range; both are required                    |
| `month`, `year`        | —       | Calendar month and year; both are required                 |
| `slot`                 | —       | `MORNING`, `AFTERNOON`, `EVENING`, or `NIGHT`              |
| `sortBy`               | `date`  | Date sorting                                               |
| `sortOrder`            | `desc`  | `asc` or `desc`; an ID tie-breaker keeps pagination stable |

Examples:

```text
GET /api/v1/readings?page=1&limit=10
GET /api/v1/readings?date=2026-12-03
GET /api/v1/readings?startDate=2026-12-01&endDate=2026-12-03&slot=MORNING
GET /api/v1/readings?month=12&year=2026&slot=AFTERNOON&page=1&limit=20
GET /api/v1/readings?page=2&limit=10&sortOrder=asc
```

Dates must be real `YYYY-MM-DD` calendar dates and cannot be in the future. Month and year must be supplied together; years from 1900 through the current year are supported, and future months are rejected. The date, date-range, and month/year filter groups cannot be combined with one another. A `userId` query parameter is not accepted; ownership always comes from the authenticated JWT.

Successful list responses include:

```json
{
  "success": true,
  "message": "Glucose readings retrieved successfully",
  "data": {
    "readings": [],
    "pagination": {
      "currentPage": 1,
      "limit": 10,
      "totalRecords": 0,
      "totalPages": 0,
      "hasNextPage": false,
      "hasPreviousPage": false
    }
  }
}
```

### Reports

| Method | Endpoint                                           | Period                                                |
| ------ | -------------------------------------------------- | ----------------------------------------------------- |
| `GET`  | `/reports?period=day`                              | Today                                                 |
| `GET`  | `/reports?period=week`                             | Today and the previous six calendar days              |
| `GET`  | `/reports?period=month`                            | Current month to date                                 |
| `GET`  | `/reports?period=year`                             | Current month and the previous eleven calendar months |
| `GET`  | `/reports?period=custom&startDate=...&endDate=...` | Inclusive custom date range                           |

Reports are user-scoped and return ordered readings, inclusive date bounds, and `totalReadings`, `averageValue`, `minimumValue`, and `maximumValue`. The dashboard uses explicit `startDate` and `endDate` parameters to visualize selected periods without truncating results to the readings list page size:

```text
GET /reports?period=day&startDate=2026-12-03&endDate=2026-12-03
GET /reports?period=week&startDate=2026-11-30&endDate=2026-12-03
GET /reports?period=month&startDate=2026-12-01&endDate=2026-12-03
GET /reports?period=custom&startDate=2026-11-01&endDate=2026-11-15
```

Weeks begin on Monday. Date-only bounds are stored and queried as UTC calendar dates; reading timestamps are displayed in the browser's local timezone. Report DTOs are cached for five minutes in Redis and invalidated per user after successful reading changes. If Redis is unavailable, reports are calculated from PostgreSQL.

### Errors

Errors use a consistent JSON envelope. Validation errors include field-level details; domain conflicts include a machine-readable `code`.

```json
{
  "success": false,
  "message": "A reading for this slot already exists today.",
  "code": "DUPLICATE_SLOT"
}
```

## Latest verification

- Backend: 10 Vitest tests and 66 Jest tests passed, including email verification and reminder coverage.
- Frontend: 47 Vitest/React Testing Library tests passed.
- Reading-form coverage: **95.69% statements**, **92.63% branches**, **100% functions**, and **95.55% lines**.
- Backend and frontend typechecks, linters, production builds, and Prisma schema validation passed.
- Live Redis and SMTP checks were unavailable: Docker was not running, Redis was unreachable, and SMTP credentials were not configured.

## Tests and quality checks

Run backend checks from `backend\`:

```powershell
npm run typecheck
npm run lint
npm test
npm run test:readings
npm run build
```

Run frontend checks from `frontend\`:

```powershell
npm test
npm run test:coverage
npm run typecheck
npm run lint
npm run build
```

The reading-form tests cover accessible rendering, validation, create/update submission, loading and duplicate-submit behavior, and API error messages. Dashboard tests exercise the login-to-dashboard flow, API-backed reading creation, analytics periods, range navigation, and trend calculations.

## Assignment highlights

- **Security:** bearer-token authentication, password hashing, rate-limited auth endpoints, CORS/Helmet, strict validation, and database-level owner filtering.
- **Data integrity:** PostgreSQL date-only reading dates and a unique user/date/slot constraint; historical duplicate rows cause the slot migration to stop with an explicit error rather than silently discarding data.
- **Maintainability:** separate auth, readings, and reports modules with controller/service/repository/DTO/mapper responsibilities.
- **User experience:** protected dashboard, four daily slots, edit flow, paginated history, interactive analytics, accessible controls, and responsive layout.
- **Verification:** frontend coverage is focused on user-visible form behavior rather than snapshots or an arbitrary 100% threshold.

## More details

The backend-specific README is available at [`backend/README.md`](./backend/README.md).
