# Allo Inventory — Take-Home Exercise

A Next.js inventory reservation system for multi-warehouse retail. Solves the checkout race condition by temporarily holding stock during payment.

## Setup (local)

### Prerequisites
- Node 18+
- A hosted Postgres instance (Supabase / Neon / Railway — **not local/SQLite**)
- Optionally: an Upstash Redis instance (enables idempotency bonus)

### 1. Clone and install
```bash
git clone <repo-url>
cd allo-inventory
npm install
```

### 2. Configure environment variables
```bash
cp .env.example .env.local
```

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (e.g. `postgresql://user:pass@host/db?sslmode=require`) |
| `REDIS_URL` | Upstash Redis URL (optional — idempotency is disabled if absent) |
| `CRON_SECRET` | Any random string to protect the cron endpoint |

### 3. Run migrations and seed
```bash
npx prisma migrate deploy   # applies prisma/migrations/ to the hosted DB
npx prisma generate         # generates the Prisma client
npm run db:seed             # seeds products, warehouses, stock levels
```

### 4. Start dev server
```bash
npm run dev
# open http://localhost:3000
```

---

## Stock accounting model

The `StockLevel` table has two columns:

| Column | Meaning |
|---|---|
| `total` | Physical units in the warehouse |
| `reserved` | Units currently held by active (PENDING) reservations |
| `available` | `total - reserved` — what new shoppers can reserve |

**On reserve:** `reserved += quantity` → available drops; units are held.

**On release / expiry:** `reserved -= quantity` → units return to the pool; total is unchanged.

**On confirm:** `total -= quantity` AND `reserved -= quantity` → the units physically leave the warehouse (permanent sale).

The net effect on `available` after a confirm is zero — `(total - Q) - (reserved - Q) = total - reserved` — which is correct: those units were already hidden from other shoppers since the reservation was made. If we only decremented `reserved` on confirm, `total` would stay inflated and `available` would increase after a sale, creating phantom stock.

---

## How the concurrency fix works

Two shoppers simultaneously requesting the last unit both read `available = 1`, both pass the stock check, both create reservations — overselling by 1.

### SELECT FOR UPDATE

`POST /api/reservations` uses a Postgres transaction with `SELECT ... FOR UPDATE` to lock the `StockLevel` row before reading it:

```sql
SELECT id, total, reserved
FROM "StockLevel"
WHERE "productId" = $1 AND "warehouseId" = $2
FOR UPDATE;
```

Only after the lock is acquired does the handler check `total - reserved >= quantity`. If two requests race:

- Request A acquires the lock → sees `available = 1` → succeeds (201) → releases lock.
- Request B acquires the lock → sees `available = 0` → returns **409 Conflict**.

Exactly one wins. The same `FOR UPDATE` pattern protects the confirm endpoint against double-confirm races.

---

## Reservation expiry

### Vercel Cron (production)
`vercel.json` schedules `GET /api/cron/expire-reservations` every minute. The handler finds all `PENDING` reservations where `expiresAt < NOW()`, releases each one in a transaction, and returns units to the available pool. The endpoint is protected by `Authorization: Bearer $CRON_SECRET`.

An index on `(status, expiresAt)` keeps the cron query fast even with many reservations.

### Lazy cleanup (defence-in-depth)
`POST /api/reservations/:id/confirm` checks expiry inline before confirming. If the reservation is past `expiresAt`, it releases it and returns **410 Gone** — so expired reservations can never be confirmed even if the cron hasn't run yet.

---

## Bonus: Idempotency

`POST /api/reservations` and `POST /api/reservations/:id/confirm` support the `Idempotency-Key` header. The first call executes and caches the response in Redis with a 1-hour TTL. Retries with the same key return the cached response with `X-Idempotent-Replay: true`, with no side effects. Redis is optional — if `REDIS_URL` is absent, idempotency is silently disabled and all core logic still works.

---

## Trade-offs

**Decisions made:**
- `SELECT FOR UPDATE` over Redis SETNX for locking — correct at the DB level, no extra distributed dependency for correctness (only for idempotency).
- Always fetch reservation state from the API on the checkout page — reliable on refresh, direct links, and new tabs, at the cost of one extra HTTP round-trip per page load.
- Redis is optional — the app degrades gracefully without it.

**Would do differently with more time:**
- Add integration tests firing parallel requests at a single-unit SKU, asserting exactly one 201 and the rest 409.
- Tie reservations to authenticated user sessions so users can't confirm someone else's reservation.
- Auto-select nearest warehouse with available stock instead of requiring manual selection.
- Add server-side polling on the checkout page to reflect expiry without relying solely on the client countdown timer.
