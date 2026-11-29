# Shopping Website — Backend (NestJS)

Backend for the shopping-website e-commerce platform: JWT authentication with
refresh-token sessions, role-based authorization, user management and a full
product catalog (categories, brands, variants, options, images, attributes,
inventory). Cart/checkout/orders arrive in later phases.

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
│   ├── schema.prisma          # Auth (User/Role/UserRole/AuthSession) + catalog models
│   ├── migrations/            # add_auth_models, add_catalog_models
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
│   │   └── utils/             # Secret redaction, slug generation, money (Decimal) helpers
│   ├── auth/                  # register / login / refresh (rotation) / logout / me + guards + strategy
│   ├── users/                 # Profile + ADMIN user management
│   ├── cart/                  # Shopping cart (per-user, merge logic, availability + totals)
│   ├── wishlist/              # Saved products + move-to-cart transaction
│   ├── categories/            # ADMIN CRUD + circular-hierarchy protection + public tree
│   ├── brands/                # ADMIN CRUD + public endpoints
│   ├── products/              # ADMIN products/variants/options/attributes/images + public catalog
│   ├── inventory/             # ADMIN stock list/adjust (transactional audit) / movements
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

- **Unit tests** (142): auth, env validation, guards, catalog domain logic —
  slug generation/collisions, money parsing & price ordering, category tree,
  circular-hierarchy rejection, deletion guards, product creation/default
  variant/SKU generation, publish requirements, inventory adjustments
  (negative-stock rules), cart availability evaluation, cart merging/pricing,
  wishlist idempotency and move-to-cart rollback, pagination metadata,
  secret redaction.
- **Mocked e2e** (3): health endpoint, error envelope — no database needed.
- **Integration e2e** (67): the auth checklist (17), the cart & wishlist
  checklist (32 — lazy creation, merging, stock/backorder rules, price-change
  detection, unavailable-line handling, IDOR blocks, concurrency, move-to-cart
  with rollback) and the catalog checklist (23) — categories, nesting,
  circular rejection, brands, variants, SKU uniqueness, price validation,
  images/attributes/options, publish workflow, invisibility rules, filters,
  stock adjustments and audit movements. Runs against the isolated
  `shopping_db_test` (created + migrated + seeded by `globalSetup`); spec files
  run sequentially and cleanup never touches the development database.

## Authentication Architecture

### Models (Prisma)

- **User** — uuid, unique lowercase `email`, Argon2id `passwordHash`,
  names, optional unique `phone`, `status` (ACTIVE | SUSPENDED).
- **Role** — seeded `CUSTOMER` / `ADMIN` (extensible), unique `code`.
- **UserRole** — explicit many-to-many (composite PK, cascade deletes).
- **AuthSession** — one row per issued refresh token: SHA-256
  `refreshTokenHash` (unique), `expiresAt`, `revokedAt`, `lastUsedAt`,
  `userAgent`, `ipAddress`.

### Auth endpoints

| Endpoint | Auth | Description |
| --- | --- | --- |
| `POST /api/v1/auth/register` | Public | Creates a CUSTOMER; duplicate email/phone → 409; rate-limited (3/min) |
| `POST /api/v1/auth/login` | Public | Returns `{ accessToken, user }`; sets HttpOnly refresh cookie; generic errors; suspended → 403; rate-limited (5/min) |
| `POST /api/v1/auth/refresh` | Cookie | Atomic refresh-token rotation (CAS) — reuse → 401; rate-limited (30/min) |
| `POST /api/v1/auth/logout` | Cookie | Revokes the session, clears the cookie; idempotent |
| `POST /api/v1/auth/logout-all` | JWT | Revokes all of the user's sessions |
| `GET /api/v1/auth/me` | JWT | Current profile with roles |

### Security properties (implemented & tested)

- Argon2id password hashing (OWASP parameters m=19MiB, t=2, p=1).
- Generic credential errors + dummy-hash timing equalization (no enumeration).
- Short-lived JWTs (default `15m`); the strategy re-hydrates the user from the
  DB on **every** request — demotions/suspensions apply immediately.
- Refresh tokens: 48 random bytes, stored as SHA-256 hashes only; rotation is
  an atomic compare-and-swap update (single redemption).
- Refresh cookie: HttpOnly, `Path=/api/v1/auth`, SameSite configurable, Secure
  in production, optional domain.
- RBAC via global `JwtAuthGuard` + `RolesGuard` with `@Public()`/`@Roles()`.
- Per-route auth throttles on top of the global limiter; secrets redacted.

### Initial administrator setup

```bash
# in backend/.env (never committed):
INITIAL_ADMIN_EMAIL=admin@example.com
INITIAL_ADMIN_PASSWORD=<strong password>
INITIAL_ADMIN_FIRST_NAME=Site
INITIAL_ADMIN_LAST_NAME=Admin

npm run db:seed    # idempotent; re-running never resets the password
```

## Shopping Cart & Wishlist

### Models

- **Cart** — one per user (`userId` unique), created lazily on first access;
  cleared carts remain usable.
- **CartItem** — one line per variant (`(cartId, variantId)` unique); repeat
  adds merge with an atomic quantity increment. `unitPriceAtAdded` is an
  informational snapshot — the CURRENT variant price is always authoritative.
  Variant rows referenced by cart lines cannot be silently deleted.
- **Wishlist** — one per user, lazy, referencing PRODUCTS (no variant needed).
- **WishlistItem** — unique `(wishlistId, productId)`; rows survive product
  archival and report availability per response.

### Endpoints (all authenticated — owner derived from the JWT only)

| Endpoint | Description |
| --- | --- |
| `GET /api/v1/cart` | Cart with items, current prices, `priceChanged` flags, availability status and summary (subtotal counts AVAILABLE lines only; unavailable lines are flagged, never silently removed) |
| `POST /api/v1/cart/items` | Add variant — validates product/variant availability + stock rules; merges duplicates into one line |
| `PATCH /api/v1/cart/items/:itemId` | Update quantity (stock-validated; other users' items → 404) |
| `DELETE /api/v1/cart/items/:itemId` | Remove one line |
| `DELETE /api/v1/cart` | Clear the cart (the cart itself survives) |
| `GET /api/v1/wishlist` | Paginated saved products with current min price + availability |
| `POST /api/v1/wishlist/items` | Idempotent save (duplicates return the existing entry) |
| `DELETE /api/v1/wishlist/items/:itemId` | Remove one entry (ownership-enforced) |
| `DELETE /api/v1/wishlist` | Clear the wishlist |
| `POST /api/v1/wishlist/items/:itemId/move-to-cart` | Add the chosen variant to the cart and remove the wishlist entry in ONE transaction — failures preserve the wishlist item |

### Availability & pricing rules

- A line is `AVAILABLE` only when the product is ACTIVE, catalog-visible
  (active brand + ≥1 active category), the variant is active and inventory
  rules allow purchase (`trackInventory=false` never blocks; tracked stock
  must cover the request unless `allowBackorder`).
- `availabilityStatus`: `AVAILABLE`, `PRODUCT_UNAVAILABLE`,
  `VARIANT_UNAVAILABLE`, `OUT_OF_STOCK`. Unavailable lines stay visible, are
  excluded from the summary subtotal and can never be purchased.
- `priceChanged = currentUnitPrice ≠ priceAtAdded` — totals always use
  current prices via Prisma `Decimal` (exact, no floats).
- Domain error codes: `CART_ITEM_NOT_FOUND`, `WISHLIST_ITEM_NOT_FOUND`,
  `PRODUCT_NOT_AVAILABLE`, `VARIANT_NOT_AVAILABLE`, `INSUFFICIENT_STOCK`,
  `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND` (plus standard status codes).

## Product Catalog Architecture

### Models

- **Category** — self-referencing tree (unlimited nesting), unique slug,
  SEO fields, `isActive`, `sortOrder`. Circular re-parenting is rejected;
  deletion is blocked while subcategories or products are attached.
- **Brand** — unique name/slug, logo URL, `isActive`; deletion blocked while
  products reference it.
- **Product** — unique slug, `DRAFT | ACTIVE | ARCHIVED`, featured flag,
  denormalized `priceMin`/`priceMax` (maintained transactionally over active
  variants — powers price filtering and sorting), SEO fields, `publishedAt`.
- **ProductCategory** — explicit product↔category many-to-many.
- **ProductVariant** — unique SKU, `Decimal(12,2)` price/compareAtPrice
  (money is never a float), stock quantity, `trackInventory`,
  `allowBackorder`, one `isDefault` variant per product.
- **ProductOption → ProductOptionValue → VariantOptionValue** — relational
  variation axes (Color/Size/…) with per-product uniqueness and conflict
  validation (a variant cannot mix two values of the same option).
- **ProductImage** — validated URLs only (upload provider plugs in later),
  primary-image consistency in transactions, ordering.
- **ProductAttribute** — specifications (Material/Weight/…) separate from
  options; unique names per product.
- **InventoryMovement** — immutable audit trail (previous → new quantity,
  reason, admin id); stock update + movement written in ONE transaction.

### Public catalog (customer-facing, read-only)

| Endpoint | Description |
| --- | --- |
| `GET /api/v1/categories` | Active category tree (single query, built in memory) |
| `GET /api/v1/categories/:slug` | Active category + active children |
| `GET /api/v1/brands` | Active brands (paginated, searchable) |
| `GET /api/v1/brands/:slug` | Active brand |
| `GET /api/v1/products` | Active products — `page`, `limit`, `search`, `category`, `brand`, `minPrice`, `maxPrice`, `inStock`, `featured`, `sortBy` (newest/price/name), `sortOrder` |
| `GET /api/v1/products/:slug` | Full detail: descriptions, categories, brand, ordered images, attributes, options, purchasable variants, SEO metadata |

Only ACTIVE products with an active brand and an active category are public;
exact stock quantities never leave the server (`available` indicators only).

### Administrative endpoints (ADMIN only)

- **Categories**: `GET/POST /api/v1/admin/categories`, `GET/PATCH/DELETE /:id`,
  `PATCH /:id/status` — search, status filter, reordering via `sortOrder`.
- **Brands**: `GET/POST /api/v1/admin/brands`, `GET/PATCH/DELETE /:id`,
  `PATCH /:id/status` — search, pagination, product counts.
- **Products**: `GET/POST /api/v1/admin/products`, `GET/PATCH/DELETE /:id`
  (DELETE archives), `PATCH /:id/status` (publish requires ≥1 category and an
  active default variant), plus:
  - `POST /:id/variants`, `PATCH /:id/variants/:variantId` (price, options,
    default flag — SKU auto-generated when omitted)
  - `POST /:id/images`, `PATCH/DELETE /:id/images/:imageId`,
    `POST /:id/images/:imageId/primary`
  - `PUT /:id/attributes` (replace set), `PUT /:id/options` (replace structure;
    clears variant↔value links)
- **Inventory**: `GET /api/v1/admin/inventory` (search by product name/SKU,
  availability filter, pagination), `GET /:variantId`,
  `POST /:variantId/adjustments` (transactional stock + audit movement;
  negative stock rejected unless backorder), `GET /:variantId/movements`.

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
`DATABASE_ERROR`, `INTERNAL_ERROR`. Money values are exact decimal strings
(`"129.99"`) — never floats.

## Frontend Integration (Next.js)

- **Auth**: login returns `data.accessToken` (send as `Authorization: Bearer`,
  keep in memory) + refresh cookie (`credentials: 'include'` required). Silent
  refresh: `POST /api/v1/auth/refresh`. Logout: `POST /api/v1/auth/logout`.
- **Catalog**: browse via `/api/v1/products` (filters above), `/api/v1/products/:slug`,
  `/api/v1/categories` (tree) and `/api/v1/brands` — all public.
- **Errors**: non-2xx → `success: false` envelope with
  `error.code/message/details` (per-field validation messages on 400s).
- Local development note: `localhost:3000 → localhost:3001` is same-site, so
  the default `SameSite=Lax` cookie works with `credentials: 'include'`.
  Cross-site production needs `REFRESH_COOKIE_SAMESITE=none` **and**
  `REFRESH_COOKIE_SECURE=true` (HTTPS).

## Known Local Notes

- Backend default port is **3001** (the Next.js dev server owns 3000).
- On this machine a local Windows PostgreSQL service occupies 5432; the Docker
  database is therefore published on **5433** via `POSTGRES_PORT` in `.env`.
- The project is an **ESM** project (`"type": "module"`) — NestJS 12 packages
  are ESM-only, and Vitest is the test runner (Jest cannot require ESM-only
  packages inside its VM before Node 24.9).
