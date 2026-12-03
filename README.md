# Sweety — Blood Glucose Tracker

Sweety is a full-stack web application for recording daily blood glucose readings and reviewing personal trends. It combines a protected React dashboard with a layered TypeScript/Express API backed by PostgreSQL and Prisma.

> **Health note:** Sweety is a personal tracking tool, not a medical device or a substitute for professional medical advice.

## What it does

- Register and log in with email/password; keep the dashboard behind JWT authentication.
- Record up to four readings per day: **Morning**, **Afternoon**, **Evening**, and **Night**.
- Create and edit readings for today. A user can only read or change their own data.
- Browse paginated reading history and filter the API by date, date range, month/year, or slot.
- Explore an interactive glucose chart with daily, Monday-based weekly, monthly, and custom date-range views, period comparisons, and daily summaries.
- Validate API inputs with Zod and enforce one reading per user/date/slot in the database.

## Technology

| Area             | Stack                                                        |
| ---------------- | ------------------------------------------------------------ |
| Frontend         | React 19, TypeScript, Vite, Recharts, responsive CSS         |
| Frontend testing | Vitest, React Testing Library, `user-event`, Jest DOM, jsdom |
| Backend          | Node.js, Express, TypeScript, Zod                            |
| Data             | PostgreSQL, Prisma ORM                                       |
| Cache            | Redis (report cache with PostgreSQL fallback)                |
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

| Variable             | Purpose                      | Default                  |
| -------------------- | ---------------------------- | ------------------------ |
| `PORT`               | API port                     | `3000`                   |
| `DATABASE_URL`       | PostgreSQL connection        | Local `sweety` database  |
| `REDIS_URL`          | Optional report cache        | `redis://localhost:6379` |
| `JWT_SECRET`         | Token signing secret         | Replace before use       |
| `JWT_EXPIRES_IN`     | Access-token lifetime        | `1h`                     |
| `BCRYPT_SALT_ROUNDS` | Password hashing work factor | `12`                     |
| `CLIENT_URL`         | Allowed frontend origin      | `http://localhost:5173`  |

Generate Prisma Client, apply the migrations, then start the API:

```powershell
npm run prisma:generate
npm run prisma:migrate
npm run dev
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

Create an account in the UI to begin. The JWT is sent as a bearer token on protected API requests.

## API

Base URL: `http://localhost:3000/api/v1`

Protected endpoints require:

```http
Authorization: Bearer <accessToken>
```

### Authentication

| Method | Endpoint         | Purpose                                                |
| ------ | ---------------- | ------------------------------------------------------ |
| `POST` | `/auth/register` | Create an account with `name`, `email`, and `password` |
| `POST` | `/auth/login`    | Authenticate with `email` and `password`               |
| `GET`  | `/auth/me`       | Return the authenticated user's safe profile           |

Registration and login return a `user` object and `accessToken` in the standard response envelope.

### Readings

| Method  | Endpoint        | Purpose                                                    |
| ------- | --------------- | ---------------------------------------------------------- |
| `GET`   | `/readings`     | Return the authenticated user's paginated readings         |
| `POST`  | `/readings`     | Create a reading for today                                 |
| `PATCH` | `/readings/:id` | Update one of the authenticated user's readings from today |

Create a reading (replace the date with today's UTC date):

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

The request date must still be today's UTC calendar date. A reading owned by another user is returned as not found.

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

- Backend: 9 Vitest tests and 45 Jest tests passed.
- Frontend: 40 Vitest/React Testing Library tests passed (including analytics).
- Reading-form coverage: **95.69% statements**, **92.63% branches**, **100% functions**, and **95.55% lines**.
- Backend and frontend typechecks, linters, production builds, and Prisma schema validation passed.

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
