# Sweety - Blood Glucose Tracker

Sweety is a full-stack blood glucose tracker. The backend provides JWT authentication, user-scoped glucose readings, and date-window reports. The Vite/React frontend provides sign-in, a protected dashboard, daily entry and editing, history, and charts.

## Technology stack

- Node.js 20+
- Express.js
- TypeScript with strict mode
- PostgreSQL
- Prisma ORM
- Zod
- bcrypt
- JSON Web Tokens
- Helmet and CORS
- express-rate-limit
- Pino
- BullMQ and Nodemailer
- Vitest
- Jest (reading and report tests)
- ESLint and Prettier
- React, Vite, and TypeScript frontend
- React Testing Library and Vitest frontend tests

## Architecture

Features use a layered dependency direction:

`Controller -> Service -> Repository -> Database`

- Controllers handle HTTP requests and responses.
- Services contain authentication, reading, and reporting business logic.
- Repositories perform Prisma database operations.
- DTO and mapper files keep API contracts separate from database models.
- Zod schemas validate external input.
- Shared middleware provides centralized authentication and error handling.

## Folder structure

```text
prisma/
  migrations/
  schema.prisma
  seed.ts
src/
  app.ts
  server.ts
  config/
  common/
  modules/
    auth/
    readings/       # List, create, update, and delete endpoints
    reports/        # User-scoped day/week/year reports
tests/
```

## Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL 14 or newer
- Redis 7+ (optional for running the API; reports use PostgreSQL if Redis is unavailable)
- Docker Compose, if running the backend stack in containers

## Installation

```bash
npm install
cp .env.example .env
npm run prisma:generate
```

Update `.env` with a local PostgreSQL connection, a JWT secret of at least 32 characters,
and `REDIS_URL` if Redis is not available at `redis://localhost:6379`.

### Start Redis locally

For local development without the full Docker Compose stack, start a Redis container with:

```bash
docker run --name sweety-redis -p 6379:6379 -d redis:7-alpine
docker exec sweety-redis redis-cli ping
```

The connection check should return `PONG`. Configure the backend with:

```text
REDIS_URL=redis://localhost:6379
```

The API starts Redis connections in the background and closes them during graceful shutdown.
Redis backs both the optional report cache and the reminder queue. The report cache falls back
to PostgreSQL when Redis is unavailable; the reminder worker requires Redis.

Set up the frontend in a second terminal:

```bash
cd ../frontend
npm install
cp .env.example .env
npm run dev
```

The frontend defaults to `http://localhost:3000/api/v1`; override this with `VITE_API_BASE_URL` when needed. The backend `CLIENT_URL` must match the frontend origin (default `http://localhost:5173`).

## PostgreSQL setup

Create a database:

```sql
CREATE DATABASE sweety;
```

Set `DATABASE_URL` in `.env`, for example:

```text
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/sweety
```

Apply migrations:

```bash
npm run prisma:migrate
```

Generate Prisma types after schema changes:

```bash
npm run prisma:generate
```

Run the seed script:

```bash
npm run prisma:seed
```

Open Prisma Studio:

```bash
npm run prisma:studio
```

## Environment variables

| Variable                                                                                                            | Description                                             |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `NODE_ENV`                                                                                                          | `development`, `test`, or `production`                  |
| `PORT`                                                                                                              | HTTP server port                                        |
| `DATABASE_URL`                                                                                                      | PostgreSQL connection string                            |
| `REDIS_URL`                                                                                                         | Redis connection URL (defaults to localhost)            |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`                                                                        | BullMQ Redis connection                                 |
| `APP_TIMEZONE`                                                                                                      | IANA timezone for reminders; defaults to `Asia/Kolkata` |
| `REMINDER_MORNING_TIME`, `REMINDER_AFTER_BREAKFAST_TIME`, `REMINDER_AFTER_LUNCH_TIME`, `REMINDER_AFTER_DINNER_TIME` | Local reminder times in `HH:mm`                         |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`                                  | SMTP transport for verification and reminder email      |
| `OTP_EXPIRY_MINUTES`                                                                                                | Verification-code lifetime (default `5`)                |
| `OTP_RESEND_COOLDOWN_SECONDS`                                                                                       | Per-account resend cooldown (default `60`)              |
| `OTP_MAX_ATTEMPTS`                                                                                                  | Incorrect OTP attempts per code (default `5`)           |
| `OTP_MAX_RESENDS_PER_HOUR`                                                                                          | Resends allowed per account per hour (default `5`)      |
| `JWT_SECRET`                                                                                                        | Secret used to sign and verify access tokens            |
| `JWT_EXPIRES_IN`                                                                                                    | JWT lifetime, for example `1h` or `7d`                  |
| `BCRYPT_SALT_ROUNDS`                                                                                                | bcrypt work factor from 4 through 15                    |
| `CLIENT_URL`                                                                                                        | Allowed CORS origin                                     |

Environment variables are validated at startup.

## Running

Development mode:

```bash
npm run dev
```

Production build and start:

```bash
npm run build
npm start
```

Run the reminder scheduler and worker as a separate process after configuring SMTP and starting
Redis:

```bash
npm run reminders:worker
```

The worker registers timezone-aware recurring jobs for each slot, checks PostgreSQL before
sending, and records delivery state under a unique user/date/slot constraint. SMTP failures are
retried by BullMQ with exponential backoff. Schedule defaults are 10:00 (Morning), 11:00 (After
breakfast), 15:00 (After lunch), and 21:00 (After dinner), in `APP_TIMEZONE`.

Health check:

```text
GET /health
```

## Database schema

The schema contains a `User` model and a `GlucoseReading` model. A reading belongs to one user and stores its calendar date as a PostgreSQL `DATE`, avoiding timezone shifts in day-based filters. Reading slots are `MORNING`, `AFTERNOON`, `EVENING`, and `NIGHT`. A database unique constraint allows at most one reading per user, date, and slot. The email-verification migration preserves existing accounts by marking them verified; new registrations are explicitly unverified.

| Field           | Type     | Constraint                                               |
| --------------- | -------- | -------------------------------------------------------- |
| `id`            | UUID     | Primary key                                              |
| `name`          | String   | Required                                                 |
| `email`         | String   | Unique and required                                      |
| `password`      | String   | bcrypt hash                                              |
| `emailVerified` | Boolean  | Existing accounts verified; new registrations unverified |
| `createdAt`     | DateTime | Defaults to creation time                                |
| `updatedAt`     | DateTime | Updated by Prisma                                        |

Readings are indexed by user and date for owner-scoped listing, with an additional user/slot/date index for slot filters. Applying the slot migration will stop with an explicit error if existing rows duplicate a user's slot on a date; resolve such duplicates before retrying.

## Authentication API

All authentication routes are under `/api/v1/auth`.

### Register

```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "name": "Demo User",
  "email": "demo@example.com",
  "password": "StrongPassword123"
}
```

Registration creates an unverified account, sends a verification email, and does not issue an
access token. The success response includes the safe user and configurable code-expiry and resend
cooldown values:

```json
{
  "success": true,
  "message": "Verification code sent. Please check your email.",
  "data": {
    "user": {
      "id": "uuid",
      "name": "Demo User",
      "email": "demo@example.com"
    },
    "expiresInMinutes": 5,
    "resendCooldownSeconds": 60
  }
}
```

Verify the email with the six-digit code:

```http
POST /api/v1/auth/verify-email
Content-Type: application/json

{
  "email": "demo@example.com",
  "otp": "123456"
}
```

After verification, sign in with `POST /api/v1/auth/login` to receive an access token. A valid
password for an unverified account returns `403 EMAIL_NOT_VERIFIED`. Request a replacement code
with `POST /api/v1/auth/resend-verification` and `{"email":"demo@example.com"}`. Resend responses
are generic to avoid account enumeration. OTPs are HMAC-hashed at rest and protected by database
attempt, cooldown, and hourly resend limits, as well as IP rate limiting. Registration email
failures trigger cleanup of the unverified account; if cleanup cannot complete, the resend flow
can recover the account.

### Login

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "demo@example.com",
  "password": "StrongPassword123"
}
```

The login response uses the same success envelope and includes `user` and `accessToken`. Invalid credentials return HTTP 401 with the generic message `Invalid email or password`.

### Get current user

```http
GET /api/v1/auth/me
Authorization: Bearer <accessToken>
```

## Readings API

All readings are scoped to the authenticated user. Supply a JWT using `Authorization: Bearer <accessToken>`; `userId` is never accepted as a filter.

### List readings

```http
GET /api/v1/readings?page=1&limit=10
Authorization: Bearer <accessToken>
```

Query parameters:

| Parameter               | Default | Description                                                                                        |
| ----------------------- | ------- | -------------------------------------------------------------------------------------------------- |
| `page`                  | `1`     | Positive integer page number                                                                       |
| `limit`                 | `10`    | Positive integer page size, maximum `100`                                                          |
| `date`                  | —       | One calendar date in `YYYY-MM-DD` format                                                           |
| `startDate` / `endDate` | —       | Inclusive date range; both are required                                                            |
| `month` / `year`        | —       | Calendar month and year; both are required; years from 1900 through the current year are supported |
| `slot`                  | —       | `MORNING`, `AFTERNOON`, `EVENING`, or `NIGHT`                                                      |
| `sortBy`                | `date`  | Currently supports `date`                                                                          |
| `sortOrder`             | `desc`  | `asc` or `desc`; equal dates are ordered by ID for stable pagination                               |

`date` cannot be combined with a date range or month/year filters. A date range cannot be combined with month/year filters. Future dates and future months are rejected.

Examples:

```text
GET /api/v1/readings?date=2020-12-03
GET /api/v1/readings?startDate=2020-12-01&endDate=2020-12-15
GET /api/v1/readings?month=12&year=2020&slot=EVENING&page=1&limit=20
GET /api/v1/readings?startDate=2020-12-01&endDate=2020-12-15&slot=MORNING&page=1&limit=10
```

Successful responses contain `data.readings` and `data.pagination` (`currentPage`, `limit`, `totalRecords`, `totalPages`, `hasNextPage`, and `hasPreviousPage`). Readings are retrieved and counted with the same database-level owner and filter conditions.

### Create a reading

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

Readings can only be recorded for the current `APP_TIMEZONE` calendar date. Values must be whole numbers from 40 to 600 mg/dL. A user can record no more than one reading in each slot and four readings per day. Duplicate slots return `409 DUPLICATE_SLOT`; the daily maximum returns `409 MAX_READINGS_PER_DAY`.

### Update a reading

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

Only the authenticated user's reading from today can be updated. Ownership is included in database lookups and updates; another user's reading is reported as not found.

### Delete a reading

```http
DELETE /api/v1/readings/<reading-id>
Authorization: Bearer <accessToken>
```

Only a reading owned by the authenticated user and recorded today can be deleted. A successful
create, update, or delete advances that user's report-cache generation after the database change.

## Reports API

Reports are scoped to the authenticated user and include readings, date bounds, and summary metrics (`totalReadings`, `averageValue`, `minimumValue`, and `maximumValue`). Without explicit dates, `day` returns today, `week` returns today plus the previous six calendar days, `month` returns the current month to date, and `year` returns the current month plus the prior eleven calendar months. Date bounds use UTC calendar dates and include both endpoints.

```http
GET /api/v1/reports?period=day
GET /api/v1/reports?period=week
GET /api/v1/reports?period=month
GET /api/v1/reports?period=year
GET /api/v1/reports?period=custom&startDate=2026-11-01&endDate=2026-11-15
GET /api/v1/reports?period=week&startDate=2026-11-30&endDate=2026-12-03
Authorization: Bearer <accessToken>
```

The period is required and must be `day`, `week`, `month`, `year`, or `custom`. Custom reports require both inclusive `startDate` and `endDate` values in valid `YYYY-MM-DD` format. Any period can use an explicit date range to request a selected date, week, or month. Future dates and reversed ranges are rejected. The response is available at `data.report`.
Calculated report DTOs are cached in Redis for five minutes. Keys include the authenticated user,
period, UTC date window, and that user's cache generation. A reading mutation advances the
generation so older report entries are no longer used; PostgreSQL remains the source of truth.

## Error responses

Errors use a consistent response:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    {
      "field": "email",
      "message": "Please provide a valid email address."
    }
  ]
}
```

## Testing and quality

```bash
npm run typecheck
npm run lint
npm test
npm run test:watch
npm run test:readings
npm run test:readings -- --runTestsByPath tests/auth/email-verification.jest.ts
npm run test:readings -- --runTestsByPath tests/reminders/reminder.service.jest.ts tests/reminders/reminder.scheduler.jest.ts tests/reminders/reminder.worker.jest.ts
npm run format
```

The backend Vitest suite covers authentication behavior. The Jest suite covers email verification,
reading filters, pagination, create/update/delete rules, report periods, report caching,
invalidation, and Redis failure fallback. These tests mock Redis and do not require a Redis server.
Reminder and verification tests mock persistence and email delivery and need no Redis or SMTP
server. In `frontend/`, run
`npm test`, `npm run test:coverage`, `npm run typecheck`, `npm run lint`, and `npm run build`.

## Current implementation status

Implemented:

- Application and server configuration
- Prisma/PostgreSQL user schema
- Environment validation
- Centralized errors and middleware
- Email OTP verification, bounded resend/attempt controls, and verified-only login
- Complete authentication module
- Password hashing and JWT utilities
- Authentication validation and rate limiting
- User-scoped paginated readings retrieval with date, range, month/year, and slot filters
- Today-only reading creation, editing, and deletion with four daily slots and duplicate protections
- User-scoped day, week, and year reports with summary metrics
- Redis report cache with per-user generation invalidation and PostgreSQL fallback
- Protected frontend dashboard, reading history, and glucose trend chart
- Health endpoint
- Backend and React Testing Library coverage
