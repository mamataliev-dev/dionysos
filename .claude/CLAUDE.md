# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Dionysos is a stock balance app: a pnpm monorepo on Node.js 24 or newer with `apps/api` (NestJS, Prisma, PostgreSQL), `apps/web` (Next.js) and `packages/shared`. It runs as a Docker Compose stack: `db` → `migrate` → `api` → `web` → `nginx` (Dockerfiles in `apps/api/` and `apps/web/`, config in `docker-compose.yml` and `nginx/`). [README.md](../README.md) documents the configuration, endpoints and runtime behavior that operators rely on, so update it when any of these change.

## Commands

```bash
pnpm install --frozen-lockfile   # install dependencies
pnpm test                   # workspace tests (no database needed)
pnpm lint                   # ESLint
pnpm typecheck              # tsc --noEmit in every package
pnpm build                  # build every package
pnpm --filter @dionysos/api dev     # NestJS API with watch mode (reads .env)
pnpm --filter @dionysos/api test    # API tests (Jest, no database needed)
pnpm --filter @dionysos/api db:migrate   # prisma migrate deploy; safe to run again
TEST_DATABASE_URL=... pnpm --filter @dionysos/api test   # also runs the schema tests against a migrated database
pnpm --filter @dionysos/web dev     # Next.js on http://localhost:3001; /api is rewritten to API_URL (default :3000)
pnpm --filter @dionysos/web test    # Vitest + Testing Library (no API or database needed)
pnpm --filter @dionysos/web test:e2e   # Playwright at 390x844; needs a migrated database and the API running (API_URL, default :3000)
```

Docker: `docker compose up -d --build` starts the whole stack (nginx on `127.0.0.1:${HTTP_PORT:-8080}`). `.claude/scripts/smoke.sh docker-compose.yml nginx 8080 /healthz db` (or `/smoke`) tests it under a throwaway project name. The API image has two targets: `migrate` (runs `prisma migrate deploy`) and `api`; build with `-f apps/api/Dockerfile` and the repo root as context. `scripts/db-backup.sh` backs up and restores the database.

## Architecture

- The app is split into `apps/api` (the `/api` backend), `apps/web` (the UI) and `packages/shared` (validation rules and types). In Compose, nginx sends `/api/*` to the API and everything else to the web app; `/healthz` is the API's `/api/healthz`.

### apps/api (NestJS, CommonJS)

- [apps/api/src/main.ts](../apps/api/src/main.ts) bootstraps the app. Pipe and exception filter are registered in [app.module.ts](../apps/api/src/app.module.ts), and the `/api` prefix in [setup.ts](../apps/api/src/setup.ts), which the e2e tests share.
- [config/config.ts](../apps/api/src/config/config.ts) validates the environment. Its error messages must not include `DATABASE_URL`.
- [database/database.service.ts](../apps/api/src/database/database.service.ts) owns a small `pg` pool used only by the `/readyz` check (`REQUIRED_TABLES` lists what it checks). It connects lazily and handles pool errors, so the app survives a database outage. Services do not use it; they use `PrismaService`.
- [apps/api/prisma/](../apps/api/prisma/) holds the Prisma schema and migrations. `schema.prisma` cannot express the CHECK constraints or the unique index on `lower(sku)`, so they are hand-written in the migration SQL. Never edit a committed migration (a hook blocks it) and never run `prisma migrate dev`. Get SQL with `prisma migrate diff`, add the constraints by hand, and apply it with `db:migrate`. The generated client in `src/generated/` is gitignored; `pnpm install` generates it (`postinstall`), and `db:generate` regenerates it. Tests run with `NODE_OPTIONS=--experimental-vm-modules` because the Prisma runtime uses a dynamic import.
- Feature modules: [products/](../apps/api/src/products/) (create, list, history) and [stock/](../apps/api/src/stock/) (receive, ship). They use the Prisma client through [prisma/prisma.service.ts](../apps/api/src/prisma/prisma.service.ts) and **only** the ORM: no raw SQL, no `pg`, no `$queryRaw` in services (see the data access rule in `specs/roadmap.md`). `PrismaService.guard()` turns connection failures (Prisma `P1001`, `P1002`, `P1008`, `P1017`, `P2024`) into `503 database unavailable`; each service wraps its work in `guard()`. Other errors pass through so services can map them (`P2002` unique violation to `409`, `P2020` int overflow to `409`). Ship must stay one conditional `updateMany` (`WHERE qty >= n`). Case-insensitive filters do not escape `%` and `_`, so SKU and search filters go through `bySku()` / `escapeLike()` in [products/sku.ts](../apps/api/src/products/sku.ts). Lists sort by `sku` case-sensitively, because Prisma cannot order by `lower(sku)`. [database/database.service.ts](../apps/api/src/database/database.service.ts) keeps a small `pg` pool only for the `/readyz` table check. DTO rules repeat the ones in `packages/shared`, so change both together. OpenAPI is set up in `setup.ts`. `@nestjs/swagger` must stay on 11.x: 12.x needs Nest 12 and is ESM-only.
- The tests in `apps/api` fake `PrismaService` (`test/prisma-fake.ts` for the service unit tests in `src/*/*.service.spec.ts`), so they do not verify queries, except `test/schema.e2e-spec.ts`, `test/products.db.e2e-spec.ts` and `test/stock.e2e-spec.ts`, which run against a real database when `TEST_DATABASE_URL` is set (all empty the tables; they share `test/db-helpers.ts`, and Jest runs with `maxWorkers: 1` so they never truncate each other's data). Check database changes against a real PostgreSQL instance.

- Logging is `nestjs-pino`; the options are in [common/logger.ts](../apps/api/src/common/logger.ts) and `LOG_LEVEL` is validated in `config.ts` (Compose sets it from `API_LOG_LEVEL`). `configureApp()` registers `pino-http` so it runs before the body parser, and `LoggerModule` uses `useExisting` so requests are not logged twice. Services log with Nest's `Logger`. Never log headers, request bodies, the movement `reason` or whole error objects (use `describeError()`). Every Compose service needs `logging: *logging`.

### apps/web (Next.js 16, App Router)

- The look comes from the Figma file named in `specs/roadmap.md` (Phase 6). Tokens are Tailwind v4 `@theme` variables in [globals.css](../apps/web/src/app/globals.css) and keep the Figma names (`color/accent` is `--color-accent`, so `bg-accent`). The phone/desktop breakpoint is Tailwind's `md` (768 px). The minimum tap target is 48 px (`min-h-tap`). Do not hardcode colors or sizes the tokens already cover.
- Base components are in [components/ui/](../apps/web/src/components/ui/), with a Vitest test beside each. Icons are Lucide, re-exported with the Figma names from `icons.ts`. [responsive-dialog.tsx](../apps/web/src/components/ui/responsive-dialog.tsx) is a bottom sheet below `md` and a dialog from `md` up. It returns focus itself, because it is opened from state and has no `Dialog.Trigger`.
- Accessibility: toasts render inside two live regions that are always in the page (`role="status"` and `role="alert"`, both with an explicit `aria-live`). Radix hides everything outside an open dialog from assistive tech except `aria-live` elements, so an error toast raised from a dialog is still read out. Do not give the toast its own role or add `empty:hidden` to the regions. `ResponsiveDialog` returns focus to its opener, or to `<main>` when the opener is gone or disabled (Write off is disabled at 0 stock). From `md` up each table row has one three-dots button ([action-menu.tsx](../apps/web/src/components/ui/action-menu.tsx), Radix dropdown) with Receive, Write off and History; a pick runs after the menu closes, so a dialog opened from it returns focus to that button. Phone cards use the same menu. The table also shows Created at and Updated at (ISO strings from the API, date only, `lib/format-date.ts`) between Name and In stock, from `lg` up, and every table cell uses the same body text style. Phone cards show the dates too, Created above Updated. The Add product button sits at the right of the search row, icon-only on a phone. The products list (7 rows per page on desktop, 10 cards on a phone, `PAGE_SIZE`) and the history (`HISTORY_PAGE_SIZE`) pad a short page with aria-hidden spacers, and phone cards have a fixed height (`h-36`, text clamped), so every page is as tall as a full one. Both use the shared `Pagination` (`1–7 of N`, always shown). [a11y.test.tsx](../apps/web/src/app/a11y.test.tsx) runs axe on the page and its dialogs, and [contrast.test.ts](../apps/web/src/app/contrast.test.ts) checks the token pairs from `globals.css` against AA. jsdom cannot check layout or contrast, so check those in a browser.
- All calls to the API go through [lib/api/client.ts](../apps/web/src/lib/api/client.ts) (`request()`), which only throws `ApiError`. [errors.ts](../apps/web/src/lib/api/errors.ts) maps responses to UI text: 502, 503, 504 and network failures are "Can't reach the server", other 4xx show the server's message, and anything else is generic, so internal details never reach the screen. The browser always calls the relative `/api`, never an absolute API URL.
- `@dionysos/shared` is compiled to CommonJS in `dist/`. Run `pnpm --filter @dionysos/shared build` before the web build, typecheck or tests, unless you use the root scripts (`build`, `typecheck`, `test`), which already do.
- Playwright specs are in [e2e/](../apps/web/e2e/), not in `src/`, so Vitest does not pick them up. They need the browser installed once (`pnpm exec playwright install chromium` in `apps/web`). They run against the real API through the web server on port 3001 (an already running dev server is reused, together with its `API_URL`) and never empty tables: each test makes its own SKU (`uniqueSku()`). `e2e/global-setup.ts` stops early if `/api/readyz` is not 200. CI runs them after the API checks, against the api image on port 3000, and uploads the report on failure.
- ESLint runs from the root config (React hooks and Next rules for `apps/web`). Both plugins are root devDependencies, because the root config must resolve them. `eslint-config-next` is not used: its plugins do not support ESLint 10.

## Behavior to preserve

- Migration is a separate deployment step. The app never creates tables itself.
- The app starts and keeps running during a database outage. `/api/healthz` never queries the database, while `/api/readyz` checks that the database is reachable and the tables exist.
- Configuration error messages must not include `DATABASE_URL`, because it contains the password.
