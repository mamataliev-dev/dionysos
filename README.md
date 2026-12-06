# Dionysos: stock balance app

A stock balance app for warehouse workers. A NestJS API stores products and stock movements in PostgreSQL, and a mobile-first Next.js page lets workers search products, receive and write off stock, add products and see a product's history. The repo also holds the delivery pipeline around it: Docker Compose, nginx, CI and backups.

## How to launch

Get the code first. All commands below run from the repository root.

```bash
git clone https://github.com/mamataliev-dev/dionysos.git
cd dionysos
```

### Option 1: Docker Compose (recommended)

Needs Docker with Compose. Starts PostgreSQL, a one-shot migration (`prisma migrate deploy`), the NestJS API, the Next.js web app and nginx, in that order. Each service waits for the previous one to be healthy (or, for `migrate`, to finish). The API, web, migrate and nginx containers run as a non-root user, and the PostgreSQL server runs as `postgres`. nginx uses the `nginxinc/nginx-unprivileged` image and listens on port 8080 inside its container.

```bash
docker compose up -d --build
open http://127.0.0.1:8080                 # the stock app (nginx sends / to the web app)
curl http://127.0.0.1:8080/api/products    # nginx sends /api/* to the API
curl http://127.0.0.1:8080/healthz         # liveness (the API's /api/healthz), never touches the database
curl http://127.0.0.1:8080/api/readyz      # readiness: database reachable and tables exist
docker compose down                        # stop (add -v to also delete the database volume)
```

Products and movements survive `docker compose restart` and `down` (without `-v`) through the `db-data` volume. The API docs (`/api/docs`) are off in this stack, because the API runs with `NODE_ENV=production`; set `ENABLE_DOCS=true` on the `api` service to turn them on.

Optional variables: `HTTP_PORT` (host port, default `8080`), `API_LOG_LEVEL` (API log level, default `info`) and `POSTGRES_PASSWORD` (default `apppass`, change it outside local testing).

Use only letters, digits, `-`, `.`, `_` and `~` in `POSTGRES_PASSWORD`. Compose puts it into the database URL without encoding it, so characters such as `@`, `#` or `/` make `migrate` fail, and its error message can show part of the password.

### Option 2: Run locally with Node.js

Needs Node.js 24 or newer, [pnpm](https://pnpm.io) and a running PostgreSQL.

For pnpm, `corepack enable` installs the pinned version. Some Node.js versions (25 and newer) ship without corepack; there, run `npm install -g pnpm@10.31.0`.

If you have no PostgreSQL, start one with Docker (the database of the Compose stack is not published to the host):

```bash
docker run -d --name dionysos-pg \
  -e POSTGRES_USER=appuser -e POSTGRES_PASSWORD=apppass -e POSTGRES_DB=appdb \
  -p 127.0.0.1:5432:5432 postgres:18-alpine
docker exec dionysos-pg pg_isready -h 127.0.0.1 -U appuser -d appdb   # repeat until it says "accepting connections"
```

Its connection URL, for `.env`:

```
DATABASE_URL=postgresql://appuser:apppass@127.0.0.1:5432/appdb
```

If port 5432 is taken, change the first `5432` in `-p` and the port in the URL.

Then:

```bash
pnpm install --frozen-lockfile                 # also generates the Prisma client
cp .env.example .env                           # then set DATABASE_URL (and optionally PORT)
pnpm --filter @dionysos/api db:migrate         # applies the migrations; safe to run again
pnpm --filter @dionysos/api dev                # API on PORT (default 3000), reads .env; keeps running
# in a second terminal:
pnpm --filter @dionysos/web dev                # web app on http://localhost:3001; keeps running
```

The web `dev` command builds `packages/shared` first. If you change that package, restart the command.

### Configuration

| Variable               | Used by         | Required | Default                 | Description                                                                                  |
| ---------------------- | --------------- | -------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | api             | yes      | -                       | PostgreSQL connection URL (`postgres://` or `postgresql://`). Never shown in error messages. |
| `PORT`                 | api             | no       | `3000`                  | HTTP port the API listens on (1-65535)                                                       |
| `NODE_ENV`             | api             | no       | `production`            | `development` prints readable logs, `test` silences them by default                          |
| `LOG_LEVEL`            | api             | no       | `info`                  | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. Default `silent` under test. In Compose, set `API_LOG_LEVEL` |
| `ENABLE_DOCS`          | api             | no       | on outside production   | `true` or `false`: serves Swagger UI at `/api/docs` and the OpenAPI JSON at `/api/docs-json` |
| `API_URL`              | web (build)     | no       | `http://localhost:3000` | Where the dev rewrite sends `/api/*`. Baked in at `next build`                               |
| `NEXT_PUBLIC_API_BASE` | web (build)     | no       | `/api`                  | Path the browser calls. Inlined at build time                                                |
| `HTTP_PORT`            | Compose         | no       | `8080`                  | Host port for nginx (bound to `127.0.0.1`)                                                   |
| `POSTGRES_PASSWORD`    | Compose         | no       | `apppass`               | Database password (letters, digits, `-._~`). Change it outside local testing                 |

An invalid value stops the API at startup with a clear message. See `.env.example`.

### Tests

```bash
pnpm test        # workspace tests, no database needed
pnpm lint        # ESLint
pnpm typecheck   # tsc --noEmit in every package
```

Without a database, `pnpm test` skips the API tests that run real queries (receive, write-off, write-off below zero and others). To run them too, start a throwaway PostgreSQL, because **they empty the tables**:

```bash
docker run -d --name test-dionysos-pg \
  -e POSTGRES_USER=appuser -e POSTGRES_PASSWORD=apppass -e POSTGRES_DB=appdb \
  -p 127.0.0.1:55432:5432 postgres:18-alpine
docker exec test-dionysos-pg pg_isready -h 127.0.0.1 -U appuser -d appdb   # repeat until it says "accepting connections"

export TEST_DATABASE_URL=postgresql://appuser:apppass@127.0.0.1:55432/appdb
DATABASE_URL=$TEST_DATABASE_URL pnpm --filter @dionysos/api db:migrate
pnpm --filter @dionysos/api test

unset TEST_DATABASE_URL
docker rm -f -v test-dionysos-pg
```

### API (`apps/api`)

The NestJS API. Docker Compose runs it (see above); to run it locally, use the same `.env`:

```bash
pnpm --filter @dionysos/api build
pnpm --filter @dionysos/api start      # listens on PORT (default 3000)
curl http://127.0.0.1:3000/api/healthz # liveness, never touches the database
curl http://127.0.0.1:3000/api/readyz  # readiness: database reachable and tables exist
```

- All routes live under the `/api` prefix.
- It reads `DATABASE_URL` and `PORT` and optionally `NODE_ENV` (`development` prints readable logs) and `LOG_LEVEL`. Startup fails with a clear message if `DATABASE_URL` is missing or invalid. The message never includes the URL.
- It starts and keeps running while the database is down. `/api/healthz` stays `200`, and `/api/readyz` returns `503` until the database is reachable and the `products` and `stock_movements` tables exist. The tables are created by the migration step below, never by the app.
- Every error response has the shape `{ "statusCode", "error", "message" }`, for example `{ "statusCode": 503, "error": "Service Unavailable", "message": "database unavailable" }`. Unexpected errors return a generic `500` message and are logged, not shown to the client.
- `SIGTERM` and `SIGINT` shut it down gracefully and close the database pool. It forces an exit after 10 seconds.
- Logs are JSON (see [Logging](#logging)).

#### Logging

- Each request writes one line with the request id, method, URL (including the query string, so search terms appear), status and response time. Headers and bodies are not logged. `/api/healthz` requests are not logged.
- The level follows the status: `5xx` is `error`, `4xx` is `warn`, the rest `info`. So `LOG_LEVEL=warn` keeps only failed requests and errors.
- A successful create, receive or write-off also logs an `info` line with the SKU and balance (and the quantity moved). The `reason` is never logged.
- Lines written while handling a request carry the same request id, which is returned in the `X-Request-Id` response header. nginx sets it; without nginx the API accepts a client's id of 8-64 letters, digits or dashes and otherwise generates one.
- The nginx access log ends each line with `request_id=<id>`, so `docker compose logs nginx api | grep <id>` shows the client address next to the API's lines. `/healthz` is not in the nginx access log.
- In the Compose stack, change the level with `API_LOG_LEVEL=debug docker compose up -d api` (a `LOG_LEVEL` in your shell is ignored), and read the logs with `docker compose logs -f api`.
- Every Compose service uses the `json-file` driver limited to 3 files of 10 MB, so about 30 MB per container. Older lines are dropped, and a recreated container starts with empty logs.

#### Endpoints

| Method and path                                       | Success                                                                                                                                    | Errors                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/products` `{ sku, name, qty? }`            | `201` with `{ sku, name, qty, createdAt, updatedAt }`; `qty` (default 0) above 0 is recorded as a `RECEIVE` movement, reason "Initial stock"                                                                                   | `400` invalid SKU (`LETTERS-DIGITS`, 3-20 characters) an empty name or one over 200 characters, or `qty` not an integer from 0 to 2147483647; `409` SKU exists, ignoring letter case                          |
| `GET /api/products?search=&sort=&dir=&page=&pageSize=` | `200` with `{ items: [{ sku, name, qty, createdAt, updatedAt }], total }`, sorted by SKU by default (case-sensitive, in the database collation order; see `sort` and `dir` below) | `400` `page` < 1 or > 1000000, `pageSize` < 1 or > 100, `search` over 100 characters                                                 |
| `POST /api/products/{sku}/receive` `{ qty, reason? }` | `200` with the product and its new balance                                                                                                 | `400` `qty` not a positive integer (max 2147483647) or `reason` over 255 characters; `404` unknown SKU; `409` balance would overflow |
| `POST /api/products/{sku}/ship` `{ qty, reason? }`    | `200` with the product and its new balance                                                                                                 | `400` as above; `404` unknown SKU; `409` not enough stock (the message states the available quantity)                                |
| `GET /api/products/{sku}/history?page=&pageSize=`     | `200` with `{ items: [{ id, type, qty, balanceAfter, reason, createdAt }], total }`, newest first                                          | `404` unknown SKU                                                                                                                    |

- A NUL character in `name`, `reason`, `search` or the `{sku}` in the path answers `400`, because PostgreSQL cannot store it.
- Every database-backed route returns `503` with `database unavailable` while the database is unreachable.
- `sort` (`sku`, `name`, `createdAt`, `updatedAt` or `qty`, default `sku`) and `dir` (`asc` or `desc`, default `asc`) order the list. Rows with equal values keep a stable order, so pages never repeat or skip a row. SKU and name sort case-sensitively, following the database collation. Any other value answers `400`.
- `search` matches the SKU or the name anywhere in it, ignoring letter case. `%` and `_` in the search text are matched literally. A blank `search` is ignored. `pageSize` defaults to 20, `page` to 1. `items` and `total` come from one query, so they agree.
- SKUs are looked up ignoring letter case, so `a-100` finds `A-100`. The SKU is stored as it was entered.
- Receive and ship change the balance and record the movement in one transaction. Ship is a single conditional `UPDATE ... WHERE qty >= n`, so concurrent write-offs can never take the balance below 0.
- The OpenAPI document is served at `/api/docs-json` and a browsable UI at `/api/docs`, but only when docs are enabled. Set `ENABLE_DOCS=true` or `false`; the default is on outside production (`NODE_ENV` defaults to `production`, so they are off unless you set it or the flag).
- `apps/api/test/stock.e2e-spec.ts` (receive, write-off, write-off below zero, rejected requests, concurrent races, history) and `apps/api/test/products.db.e2e-spec.ts` (create, duplicate SKU, SKU format, list, search, pagination) run the real SQL. Like the schema tests, they run only when `TEST_DATABASE_URL` is set and they empty the two tables, so use a throwaway database. Jest runs them one file at a time. The service unit tests (`apps/api/src/*/*.service.spec.ts`) need no database.

#### Error codes

Every error response is `{ "statusCode", "error", "message" }`.

| Code  | When                                                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------- |
| `400` | Validation failed: bad SKU format, name empty or too long, bad `qty`, `reason` too long, a NUL character, or bad `page`, `pageSize`, `sort`, `dir` or `search` |
| `404` | Unknown SKU                                                                                                   |
| `409` | SKU already exists (ignoring case), not enough stock to write off, or the balance would overflow             |
| `500` | Unexpected error. The message is generic and the details are only logged                                      |
| `503` | Database unreachable (`database unavailable`), or `/api/readyz` while the database or tables are missing      |

The web app shows `502`, `503`, `504` and network failures as "Can't reach the server", and other `4xx` with the server's message.

#### Database migrations (Prisma)

```bash
pnpm --filter @dionysos/api db:migrate    # prisma migrate deploy; safe to run again
pnpm --filter @dionysos/api db:status     # which migrations are applied
pnpm --filter @dionysos/api db:generate   # generate the Prisma client (not committed)
```

- The schema is in `apps/api/prisma/schema.prisma`, the migrations in `apps/api/prisma/migrations/`. The `db:*` commands read `DATABASE_URL` from the environment or the repo's `.env` (the environment wins), and `db:migrate` and `db:status` stop with a clear error if it is missing. `db:migrate` applies only the migrations that are still pending, so a second run changes nothing.
- Tables: `products` (`sku`, `name`, `qty`, timestamps; `updated_at` defaults to now, but only Prisma refreshes it on update) and `stock_movements` (`product_id`, `type` `RECEIVE` or `SHIP`, `qty`, `balance_after`, optional `reason`, `created_at`).
- The database enforces the rules as a last line of defense: `qty >= 0`, movement `qty > 0`, the `LETTERS-DIGITS` SKU format, and SKUs unique ignoring letter case (a unique index on `lower(sku)`). These constraints are written by hand in the migration SQL, because `schema.prisma` cannot express them.
- Never edit a migration that is already committed. Add a new one. To write a migration, use `prisma migrate diff` to get the SQL, add it by hand, and check it with `db:migrate`.
- The schema tests in `apps/api/test/schema.e2e-spec.ts` run only when `TEST_DATABASE_URL` points to a migrated, throwaway database. Each test empties `products` and `stock_movements` inside a transaction that is rolled back, so existing rows do not affect the result, but do not point it at a database you care about. Without it they are skipped.

### Backup and restore

```bash
scripts/db-backup.sh backup [FILE]         # gzip-compressed SQL, default: backups/stock-<timestamp>.sql.gz
scripts/db-backup.sh restore FILE [--yes]  # replaces the tables in one transaction
```

With `DATABASE_URL` set it uses local `pg_dump`/`psql`. Otherwise it uses the `db` service of the Compose stack (start it with `docker compose up -d db`).

## Behavior

- `GET /api/healthz` always answers without querying the database.
- `GET /api/readyz` returns `503` when the database is down or a table is missing.
- During a database outage the API keeps running and returns `503 database unavailable` on database-backed routes. It recovers on its own when the database comes back.
- Migration is a separate step. The API never creates tables itself.
- The API shuts down gracefully (exit code 0) on a stop signal.

### Web app (`apps/web`)

The Next.js frontend: product table with search, sorting and pagination, receive, write off, add product and history, built mobile-first from the Figma design. Docker Compose runs it behind nginx.

```bash
pnpm --filter @dionysos/api start        # the API, on PORT (default 3000)
pnpm --filter @dionysos/web dev          # http://localhost:3001
pnpm --filter @dionysos/shared build     # once on a fresh clone, before the web tests (root `pnpm test` does it)
pnpm --filter @dionysos/web test         # Vitest, no API or database needed
pnpm exec playwright install chromium   # once, from apps/web: downloads the browser the e2e tests use
pnpm --filter @dionysos/web test:e2e      # Playwright at a phone viewport; needs a migrated database and the API running
```

- The browser calls the API on its own origin under `/api`. nginx routes it in production. In development a rewrite in `apps/web/next.config.ts` sends `/api/*` to `API_URL` (default `http://localhost:3000`). Next.js bakes the rewrite into the build, so `API_URL` must be set when running `next build`; changing it at `next start` has no effect. `NEXT_PUBLIC_API_BASE` (default `/api`) changes the path the browser calls and is inlined at build time. Next.js reads `.env` files from `apps/web`, not the repo root, so set these in the environment or in `apps/web/.env.local`.
- The web app listens on port 3001 so it does not clash with the API. `test:e2e` starts its own dev server on that port, or reuses one that is already running (outside CI). The tests and the readiness check call `/api` through that server, so they use the API it was started with; `API_URL` only applies when Playwright starts the server itself.
- Theme tokens (color, type, radius, shadow, tap target) are in `apps/web/src/app/globals.css`. The base components are in `apps/web/src/components/ui/`, and the API client and its error mapping are in `apps/web/src/lib/api/`.
- A `503`, `502` or `504` response, or a network failure, becomes "Can't reach the server". In development, a plain-text `500` from the rewrite proxy (API not running) counts too. Other `4xx` responses show the server's own message. Anything else shows a generic message, never the server's internal details.

## What's done

- [x] NestJS API with Prisma and PostgreSQL: products, receive, write-off, history, health checks
- [x] Next.js web app: product table, search, receive and write-off, add product, history
- [x] Separate migration step (`prisma migrate deploy`), safe to run repeatedly
- [x] Dockerfiles for the API and the web app, and a Docker Compose stack: PostgreSQL 18, migrate, api, web, nginx, with health checks
- [x] Database backup and restore script
- [x] GitHub Actions CI: lint, type-check, build, tests, image builds, migration (run twice), API checks, web Playwright e2e tests, database outage and recovery, graceful shutdown, Compose smoke test
- [x] Dependabot for GitHub Actions and pnpm (root and both apps)

## Project layout

```
apps/api/         NestJS API, Prisma schema and migrations, Dockerfile
apps/web/         Next.js web app, Dockerfile
packages/shared/  shared validation rules and types
nginx/            reverse proxy config
scripts/          backup and restore script
tests/hooks/      tests for the Claude Code guard-rail hooks
.claude/          Claude Code instructions, hooks and the /smoke command
.github/          CI workflow and Dependabot
AGENTS.md         guidance for AI coding agents
AI.md             how AI was used to build this project
```
