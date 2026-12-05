# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A visit counter: a deliberately minimal mock backend for DevOps practice. It is plain CommonJS on Node.js 24 or newer, with `pg` as its only runtime dependency. The repo is becoming a pnpm monorepo (`apps/api`, `apps/web`, `packages/shared`) that replaces it; the visit counter stays at the root until it is removed. [README.md](../README.md) documents the configuration, endpoints and runtime behavior that operators rely on, so update it when any of these change.

## Commands

```bash
pnpm install --frozen-lockfile   # install dependencies
pnpm test                   # legacy tests plus workspace tests (no database needed)
pnpm lint                   # ESLint (legacy src/ and test/ are excluded)
pnpm typecheck              # tsc --noEmit in every package
pnpm build                  # build every package
node --test test/app.test.js                       # run one test file
node --test --test-name-pattern="database outage"  # run tests with matching names
pnpm legacy:migrate         # create the table; safe to run again
pnpm legacy:start           # start the server
pnpm --filter @dionysos/api dev     # NestJS API with watch mode (reads .env)
pnpm --filter @dionysos/api test    # API tests (Jest, no database needed)
pnpm --filter @dionysos/api db:migrate   # prisma migrate deploy; safe to run again
TEST_DATABASE_URL=... pnpm --filter @dionysos/api test   # also runs the schema tests against a migrated database
```

The legacy visit counter has no build step and is not linted. The new packages are built, linted and type-checked.

`pnpm legacy:start` and `pnpm legacy:migrate` load `.env` if it exists, and variables already in the environment take priority. `node src/server.js` does not load `.env`.

## Architecture

- [src/server.js](../src/server.js) and [src/migrate.js](../src/migrate.js) are the two entry points. Both read the environment through [src/config.js](../src/config.js) and build the database object with `createDb()`. `server.js` also handles the process lifecycle, including graceful shutdown.
- [src/app.js](../src/app.js): `createApp(db, { hostname, logger })` returns an `http.Server` that is not yet listening. It does not import `pg` or read the environment. Routes are GET only, and any error thrown by a handler is logged and returned as `503 database unavailable`.
- [src/db.js](../src/db.js) contains all the SQL, including the schema in `migrate()`.

The tests replace the database with `fakeDb()` in [test/app.test.js](../test/app.test.js). If the methods that `app.js` calls on `db` change, update the fake too. No test runs `db.js`, `server.js` or `migrate.js`, so a passing test run does not verify SQL, startup or shutdown. Check those changes against a real PostgreSQL instance.

### apps/api (NestJS, CommonJS)

- [apps/api/src/main.ts](../apps/api/src/main.ts) bootstraps the app. Pipe and exception filter are registered in [app.module.ts](../apps/api/src/app.module.ts), and the `/api` prefix in [setup.ts](../apps/api/src/setup.ts), which the e2e tests share.
- [config/config.ts](../apps/api/src/config/config.ts) validates the environment. Its error messages must not include `DATABASE_URL`.
- [database/database.service.ts](../apps/api/src/database/database.service.ts) owns the `pg` pool. It connects lazily and handles pool errors, so the app survives a database outage. `REQUIRED_TABLES` lists what `/api/readyz` checks.
- [apps/api/prisma/](../apps/api/prisma/) holds the Prisma schema and migrations. `schema.prisma` cannot express the CHECK constraints or the unique index on `lower(sku)`, so they are hand-written in the migration SQL. Never edit a committed migration (a hook blocks it) and never run `prisma migrate dev`. Get SQL with `prisma migrate diff`, add the constraints by hand, and apply it with `db:migrate`. The generated client in `src/generated/` is gitignored, so run `db:generate` first.
- Feature modules: [products/](../apps/api/src/products/) (create, list, history) and [stock/](../apps/api/src/stock/) (receive, ship). They run raw SQL through `DatabaseService.query()` and `transaction()`, not the Prisma client (Prisma owns the schema and migrations only). `DatabaseService` turns connection failures into `503 database unavailable`. Other database errors pass through, so services can map them (for example unique violation to `409`). Ship must stay one conditional `UPDATE ... WHERE qty >= n`. DTO rules repeat the ones in `packages/shared`, so change both together. OpenAPI is set up in `setup.ts`. `@nestjs/swagger` must stay on 11.x: 12.x needs Nest 12 and is ESM-only.
- The tests in `apps/api` fake `DatabaseService`, so they do not verify SQL, except `test/schema.e2e-spec.ts` and `test/stock.e2e-spec.ts`, which run against a real database when `TEST_DATABASE_URL` is set (both empty the tables). Check database changes against a real PostgreSQL instance, as with the legacy code.

## Behavior to preserve

- Migration is a separate deployment step. The app never creates the table itself.
- The app starts and keeps running during a database outage. `/healthz` never queries the database, while `/readyz` checks that the database is reachable and the table exists.
- Only `GET /` with a valid user name increments a counter.
- Configuration error messages must not include `DATABASE_URL`, because it contains the password.
