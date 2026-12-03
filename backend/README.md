# Sweety - Blood Glucose Tracker

Sweety is a production-oriented backend foundation for a blood glucose tracking application. This repository currently implements PostgreSQL infrastructure, shared application plumbing, and a complete authentication module. Readings and reports are intentionally not implemented yet.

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
    readings/       # Structural placeholder only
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

The initial schema contains only the `User` model:

| Field       | Type     | Constraint                |
| ----------- | -------- | ------------------------- |
| `id`        | UUID     | Primary key               |
| `name`      | String   | Required                  |
| `email`     | String   | Unique and required       |
| `password`  | String   | bcrypt hash               |
| `createdAt` | DateTime | Defaults to creation time |
| `updatedAt` | DateTime | Updated by Prisma         |

Glucose readings are deliberately excluded from this phase.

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
npm run format
```

The initial tests cover registration and login validation, password hashing and comparison, duplicate email handling, successful login, and invalid credentials.

## Current implementation status

Implemented:

- Application and server configuration
- Prisma/PostgreSQL user schema
- Environment validation
- Centralized errors and middleware
- Complete authentication module
- Password hashing and JWT utilities
- Authentication validation and rate limiting
- Health endpoint
- Unit test foundation

Not implemented:

- GlucoseReading model
- Reading CRUD
- Glucose validation business rules
- Daily, monthly, or month-to-date reports
- Charts
- Readings module behavior
- Reports module behavior
