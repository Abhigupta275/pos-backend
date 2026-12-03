# Multi-Tenant POS Sales & Inventory API

NestJS · TypeScript · PostgreSQL · Redis backend for a simplified multi-tenant POS system.

## Setup

### Prerequisites (Ubuntu)

- Node.js 20+
- PostgreSQL 12+
- Redis 7+
- pgAdmin (optional GUI)

This project does **not** use Docker.

### Local services used during development

| Service    | Host / Port        | Credentials        |
|------------|--------------------|--------------------|
| PostgreSQL | `127.0.0.1:5435`   | user/pass/db: `pos`|
| Redis      | `127.0.0.1:6379`   | none               |
| API        | `http://localhost:3000/api` | JWT after login |

> If you prefer system PostgreSQL instead of the user-space cluster on `5435`, update `.env` accordingly.

### Start PostgreSQL + Redis (if not already running)

```bash
./scripts/start-local-services.sh
```

### Install & run

```bash
cp .env.example .env
npm install
npm run migration:run
npm run seed
npm run start:dev
```

> E2E tests truncate tables. Re-run `npm run seed` afterward if you need sample data again.

### Tests

```bash
npm run test:e2e
```

Covers:

1. Successful sale + inventory decrement  
2. Failed payment (sale marked `FAILED`, stock unchanged)  
3. Insufficient inventory rejected  
4. Cross-tenant access rejected  
5. Duplicate `Idempotency-Key` does not create a second sale  

### Sample users (after seed)

Password for all: `Password123!`

| Email | Role | Scope |
|-------|------|-------|
| `admin.a@example.com` | MERCHANT_ADMIN | Merchant A |
| `manager.s1@example.com` | STORE_MANAGER | Store 1 |
| `cashier.s1@example.com` | CASHIER | Store 1 |
| `cashier.s2@example.com` | CASHIER | Store 2 |
| `admin.b@example.com` | MERCHANT_ADMIN | Merchant B |
| `cashier.s3@example.com` | CASHIER | Store 3 |

Import `postman/POS_API.postman_collection.json` to explore the API.

---

## Database & schema decisions

- **Multi-tenant root:** `merchants` → `stores` → store-scoped `products` / `inventory` / `sales`
- **Users** belong to a merchant; store-scoped roles also have `storeId`
- **Inventory** is 1:1 with product, constrained with `quantity >= 0`
- **Sales** snapshot product name/SKU/unit price on line items
- **Payments** are 1:1 with sales
- **Idempotency** stored in `idempotency_records` with unique `(key, storeId)`
- Indexes on tenant/store foreign keys and common list filters
- Schema applied via TypeORM migrations (`src/database/migrations`)

## Tenant isolation approach

1. JWT carries `merchantId`, `storeId`, and `role`
2. Every read/write path checks merchant ownership (`assertSameMerchant`)
3. Store-scoped roles cannot pass another store’s ID (`assertStoreAccess` / `resolveStoreId`)
4. Queries for sales/products/inventory always filter by the authenticated merchant (and store when applicable)
5. Changing a UUID in the URL/body cannot reach another tenant’s data — returns `403` or validation `400`

## Transaction & concurrency strategy

Sale creation runs inside a single DB transaction:

1. `SELECT … FOR UPDATE` on inventory rows (pessimistic write lock)
2. Validate products belong to the store + quantities against locked stock
3. Compute totals from **server-side** product prices
4. Charge the payment provider abstraction
5. On payment success: persist sale/items/payment as `COMPLETED` and decrement stock  
   On payment failure: persist `FAILED` sale/payment, **do not** change stock
6. Write the idempotency record in the same transaction

**Concurrent POS example** (`stock=5`, two terminals sell `3`): row locks serialize the updates — one commits, the other sees remaining `2` and fails with insufficient inventory. No oversell.

Optimistic `@VersionColumn` is present as defense-in-depth; correctness under contention comes from the pessimistic locks.

## Idempotency approach

- Clients **must** send `Idempotency-Key` on `POST /api/sales`
- Scope: unique per `(key, storeId)`
- First request stores the response body + status
- Retries with the same key return the stored response (`idempotentReplay: true`) without creating another sale or re-decrementing inventory
- Concurrent duplicates are handled via unique constraint + lookup fallback

## Redis caching

- Used for the read-heavy `GET /api/products?storeId=…` listing
- Cache key: `store:{storeId}:products`
- TTL from `REDIS_TTL_MS` (default 60s)
- Invalidated on product create/update and successful sales (stock changes)
- If Redis is down at boot, the API still runs (cache no-ops)

**Trade-off:** short TTL + explicit invalidation keeps listings fresh enough for POS without complex cache coherence. Not used for inventory writes (those must stay strongly consistent in Postgres).

## Payment abstraction

- `PaymentProvider` abstract class + `PAYMENT_PROVIDER` token
- `MockPaymentProvider` simulates `SUCCESS` / `FAILED`
- Sale flow depends only on the interface — swap provider without touching sale logic
- Request body field `paymentOutcome` forces mock result for demos/tests

## API surface (REST)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/auth/login` | JWT |
| GET | `/api/stores` | Tenant-filtered |
| GET/POST/PATCH | `/api/products` | Cached list |
| GET/PUT | `/api/inventory` | Store inventory |
| POST/GET | `/api/sales` | Requires `Idempotency-Key` on create |
| GET | `/api/health` | Liveness |

Roles: `MERCHANT_ADMIN`, `STORE_MANAGER`, `CASHIER` (enforced via `@Roles` + `RolesGuard`).

## Project structure

```
src/
  common/          # guards, decorators, filters, tenant helpers
  config/          # TypeORM config
  database/        # migrations + seed
  modules/
    auth/
    stores/
    products/
    inventory/
    sales/
    payments/      # provider abstraction + mock
    redis/
```

Controller → Service → TypeORM Repository separation throughout.

## pgAdmin / Redis notes (Ubuntu)

PostgreSQL and Redis run natively (no Docker Compose in this submission).

On this machine:

- **PostgreSQL 12** user-space cluster: data dir `~/pgdata`, port **5435**, user/db `pos`
- **Redis 7.2.5** installed under `~/.local` (`redis-server` / `redis-cli`)
- **pgAdmin 4** installed in `~/.local/pgadmin-venv`

```bash
# Start pgAdmin (desktop/web launcher from the venv)
~/.local/pgadmin-venv/bin/pgadmin4
```

Connect pgAdmin to:

- Host: `127.0.0.1`
- Port: `5435` (or your configured `DB_PORT`)
- Database / user / password: `pos` / `pos` / `pos`

System-wide install alternative (requires sudo):

```bash
sudo apt update
sudo apt install postgresql postgresql-contrib redis-server
# pgAdmin: https://www.pgadmin.org/download/pgadmin-4-apt/
```
