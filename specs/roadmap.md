# Roadmap: Stock Balance App (NestJS + Next.js)

## Overview
Replace the current visit counter with a stock balance app for warehouse workers. A NestJS API stores products and stock movements in PostgreSQL, and a mobile-first Next.js page lets workers search products, receive and write off stock, and add products. The DevOps work already in the repo (Docker Compose, nginx, CI, backups) stays and is adapted to the new services.

Source requirements: [requirements.md](requirements.md).

---

## 1. Analysis

### What exists today
| Area | Current state | What happens to it |
|---|---|---|
| App | Plain Node.js (CommonJS) visit counter, `pg` only, GET routes | **Replaced** by NestJS API |
| Database | PostgreSQL 18, one `counters` table, separate migrate step | **Kept**: new schema, migrations stay a separate step |
| Health | `/healthz` (no DB), `/readyz` (DB + table) | **Kept**: same behavior on the new API |
| Runtime | Graceful shutdown, survives DB outage | **Kept** as rules for the new API |
| Docker | Dockerfile, Compose: nginx, app, migrate, db | **Adapted**: add `web` service, new Dockerfiles |
| nginx | Reverse proxy to app | **Adapted**: `/api` → API, `/` → web |
| CI | Tests, image build, migration, HTTP checks, smoke test | **Adapted** to the monorepo |
| Backup script | `pg_dump`/`psql` of the `counters` table | **Adapted** to the new tables |
| Docs | README, AI.md, CLAUDE.md | **Rewritten** for the new app |

### What the requirements ask for
**Backend:** 4 core endpoints plus history, PostgreSQL persistence, stock that can never go negative, input validation (404, duplicate SKU, `qty` a positive integer), 2–3 automated tests, and `docker compose up` to run everything.

**Frontend:** a product table with zero-stock rows highlighted, search by SKU or name, Receive and Write-off actions with a quantity field that update the table immediately, client-side validation with clear messages, a phone-friendly layout, and a form to add a product.

### Main risks
- **Concurrent write-offs** could push stock below zero. The check and the update must happen in one atomic database operation, with a `CHECK (qty >= 0)` constraint as the last line of defense.
- **Optimistic UI** can show a balance that differs from the server's. Roll it back on error and refetch.
- **Moving to a monorepo** touches Docker, CI and the backup script at the same time. Keep the old stack working until the new one passes CI.

---

## 2. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) everywhere | Required |
| Monorepo | pnpm workspaces: `apps/api`, `apps/web`, `packages/shared` (`pnpm-workspace.yaml`) | Faster installs and strict dependency isolation; `pnpm -r` runs scripts across packages |
| Backend framework | NestJS 11 | Required |
| ORM / migrations | Prisma (`prisma migrate deploy` as its own Compose step) | Typed client, versioned SQL migrations, and it fits the existing "separate migrate step" rule. **All service data access goes through the Prisma client** (see the rule below) |
| Validation (API) | `class-validator` + `class-transformer` via the global `ValidationPipe` | NestJS standard |
| Shared contracts | `zod` schemas in `packages/shared` (Product, Movement, qty rules) | One source of truth for types and validation in the web app |
| API docs | `@nestjs/swagger` (OpenAPI at `/api/docs`) | Free documentation for reviewers |
| Health checks | `@nestjs/terminus` | `/healthz` and `/readyz` |
| Logging | `nestjs-pino` | Structured JSON logs that work well in containers |
| Backend tests | Jest + Supertest, real PostgreSQL via `TEST_DATABASE_URL` | NestJS default; real DB tests cover the SQL and concurrency. CI already runs a Postgres service, so Testcontainers would add a Docker dependency for no gain |
| Frontend framework | Next.js 16 (App Router) | Required |
| Styling | Tailwind CSS | Quick mobile-first layout |
| Frontend design | Figma file [Dionysos Stock – Foundations](https://www.figma.com/design/laLZj3Hxbl7andXxNf383W/Dionysos-Stock-%E2%80%93-Foundations) | Source of truth for the frontend's look, layout and components (see rule in Phase 6) |
| Server state | TanStack Query | Optimistic updates, rollback, refetch |
| Forms | React Hook Form + zod resolver | Uses the shared validation rules |
| Frontend tests | Vitest + React Testing Library; Playwright (mobile viewport) for e2e | Fast unit tests and a real phone-sized flow |
| Code quality | ESLint + Prettier, `tsc --noEmit` in CI | Standard |
| Runtime / infra | Node.js 24, PostgreSQL 18, nginx, Docker Compose, GitHub Actions | Already in the repo |

> **Data access rule: use only the ORM.** Every current and future service reads and writes the database through the Prisma client (`PrismaService`). Do not write raw SQL, do not use `pg` directly, and do not add `$queryRaw` / `$executeRaw` to a service. Schema changes go through `schema.prisma` and a migration. If something truly cannot be expressed in Prisma (for example the `CHECK` constraints and the `lower(sku)` unique index, which live in the migration SQL), keep it in the migration and leave a comment saying why. The only runtime exception is the `/readyz` table check in `DatabaseService`.
>
> Two Prisma behaviors to remember when writing filters:
> - Case-insensitive filters (`mode: "insensitive"`) compile to `ILIKE` and do **not** escape `%` and `_`. Escape user text with `escapeLike()` from `products/sku.ts`, or use the `bySku()` helper.
> - `orderBy` cannot sort by `lower(column)`. Lists sort by the stored `sku` (case-sensitive), then `id`.

---

## 3. Roadmap (step by step)

### [Done] Phase 1: Monorepo foundation
- Set up pnpm workspaces (`pnpm-workspace.yaml`) with `apps/api`, `apps/web` and `packages/shared`. Replace `package-lock.json` with `pnpm-lock.yaml`, and use `pnpm install --frozen-lockfile` in CI and Docker.
- Add a shared `tsconfig` base, ESLint, Prettier and the root scripts (`dev`, `build`, `test`, `lint`, `typecheck`).
- Add `packages/shared` with the zod schemas and TypeScript types for Product, Movement and the qty rules.
- Update `.gitignore`, `.dockerignore` and `.env.example`.

### [Done] Phase 2: Backend skeleton (NestJS)
- Scaffold the NestJS app in `apps/api` with the global prefix `/api`.
- Add environment config with validation at startup. Error messages must never include `DATABASE_URL`.
- Add the global `ValidationPipe`, an exception filter with a consistent error body (`{ statusCode, error, message }`), and logging.
- Add `/healthz` (never touches the DB) and `/readyz` (checks the DB and the tables).
- Turn on graceful shutdown hooks. The app must start and keep running while the DB is down.

### [Done] Phase 3: Data model and migrations
- `products`: `id`, `sku` (unique), `name`, `qty` (integer, `CHECK qty >= 0`, default 0), timestamps.
- `stock_movements`: `id`, `product_id`, `type` (`RECEIVE` | `SHIP`), `qty` (> 0), `balance_after`, `reason` (optional text, max 255 chars), `created_at`.
- SKU rules: format `LETTERS-DIGITS` (e.g. `A-100`): one or more letters, a dash, one or more digits, 3–20 characters total. Stored as entered, but unique and looked up case-insensitively (a unique index on `lower(sku)`), so `a-100` and `A-100` are the same product. Validated in `packages/shared` and enforced again by the API.
- Write the first Prisma migration and a `migrate` script that is safe to run more than once.
- Optional: a seed script with sample products (`A-100`, `B-200`).

### [Done] Phase 4: Backend features
- **Products module**
  - `POST /api/products`: create a product. A duplicate SKU (case-insensitive) returns `409`.
  - `GET /api/products`: paginated list with balances. Query params: `search` (matches SKU or name, case-insensitive), `page`, `pageSize` (default 20, max 100). Response includes `items` and `total`.
- **Stock module**
  - `POST /api/products/{sku}/receive`: add stock and record a movement, in one transaction. Body: `qty` and optional `reason`.
  - `POST /api/products/{sku}/ship`: an atomic conditional decrement plus a movement record. Body: `qty` and optional `reason`. Not enough stock returns `409` with a clear message.
  - Unknown SKU returns `404`. A `qty` that is not a positive integer returns `400`.
- **History**
  - `GET /api/products/{sku}/history`: paginated movements, newest first, each with type, qty, balance after, reason and timestamp.
- Generate the OpenAPI docs.

### [Done] Phase 5: Backend tests
- Unit tests for the services, with `PrismaService` mocked. The tests assert on the arguments passed to the Prisma client, not on SQL text.
- E2E tests (Supertest against a real, migrated PostgreSQL given by `TEST_DATABASE_URL`; CI provides it as a service container, so no Testcontainers) for the 3 required cases: **receive**, **write-off**, and **write-off below zero rejected**.
- Extra tests: duplicate SKU (including different letter case), invalid SKU format, unknown SKU, invalid qty, the history order, pagination and search, the optional reason, and a concurrent write-off race.

### Phase 6: Frontend (Next.js)
**Design rule:** the frontend must be built according to the [Dionysos Stock – Foundations](https://www.figma.com/design/laLZj3Hxbl7andXxNf383W/Dionysos-Stock-%E2%80%93-Foundations) Figma file. Colors, typography, spacing, components and layouts come from that file. If the design and this roadmap disagree, raise it before building the screen.

The Figma file has a Foundations board (color, WCAG contrast, typography, spacing, radius/shadow/tap target, icons), a Components board, and screens for phone (390×844) and desktop (1280×800). Phase 6 is split into sub-phases that follow it. Each one is a separate PR, ends with a working page, and uses the matching Figma frames as the acceptance reference. Phone and desktop are built together in every sub-phase, so no screen has to be redone later. On phones, actions open in a bottom sheet. On desktop the same content opens in a dialog.

#### Phase 6.1: Scaffold and design foundations
- Scaffold Next.js in `apps/web` with Tailwind, TanStack Query and the shared tsconfig. Add the `dev`, `build`, `lint` and `typecheck` scripts, and the `NEXT_PUBLIC`/server-side API base URL setting (`/api` through nginx, a proxy rewrite in dev).
- Turn the Figma **Foundations board** into Tailwind theme tokens: colors, typography, spacing, radius, shadow, and the minimum tap target. Add the icon set.
- Build the base components from the **Components board**: button, text input, quantity input, badge, toast, skeleton, banner, and the sheet/dialog container (bottom sheet on phones, centered dialog on desktop, with focus trap and Escape to close).
- Add the typed API client (built on `packages/shared`) and the error mapping: server `{ statusCode, error, message }` bodies become messages the UI can show, and a network failure becomes "can't reach the server".
- Done when: `pnpm --filter @dionysos/web build` passes, and a temporary page renders every base component in line with the Components board.

#### Phase 6.2: Product list and page states
- Frames: *Main – phone*, *D 1 – Main – desktop*, *PS 1–3* (first load, empty catalog, server down), *D 6.1–6.3*.
- Top bar, and the product list: a table on desktop (≥ the design's breakpoint) and cards on phones, with SKU, name and balance. Zero-stock items use the highlight from the design.
- Data from `GET /api/products` through TanStack Query.
- Pagination: previous/next controls and a page indicator, driven by `total`.
- States: skeleton on first load, empty catalog, and the "server down" banner with Retry.
- Done when: the page lists real products from the API, pages through them, and matches the frames for all four states on both viewports.

#### Phase 6.3: Search
- Frames: *Search 1–3* (typing/loading, results, no results), *D 2*.
- One input that sends the query to `GET /api/products?search=`, debounced. The page resets to 1 on a new query, and the query lives in the URL so it survives a reload.
- Keep the previous results visible while loading (the "typing" frame), and show the "no results" state. Names can be non-Latin (the design uses Cyrillic), so check that UTF-8 search works.
- Done when: typing filters the list by SKU or name and the three search frames are matched.

#### Phase 6.4: Add product
- Frames: *AP 1–6*, *D 4 · APD 1–6*.
- "Add product" opens the sheet/dialog with SKU (focused on open) and name, using React Hook Form and the zod resolver from `packages/shared`.
- Client messages as designed: "Enter a SKU", "Enter a name", SKU format (`LETTERS-DIGITS`), SKU length (3–20). A duplicate SKU (`409`) is shown on the SKU field from the API's message.
- On success: close, show the toast, and refetch the list. The new product shows 0 in stock.
- Done when: all six states are reachable and match the frames.

#### Phase 6.5: Receive and write off
- Frames: *RW 1–10*, *D 3 · RWD 1–10*.
- Per-product Receive and Write off actions open the sheet/dialog with the quantity field (`inputMode="numeric"`) and the optional reason.
- Client validation, inline: no 0, negatives or fractions; for a write-off, no more than the current stock (the sheet shows "Max N"); a reason of at most 255 characters.
- Submitting state, then an **optimistic update** of the balance. On a server rejection (`409`, `404`, `503`) restore the previous balance, show the server's message, and refetch.
- Done when: all ten states match the frames, and the balance changes at once and rolls back correctly. Check the rollback against the real API by writing off more than the stock from a second tab.

#### Phase 6.6: History view
- Frames: *HS 1–4*, *D 5 · HSD 1–4*.
- A per-product history sheet (phone) or panel (desktop) using `GET /api/products/{sku}/history`: date, type, qty, balance after and reason, newest first, paginated.
- States: skeleton, "No movements yet", and "Can't reach the server" with Retry.
- A new movement from 6.5 must show up in the open history (invalidate its query).
- Done when: the four states match the frames and the order and reasons agree with the API.

#### Phase 6.7: Responsive and accessibility polish
- Walk every Figma frame on both viewports and fix the differences. Check the breakpoint between the card list and the table, with no horizontal scrolling at 390 px.
- Accessibility: labels, focus order and return of focus after a sheet closes, visible focus, `aria-live` for toasts and errors, and the AA contrast pairs from the *Contrast* board. Touch targets at least the design's minimum.
- Done when: the page can be used by keyboard alone, there is no horizontal scroll on a phone, and M3 (all page features work on a phone viewport against the real API) is met.

### Phase 7: Frontend tests
- Unit/component tests for the qty validation, the zero-stock highlight, the search query and the pagination controls.
- A Playwright e2e test at a phone viewport: add a product, then receive, write off, and see the error when writing off too much.
- A Playwright check that the history view opens and shows the movements with their reasons.

### Phase 8: Docker and Compose
- Multi-stage Dockerfiles for `api` and `web` (Next.js `standalone` output), running as a non-root user.
- Compose services: `db` → `migrate` → `api` → `web` → `nginx`, with health checks and `depends_on` conditions.
- nginx: `/api/*` → api, everything else → web.
- One command (`docker compose up`) starts the whole stack. Data survives a restart through the existing volume.
- Adapt `scripts/db-backup.sh` to the new tables.
- Optional, after this phase: update `.claude/scripts/smoke.sh` (and `/smoke`) to also request `/api/readyz` and `/` through nginx. Today it only checks nginx's health path and `pg_isready`, so it would miss a broken `migrate`, `api` or `web` service.

### Phase 9: CI/CD
- Update the GitHub Actions workflow: install, lint, typecheck, run the unit and e2e tests (api with a PostgreSQL service, web with Playwright), build the images, run the migration twice, run the Compose smoke test, and check DB outage recovery.
- Point Dependabot at pnpm (both apps) as well as GitHub Actions.

### Phase 10: Cleanup and documentation
- Remove the old visit counter (`src/`, `test/`, the `counters` migration) once the new stack passes CI.
- Rewrite `README.md`: how to launch, configuration, endpoints, error codes, behavior, and project layout.
- Update `.claude/CLAUDE.md` (commands, architecture, behavior to preserve) and `AI.md`.
- Refresh the graphify output.

### Milestones
| # | Milestone | Done when |
|---|---|---|
| M1 | Foundation | The monorepo builds and lints. The API answers `/healthz` |
| M2 | Backend complete | All 5 endpoints work against real PostgreSQL. The 3 required tests pass |
| M3 | Frontend complete | All page features work on a phone viewport against the real API |
| M4 | Shippable | `docker compose up` runs everything, CI is green, the docs are updated, and the old app is removed |

---

## 4. Requirements (EARS)

### User stories
1. As a warehouse manager, I want to create a product with a SKU and name, so that it can be tracked.
2. As a warehouse worker, I want to see all products with their balances, so that I know what is in stock.
3. As a warehouse worker, I want to receive goods, so that the balance goes up.
4. As a warehouse worker, I want to write off (ship) goods, so that the balance goes down.
5. As a warehouse manager, I want to see a product's movement history, so that I can audit changes.
6. As a warehouse worker on a phone, I want to search, receive and write off from a mobile page, so that I can work on the floor.
7. As an operator, I want the whole system to start with one command and keep its data, so that it is easy to run.

### Acceptance criteria
**1. Create product**
- WHEN a valid `sku` and `name` are posted THE SYSTEM SHALL create the product with balance 0 and return `201`.
- IF the `sku` already exists, ignoring letter case, THEN THE SYSTEM SHALL return `409` with a clear message.
- IF `sku` or `name` is missing or empty THEN THE SYSTEM SHALL return a validation error and create nothing.
- IF `sku` does not match the `LETTERS-DIGITS` format (e.g. `A-100`) THEN THE SYSTEM SHALL return `400` and create nothing.

**2. List products**
- WHEN `GET /products` is called THE SYSTEM SHALL return one page of products with `sku`, `name` and `qty`, plus the total count.
- WHEN a `search` term is given THE SYSTEM SHALL return only the products whose SKU or name contains it, ignoring letter case.
- IF `pageSize` is greater than 100 THEN THE SYSTEM SHALL return a validation error.

**3. Receive**
- WHEN a valid positive integer `qty` is received for an existing SKU THE SYSTEM SHALL increase the balance by `qty` and record a `RECEIVE` movement, including the `reason` if one was given.
- IF the SKU does not exist THEN THE SYSTEM SHALL return `404`.
- IF `qty` is not an integer greater than 0 THEN THE SYSTEM SHALL return `400` and leave the balance unchanged.
- IF `reason` is longer than 255 characters THEN THE SYSTEM SHALL return `400` and leave the balance unchanged.

**4. Write-off**
- WHEN a valid `qty` that is less than or equal to the balance is shipped THE SYSTEM SHALL decrease the balance and record a `SHIP` movement, including the `reason` if one was given.
- IF `qty` is greater than the balance THEN THE SYSTEM SHALL return `409` with a message stating the available quantity and leave the balance unchanged.
- WHILE several write-offs run at the same time THE SYSTEM SHALL never let the balance go below 0.

**5. History**
- WHEN `GET /products/{sku}/history` is called THE SYSTEM SHALL return one page of movements with type, qty, balance after, reason and timestamp, newest first.
- IF the SKU does not exist THEN THE SYSTEM SHALL return `404`.

**6. Mobile page**
- WHEN a product's balance is 0 THE SYSTEM SHALL visibly highlight that product.
- WHEN the user types in the search box THE SYSTEM SHALL show only the matching products by SKU or name.
- WHEN the user opens a product's history THE SYSTEM SHALL show its movements, including the reason for each.
- IF the user enters 0, a negative number, a fraction, or a write-off larger than the stock THEN THE SYSTEM SHALL block the request and show a clear message.
- WHEN a receive or write-off succeeds THE SYSTEM SHALL update the displayed balance immediately, without a page reload.
- IF the server rejects an operation THEN THE SYSTEM SHALL restore the previous balance and show the server's message.
- WHILE the page is shown on a phone-sized screen THE SYSTEM SHALL keep all actions usable without horizontal scrolling.

**7. Operations**
- WHEN `docker compose up` is run THE SYSTEM SHALL start the db, run the migrations, and start the api, web and nginx.
- WHEN the stack is restarted THE SYSTEM SHALL keep all products and movements.
- WHILE the database is unavailable THE SYSTEM SHALL keep running, answer `/healthz`, and return `503` on database-backed routes.

---

## 5. Out of scope
- Authentication, user accounts and roles
- Multiple warehouses or locations
- Editing or deleting products, and reversing movements
- Sorting by columns, and cursor-based or infinite scroll pagination
- Recording who performed an operation (no user accounts, so no reliable identity)
- Real-time multi-user updates (WebSockets)
- Internationalization (product names are stored as entered, UTF-8)
- Cloud deployment, Kubernetes, and production TLS

## 6. Open questions
### Resolved
- **Insufficient stock status code:** `409`.
- **Invalid `qty` status code:** `400`.
- **Old visit counter:** removed completely (Phase 10).
- **SKU matching:** case-insensitive.
- **History UI:** included in the frontend (Phase 6).
- **Search and pagination:** done on the backend (`search`, `page`, `pageSize`).
- **Package manager:** pnpm.
- **Movement metadata:** a free-text `reason` only. No "who" field.

- **SKU format:** `LETTERS-DIGITS`, like `A-100`, 3–20 characters, case-insensitive for uniqueness.
- **Movement reason:** optional, max 255 characters.

### Still open
None. The roadmap has no open questions left.
