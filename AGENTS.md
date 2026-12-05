# AGENTS.md

Guidance for AI coding agents working in this repository. Human-oriented docs live in [README.md](README.md); planning docs live in [specs/](specs/) (`roadmap.md`, `requirements.md`).

## Project

Dionysos is a stock balance app, built as a pnpm monorepo on Node.js 24 or newer:

| Path              | What it is                                                             |
| ----------------- | ---------------------------------------------------------------------- |
| `apps/api`        | NestJS API (CommonJS), Prisma ORM, PostgreSQL                          |
| `apps/web`        | Next.js 16 (App Router), Tailwind v4, Vitest + Testing Library         |
| `packages/shared` | Shared DTO rules and types, compiled to CommonJS in `dist/`            |
| `src/`, `test/`   | Legacy visit counter (plain CommonJS, `pg` only). To be removed later. |

The legacy visit counter is a minimal mock backend for DevOps practice. Leave it alone unless the task is about it.

## Commands

```bash
pnpm install --frozen-lockfile        # install (also generates the Prisma client)
pnpm test                             # legacy + workspace tests (no database needed)
pnpm lint                             # ESLint (legacy src/ and test/ are excluded)
pnpm typecheck                        # builds shared, then tsc --noEmit everywhere
pnpm build                            # build every package
pnpm format:check                     # Prettier check (use `pnpm format` to fix)

pnpm --filter @dionysos/api dev            # API with watch mode (reads .env)
pnpm --filter @dionysos/api test           # Jest, no database needed
pnpm --filter @dionysos/api db:migrate     # prisma migrate deploy; safe to repeat
TEST_DATABASE_URL=... pnpm --filter @dionysos/api test   # also runs DB-backed tests
pnpm --filter @dionysos/web dev            # http://localhost:3001, /api rewritten to API_URL
pnpm --filter @dionysos/web test           # Vitest

pnpm legacy:migrate / pnpm legacy:start    # legacy visit counter
```

Before declaring work done, run `pnpm lint`, `pnpm typecheck` and `pnpm test`.

## Verification caveats

- Most tests use fakes (`fakeDb()` for legacy, a fake `PrismaService` in the API). A green run does **not** verify SQL, queries, startup or shutdown.
- Check database changes against a real PostgreSQL instance. Set `TEST_DATABASE_URL` to also run `schema.e2e-spec.ts`, `products.db.e2e-spec.ts` and `stock.e2e-spec.ts`. They empty the tables they use.
- API tests run with `NODE_OPTIONS=--experimental-vm-modules` (the Prisma runtime uses dynamic import). The package scripts already set it.

## Rules that apply everywhere

- Update [README.md](README.md) when configuration, endpoints or runtime behavior change.
- Error messages must never include `DATABASE_URL`; it contains the password.
- Do not commit `.env` or other secrets. Use `.env.example` for new variables.
- Validation rules (DTOs) exist in both `apps/api` and `packages/shared`. Change both together.
- Run `pnpm --filter @dionysos/shared build` before building or type-checking `apps/web` (the root scripts already do).

## apps/api

- Entry: `src/main.ts`. The pipe and exception filter are registered in `app.module.ts`; the `/api` prefix and OpenAPI are in `setup.ts` (shared with e2e tests).
- Config is validated in `src/config/config.ts`.
- Feature modules: `products/` (create, list, history) and `stock/` (receive, ship).
- **Data access: only the Prisma ORM in services.** No raw SQL, no `pg`, no `$queryRaw`. Services wrap work in `PrismaService.guard()`, which turns connection failures into `503 database unavailable`. Other Prisma errors pass through so services can map them (`P2002` and `P2020` to `409`).
- Shipping must stay a single conditional `updateMany` (`WHERE qty >= n`).
- Case-insensitive filters do not escape `%` and `_`. Route SKU and search filters through `bySku()` / `escapeLike()` in `products/sku.ts`. Lists sort by `sku` case-sensitively.
- `DatabaseService` keeps a small `pg` pool used **only** by the `/readyz` table check. It connects lazily and survives database outages.
- Keep `@nestjs/swagger` on 11.x (12.x needs Nest 12 and is ESM-only).

### Prisma and migrations

- Never run `prisma migrate dev`. Never edit a committed migration (a hook blocks it).
- Get SQL with `prisma migrate diff`, add what `schema.prisma` cannot express by hand (the CHECK constraints and the unique index on `lower(sku)`), then apply with `db:migrate`.
- The generated client in `src/generated/` is gitignored. `pnpm install` generates it; `db:generate` regenerates it.
- Migration is a separate deployment step. The app never creates tables itself.

## apps/web

> This is **not** the Next.js you know. Next 16 has breaking changes. Read the relevant guide in `node_modules/next/dist/docs/` before writing code, and heed deprecation notices. See also [apps/web/AGENTS.md](apps/web/AGENTS.md).

- The design comes from the Figma file named in `specs/roadmap.md` (Phase 6). Tokens are Tailwind v4 `@theme` variables in `src/app/globals.css` and keep the Figma names (`color/accent` is `--color-accent`, so `bg-accent`). Do not hardcode colors or sizes the tokens already cover.
- Phone/desktop breakpoint is Tailwind's `md` (768 px). Minimum tap target is 48 px (`min-h-tap`).
- Base components live in `src/components/ui/`, each with a Vitest test beside it. Icons are Lucide, re-exported with the Figma names from `icons.ts`.
- `responsive-dialog.tsx` is a bottom sheet below `md` and a dialog from `md` up. It returns focus itself.
- All API calls go through `src/lib/api/client.ts` (`request()`), which only throws `ApiError`. `errors.ts` maps responses to UI text. 502, 503, 504 and network failures show "Can't reach the server"; internal details never reach the screen. The browser always calls the relative `/api`, never an absolute API URL.
- `/preview` is a temporary page that renders every base component. Remove it when the product screens replace it.
- ESLint runs from the root config. `eslint-config-next` is not used because its plugins do not support ESLint 10.

## Legacy visit counter (src/, test/)

- `server.js` and `migrate.js` are the entry points. Both read config via `config.js` and build the database with `createDb()`. `app.js` (`createApp(db, { hostname, logger })`) must not import `pg` or read the environment. All SQL lives in `db.js`.
- If the methods `app.js` calls on `db` change, update `fakeDb()` in `test/app.test.js` too.
- Preserve: the app starts and keeps running during a database outage; `/healthz` never queries the database; `/readyz` checks the database and the table; only `GET /` with a valid user name increments a counter; handler errors return `503 database unavailable`.
- `pnpm legacy:*` scripts load `.env`; `node src/server.js` does not.

## Style and workflow

- TypeScript in the new packages; the legacy code is plain CommonJS and is not linted.
- Run Prettier (`pnpm format`) on files you touch.
- Keep changes small and focused. Commit messages follow Conventional Commits (`feat:`, `fix:`, `test:`, `refactor:`, `ci:`).
- Claude Code users: [.claude/CLAUDE.md](.claude/CLAUDE.md) holds the same guidance for that tool. Keep the two consistent when either changes.
