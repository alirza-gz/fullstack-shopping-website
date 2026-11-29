# Shopping Website — Backend (NestJS)

Production-oriented backend foundation for the shopping-website e-commerce platform.
This phase establishes the architecture, infrastructure, and conventions; business
modules (products, carts, orders, …) are added incrementally in later phases.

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
| Security           | helmet, global rate limiting (`@nestjs/throttler`), CORS allow-list |
| Testing            | Vitest (unit + e2e via supertest)                 |
| Local infra        | Docker Compose                                    |

## Project Structure

```
backend/
├── prisma/
│   └── schema.prisma          # Phase 1: no business models yet — added in later phases
├── prisma.config.ts           # Prisma 7 CLI config (schema, migrations, DATABASE_URL)
├── src/
│   ├── main.ts                # Bootstrap: helmet, CORS, body limits, prefix, docs
│   ├── app.module.ts          # Global pipe / guard / interceptor / filter wiring
│   ├── config/                # Env validation, typed config factory, Swagger setup
│   ├── common/
│   │   ├── api/               # Response envelope types, pagination DTO + helpers
│   │   ├── filters/           # Global exception filter (HTTP / Prisma / unknown)
│   │   ├── interceptors/      # Success-envelope transform interceptor
│   │   ├── logging/           # App logger (pretty / JSON, level thresholds)
│   │   ├── middleware/        # Request logging + X-Request-Id correlation
│   │   └── utils/             # Secret redaction helpers
│   ├── health/                # GET /api/v1/health (app + database connectivity)
│   ├── prisma/                # PrismaService (global module, lifecycle managed)
│   └── generated/prisma/      # Generated client (git-ignored, created on install)
├── test/                      # e2e specs + Vitest e2e config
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

## Prisma Commands

```bash
npm run prisma:generate   # (re)generate the client into src/generated/prisma
npm run prisma:migrate    # create + apply a migration in dev (prisma migrate dev)
npm run prisma:deploy     # apply pending migrations (prisma migrate deploy)
npm run prisma:status     # migration status
npm run prisma:studio     # Prisma Studio UI
```

Phase 1 intentionally has **no business models**, so the migrations directory
does not exist yet — the first `prisma migrate dev --name init` (in the phase
that introduces the first models) creates it. The schema, config, connection
and migration workflow are verified end-to-end.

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
npm test                  # unit tests (src/**/*.spec.ts)
npm run test:watch        # unit tests in watch mode
npm run test:cov          # unit tests + coverage report
npm run test:e2e          # e2e tests (test/*.e2e-spec.ts, supertest, mocked DB)
```

- Unit tests cover environment validation, the health service (database
  connectivity behavior), pagination helpers, and secret-redaction utilities.
- e2e tests boot the real AppModule behind supertest and verify the health
  endpoint (200 / 503 paths) and the global error envelope on unknown routes.

## API Conventions

Every response uses a consistent envelope:

```jsonc
// success
{ "success": true, "data": { ... }, "meta": { "requestId": "...", "timestamp": "..." } }
// error
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] },
  "meta": { "requestId": "...", "timestamp": "..." } }
```

Future list endpoints accept `page`, `limit` (1–100), `sortBy`, `sortOrder`
query parameters (`PaginationQueryDto`) and return
`data: { items, pagination: { page, limit, totalItems, totalPages, hasNextPage, hasPreviousPage } }`.

Error codes are stable machine-readable strings (`VALIDATION_ERROR`, `NOT_FOUND`,
`CONFLICT`, `RATE_LIMITED`, `DATABASE_ERROR`, …). Stack traces and internal
details never leave the server in production.

## Security Baseline

- helmet security headers on every response
- CORS restricted to `CORS_ORIGINS` (default: the Next.js dev origin)
- request body size limit via `BODY_LIMIT`
- global rate limiting: `THROTTLE_LIMIT` requests per `THROTTLE_WINDOW_MS`
  (health check is exempt via `@SkipThrottle` for monitors)
- secrets never logged (query strings, database URLs are redacted)
- fail-fast environment validation with credential-free error messages

JWT authentication and role-based access control are **architecturally
prepared** (bearer scheme pre-registered in Swagger) and land in the next phase.

## Known Local Notes

- Backend default port is **3001** (the Next.js dev server owns 3000).
- On this machine a local Windows PostgreSQL service occupies 5432; the Docker
  database is therefore published on **5433** via `POSTGRES_PORT` in `.env`.
- The project is an **ESM** project (`"type": "module"`) — NestJS 12 packages
  are ESM-only, and Vitest is the test runner (Jest cannot require ESM-only
  packages inside its VM before Node 24.9).
