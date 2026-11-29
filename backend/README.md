# Shopping Website — Backend (NestJS)

Backend for the shopping-website e-commerce platform: production-oriented
architecture, JWT authentication with refresh-token sessions, role-based
authorization and user management. Business modules (products, carts, orders,
…) are added incrementally in later phases.

> The Next.js frontend lives in the repository root (`app/`); the backend is fully
> self-contained in this `backend/` directory.

## Technology Stack

| Concern            | Technology                                        |
| ------------------ | ------------------------------------------------- |
| Runtime            | Node.js ≥ 20.19 (22 LTS recommended)              |
| Framework          | NestJS 12 (ESM project, TypeScript strict)        |
| Database           | PostgreSQL 17                                     |
| ORM                | Prisma 7 (`prisma-client` generator + `pg` driver adapter) |
| Validation         | class-validator + class-transformer               |
| API docs           | Swagger / OpenAPI 3 (`@nestjs/swagger`)           |
| Authentication     | JWT access tokens (`@nestjs/jwt`) + Argon2id password hashing (`@node-rs/argon2`) + rotating refresh-token sessions |
| Security           | helmet, global + per-route rate limiting (`@nestjs/throttler`), CORS allow-list |
| Testing            | Vitest (unit + e2e via supertest)                 |
| Local infra        | Docker Compose                                    |

## Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma          # User, Role, UserRole, AuthSession (business models come later)
│   ├── migrations/            # 20261129191618_add_auth_models
│   └── seed.ts                # Idempotent: base roles + optional initial admin
├── prisma.config.ts           # Prisma 7 CLI config (schema, migrations, seed, DATABASE_URL)
├── src/
│   ├── main.ts                # Bootstrap: dotenv, helmet, cookies, CORS, body limits, prefix, docs
│   ├── app.module.ts          # Global pipe / throttler / JWT & roles guards / interceptor / filter
│   ├── config/                # Env validation, typed config factory, Swagger setup
│   ├── common/
│   │   ├── api/               # Response envelope types, pagination DTO + helpers
│   │   ├── decorators/        # @Public(), @Roles(...), @CurrentUser()
│   │   ├── filters/           # Global exception filter (HTTP / Prisma / unknown)
│   │   ├── interceptors/      # Success-envelope transform interceptor
│   │   ├── logging/           # App logger (pretty / JSON, level thresholds)
│   │   ├── middleware/        # Request logging + X-Request-Id correlation
│   │   └── utils/             # Secret redaction helpers
│   ├── auth/
│   │   ├── auth.controller.ts # register / login / refresh / logout / logout-all / me
│   │   ├── auth.service.ts    # Sessions, rotation (atomic CAS), suspension rules
│   │   ├── password.service.ts# Argon2id hashing/verification
│   │   ├── token.service.ts   # JWT access tokens + random refresh tokens (SHA-256 hashed)
│   │   ├── jwt.strategy.ts    # Passport strategy — hydrates user fresh from DB per request
│   │   ├── guards/            # JwtAuthGuard (global), RolesGuard (global)
│   │   └── dto/               # Register / login / response DTOs
│   ├── users/
│   │   ├── users.controller.ts# me / list (ADMIN) / detail / status / roles
│   │   ├── users.service.ts   # Profile updates, pagination, last-admin protection
│   │   └── dto/               # Update profile / list query / status / roles DTOs
│   ├── health/                # GET /api/v1/health (public, app + database connectivity)
│   ├── prisma/                # PrismaService (global module, lifecycle managed)
│   └── generated/prisma/      # Generated client (git-ignored, created on install)
├── test/                      # e2e specs (mocked-DB + isolated-DB integration) + Vitest configs
├── docker-compose.yml         # PostgreSQL service (+ optional app container)
└── Dockerfile                 # Multi-stage production image
```

## Prerequisites

- Node.js **≥ 20.19** — NestJS 12 ships as ESM packages and relies on native
  `require(esm)`; 22 LTS is recommended.
  ⚠️ A warning about `@angular-devkit/*` wanting Node ≥ 22.22 during `npm install`
  is harmless — those packages are only used for `nest g` code generators.
- Docker + Docker Compose (for the local PostgreSQL database)
- npm ≥ 10

## Environment Setup

```bash
cd backend
cp .env.example .env      # then adjust values as needed
npm install               # runs `prisma generate` via postinstall
npm run db:seed           # seed base roles (+ initial admin if configured)
```

All configuration is validated at startup with **class-validator** — the process
fails fast with a clear, per-variable error report if anything is missing or
invalid. See [`.env.example`](./.env.example) for the full variable reference.

If a local PostgreSQL service already occupies port **5432** on your machine
(common on Windows), also set `POSTGRES_PORT=5433` so the Docker database is
published on a free port, and point `DATABASE_URL` at that port.

## PostgreSQL Setup (Docker Compose)

```bash
docker compose up -d db        # start PostgreSQL (persistent volume, health check)
docker compose down            # stop and remove the container (volume persists)
```

Default credentials (development only, set via `.env` / compose defaults):
user `shopping`, password `shopping_dev_password`, database `shopping_db`.

To run the API itself inside Docker instead of on the host:

```bash
docker compose --profile app up -d     # builds the image and starts `db` + `app`
```

## Database & Prisma Commands

```bash
npm run prisma:generate   # (re)generate the client into src/generated/prisma
npm run prisma:migrate    # create + apply a migration in dev (prisma migrate dev)
npm run prisma:deploy     # apply pending migrations (prisma migrate deploy)
npm run prisma:status     # migration status
npm run prisma:studio     # Prisma Studio UI
npm run db:seed           # idempotent seed: CUSTOMER/ADMIN roles + optional initial admin
```

> Prisma 7 notes: the CLI no longer auto-loads `.env` (handled by
> `prisma.config.ts`) and the client connects through the `@prisma/adapter-pg`
> driver adapter (see `src/prisma/prisma.service.ts`).

## Development Commands

```bash
npm run start:dev         # watch mode (nest start --watch)
npm run start:debug       # debug mode
npm run build             # compile to dist/
npm run start:prod        # run the compiled app (node dist/main.js)
npm run lint              # ESLint with autofix
npm run format            # Prettier
```

Once running:

| URL                                | Purpose                    |
| ---------------------------------- | -------------------------- |
| http://localhost:3001/api/v1       | REST API base (`/api/v1`)  |
| http://localhost:3001/api/v1/health| Health check endpoint      |
| http://localhost:3001/api/docs     | Swagger UI (OpenAPI docs)  |

## Testing Commands

```bash
npm test                        # unit tests (src/**/*.spec.ts) — no DB required
npm run test:watch              # unit tests in watch mode
npm run test:cov                # unit tests + coverage report
npm run test:e2e                # e2e tests with a mocked PrismaService (no DB)
npm run test:e2e:integration    # full-stack e2e against the ISOLATED shopping_db_test
```

- **Unit tests** (65): password hashing, token generation, env validation,
  guards, AuthService (login/refresh/rotation/suspension), UsersService
  (profile, pagination, last-admin protection), redaction utilities.
- **Mocked e2e** (3): health endpoint, error envelope — no database needed.
- **Integration e2e** (17): the complete auth/user flows from the phase
  checklist (registration, duplicates, validation, login, suspended accounts,
  protected routes, refresh rotation, token reuse, logout, logout-all, RBAC,
  admin management, privilege-escalation prevention, response sanitization)
  plus a phase-1 regression check. `globalSetup` creates `shopping_db_test`,
  applies migrations and seeds roles + an admin — the development database is
  never touched, and cleanup (`TRUNCATE … CASCADE`) only targets the test DB.

## Authentication Architecture

### Models (Prisma)

- **User** — uuid, unique lowercase `email`, Argon2id `passwordHash`,
  names, optional unique `phone`, `status` (ACTIVE | SUSPENDED).
- **Role** — seeded `CUSTOMER` / `ADMIN` (extensible), unique `code`.
- **UserRole** — explicit many-to-many (composite PK, cascade deletes).
- **AuthSession** — one row per issued refresh token: SHA-256
  `refreshTokenHash` (unique), `expiresAt`, `revokedAt`, `lastUsedAt`,
  `userAgent`, `ipAddress`.

### Flows

| Endpoint | Auth | Description |
| --- | --- | --- |
| `POST /api/v1/auth/register` | Public | Creates a CUSTOMER; strict validation; duplicate email/phone → 409; rate-limited (3/min) |
| `POST /api/v1/auth/login` | Public | Returns `{ accessToken, user }`; sets HttpOnly refresh cookie; generic error on bad credentials; suspended → 403; rate-limited (5/min) |
| `POST /api/v1/auth/refresh` | Cookie | Validates + **rotates** the session atomically (CAS) — reused/expired/revoked tokens → 401; sets a new cookie; rate-limited (30/min) |
| `POST /api/v1/auth/logout` | Cookie | Revokes the current session, clears the cookie; idempotent |
| `POST /api/v1/auth/logout-all` | JWT | Revokes **all** of the user's sessions |
| `GET /api/v1/auth/me` | JWT | Current profile with roles |
| `GET /api/v1/users/me` | JWT | Own profile |
| `PATCH /api/v1/users/me` | JWT | Update firstName/lastName/phone only |
| `GET /api/v1/users` | ADMIN | Paginated list — `page`, `limit`, `sortBy` (allow-list), `sortOrder`, `search`, `status`, `role` |
| `GET /api/v1/users/:id` | ADMIN | User detail |
| `PATCH /api/v1/users/:id/status` | ADMIN | ACTIVE ⇄ SUSPENDED (self-suspend + last-active-admin protected) |
| `PATCH /api/v1/users/:id/roles` | ADMIN | Replace role set (unknown codes + last-active-admin protected) |

### Security properties (implemented & tested)

- Argon2id password hashing (OWASP parameters m=19MiB, t=2, p=1) — plain
  passwords are never stored, logged, or returned.
- Generic `Invalid email or password` for both unknown emails and wrong
  passwords; a dummy Argon2 verification keeps timing uniform.
- Access tokens are short-lived JWTs (default `15m`) with a minimal payload
  (`sub`, `email`, `roles`); the strategy re-hydrates the user from the DB on
  **every** request, so demotions/suspensions apply immediately.
- Refresh tokens are 48 random bytes (base64url); only SHA-256 hashes are
  stored. Rotation is an atomic compare-and-swap update — a token can be
  redeemed exactly once, and reuse is rejected.
- Refresh cookie: HttpOnly, `Path=/api/v1/auth`, SameSite configurable
  (`lax` default), Secure in production, optional domain.
- RBAC via global `JwtAuthGuard` + `RolesGuard`; `@Public()` opt-out and
  `@Roles(...)` restrictions are reusable by any future module.
- The last active administrator can never be suspended or demoted;
  admins cannot suspend themselves.
- Per-route auth throttles (configurable) on top of the global limiter;
  secrets are redacted from logs.

### Initial administrator setup

```bash
# in backend/.env (never committed):
INITIAL_ADMIN_EMAIL=admin@example.com
INITIAL_ADMIN_PASSWORD=<strong password>
INITIAL_ADMIN_FIRST_NAME=Site
INITIAL_ADMIN_LAST_NAME=Admin

npm run db:seed    # idempotent; re-running never resets the password
```

Without `INITIAL_ADMIN_*`, the seed only creates the roles. There is no
public endpoint for administrator creation — additional admins are granted
the ADMIN role by an existing administrator via `PATCH /users/:id/roles`.

## API Conventions

Every response uses a consistent envelope:

```jsonc
// success
{ "success": true, "data": { ... }, "meta": { "requestId": "...", "timestamp": "..." } }
// error
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] },
  "meta": { "requestId": "...", "timestamp": "..." } }
```

Stable error codes: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`,
`NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `SERVICE_UNAVAILABLE`,
`DATABASE_ERROR`, `INTERNAL_ERROR`.

## Frontend Integration (Next.js)

- **Register**: `POST /api/v1/auth/register` with JSON
  `{ email, password, firstName, lastName, phone? }` → `data.user`.
- **Login**: `POST /api/v1/auth/login` with `{ email, password }` →
  `data.accessToken` (store in memory; send as
  `Authorization: Bearer <token>`) — the refresh cookie is set automatically.
- **Requests**: fetch with `credentials: 'include'` so cookies flow; the API
  origin must be listed in `CORS_ORIGINS` (wildcards are not used).
- **Silent refresh**: `POST /api/v1/auth/refresh` (no body) → new
  `data.accessToken`; the cookie rotates. Call it when a 401 is received or
  before access-token expiry.
- **Logout**: `POST /api/v1/auth/logout` (cookie) — clears the session;
  `logout-all` requires the access token.
- **Errors**: non-2xx → `success: false` envelope with
  `error.code/message/details` (details carries per-field validation
  messages for 400s).
- Local development note: `localhost:3000 → localhost:3001` is same-site, so
  the default `SameSite=Lax` cookie works with `credentials: 'include'`.
  A cross-site production deployment needs `REFRESH_COOKIE_SAMESITE=none`
  **and** `REFRESH_COOKIE_SECURE=true` (HTTPS).

## Security Baseline

- helmet security headers on every response
- CORS restricted to `CORS_ORIGINS` with credentials (no wildcards)
- request body size limit via `BODY_LIMIT`
- global rate limiting (`THROTTLE_LIMIT`/`THROTTLE_WINDOW_MS`) plus stricter
  auth-route limits; health check exempt for monitors
- secrets never logged (query strings, database URLs redacted)
- fail-fast environment validation with credential-free error messages

## Known Local Notes

- Backend default port is **3001** (the Next.js dev server owns 3000).
- On this machine a local Windows PostgreSQL service occupies 5432; the Docker
  database is therefore published on **5433** via `POSTGRES_PORT` in `.env`.
- The project is an **ESM** project (`"type": "module"`) — NestJS 12 packages
  are ESM-only, and Vitest is the test runner (Jest cannot require ESM-only
  packages inside its VM before Node 24.9).
