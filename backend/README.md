# Sweety - Blood Glucose Tracker

Sweety is a production-oriented backend foundation for a blood glucose tracking application. This repository implements PostgreSQL infrastructure, shared application plumbing, authentication, and a paginated, filterable endpoint for retrieving a user's glucose readings. Reading creation and reports are not implemented yet.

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
- Vitest
- Jest (readings query and pagination tests)
- ESLint and Prettier

## Architecture

Features use a layered dependency direction:

`Controller -> Service -> Repository -> Database`

- Controllers handle HTTP requests and responses.
- Services contain authentication business logic.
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
    readings/       # List endpoint only; no create/update/delete
    reports/        # Structural placeholder only
tests/
```

## Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL 14 or newer

## Installation

```bash
npm install
cp .env.example .env
npm run prisma:generate
```

Update `.env` with a local PostgreSQL connection and a JWT secret of at least 32 characters.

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

| Variable             | Description                                  |
| -------------------- | -------------------------------------------- |
| `NODE_ENV`           | `development`, `test`, or `production`       |
| `PORT`               | HTTP server port                             |
| `DATABASE_URL`       | PostgreSQL connection string                 |
| `JWT_SECRET`         | Secret used to sign and verify access tokens |
| `JWT_EXPIRES_IN`     | JWT lifetime, for example `1h` or `7d`       |
| `BCRYPT_SALT_ROUNDS` | bcrypt work factor from 4 through 15         |
| `CLIENT_URL`         | Allowed CORS origin                          |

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

Health check:

```text
GET /health
```

## Database schema

The schema contains a `User` model and a `GlucoseReading` model. A reading belongs to one user and stores its calendar date as a PostgreSQL `DATE`, avoiding timezone shifts in day-based filters. Reading slots are a PostgreSQL enum.

| Field       | Type     | Constraint                |
| ----------- | -------- | ------------------------- |
| `id`        | UUID     | Primary key               |
| `name`      | String   | Required                  |
| `email`     | String   | Unique and required       |
| `password`  | String   | bcrypt hash               |
| `createdAt` | DateTime | Defaults to creation time |
| `updatedAt` | DateTime | Updated by Prisma         |

Readings are indexed by user and date for owner-scoped listing, with an additional user/slot/date index for slot filters.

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

Success response:

```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "user": {
      "id": "uuid",
      "name": "Demo User",
      "email": "demo@example.com"
    },
    "accessToken": "jwt"
  }
}
```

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
| `slot`                  | —       | `MORNING`, `AFTER_BREAKFAST`, `AFTER_LUNCH`, or `AFTER_DINNER`                                     |
| `sortBy`                | `date`  | Currently supports `date`                                                                          |
| `sortOrder`             | `desc`  | `asc` or `desc`; equal dates are ordered by ID for stable pagination                               |

`date` cannot be combined with a date range or month/year filters. A date range cannot be combined with month/year filters. Future dates and future months are rejected.

Examples:

```text
GET /api/v1/readings?date=2020-12-03
GET /api/v1/readings?startDate=2020-12-01&endDate=2020-12-15
GET /api/v1/readings?month=12&year=2020&slot=AFTER_LUNCH&page=1&limit=20
GET /api/v1/readings?startDate=2020-12-01&endDate=2020-12-15&slot=MORNING&page=1&limit=10
```

Successful responses contain `data.readings` and `data.pagination` (`currentPage`, `limit`, `totalRecords`, `totalPages`, `hasNextPage`, and `hasPreviousPage`). Readings are retrieved and counted with the same database-level owner and filter conditions.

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
npm run test:readings:watch
npm run format
```

The Vitest suite covers authentication validation and service behavior. The Jest readings suite covers query validation, date and month conditions, owner scoping, combined filters, sorting inputs, empty results, and pagination boundaries.

## Current implementation status

Implemented:

- Application and server configuration
- Prisma/PostgreSQL user schema
- Environment validation
- Centralized errors and middleware
- Complete authentication module
- Password hashing and JWT utilities
- Authentication validation and rate limiting
- User-scoped paginated readings retrieval with date, range, month/year, and slot filters
- Health endpoint
- Unit test foundation

Not implemented:

- Reading creation, update, and deletion
- Glucose validation business rules
- Daily, monthly, or month-to-date reports
- Charts
- Reports module behavior
