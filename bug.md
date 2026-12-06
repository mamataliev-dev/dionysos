# Bugs and fixes

Found by testing commit `d84a71a` from a fresh clone. The fixes below are proposals: none are applied yet.

## 1. Web app returns 500 on a fresh clone (README local path)

**Reproduce:** fresh clone, `pnpm install --frozen-lockfile`, `pnpm --filter @dionysos/web dev`, open `http://localhost:3001`.

**Result:** HTTP 500, `Module not found: Can't resolve '@dionysos/shared'`.

**Cause:** `@dionysos/shared` is loaded from `dist/`, and nothing builds it during install or before `next dev`.

**Fix:** in `apps/web/package.json`, build the shared package before starting the dev server:

```json
"dev": "pnpm --filter @dionysos/shared build && next dev --port 3001",
```

**Check:** repeat the steps above on a new clone. The page returns 200. Then run the Playwright tests, which start the dev server.

## 2. Product names have no length limit

**Reproduce:** `POST /api/products` with a 5000-character `name`.

**Result:** 201. In the desktop table, that one row fills more than the whole screen. Phone cards are fine, because they clamp the text.

**Fix** (200 characters is a suggested limit):

- `packages/shared/src/product.ts`: add `NAME_MAX_LENGTH = 200` and `.max(NAME_MAX_LENGTH, ...)` to `name` in `createProductSchema`.
- `apps/api/src/products/dto.ts`: add the same constant and `@MaxLength(NAME_MAX_LENGTH)` to `CreateProductDto.name`.
- `apps/web/src/components/products/product-list.tsx`: clamp the name in the desktop table (`line-clamp-2` on an element inside the cell). This also covers long names already stored.
- `README.md`: state the limit for `POST /api/products`.
- Optional: a database CHECK constraint in a **new** migration. It fails if longer names already exist, unless it is added as `NOT VALID`.

**Check:** tests for 200 characters (accepted) and 201 (rejected) in the shared and API tests.

## 3. A NUL character causes a 500

**Reproduce:** send `\u0000` in `name` or `reason`, or call `GET /api/products?search=a%00b`.

**Result:** 500 `Internal server error`.

**Cause (likely):** PostgreSQL cannot store the NUL character in text, and the DTOs do not reject it.

**Fix:**

- `apps/api/src/products/dto.ts`: reject NUL in `name`, `reason` and `search`, for example with `@Matches(/^[^\u0000]*$/, { message: "name must not contain a NUL character" })`.
- `packages/shared`: apply the same rule to `name` and `reason`, because the two sets of rules must stay in step.
- Also test the SKU path parameter against the API directly. Through nginx it already returns 400; without nginx it was not tested.

**Check:** each of the three inputs returns 400.

## 4. README gaps in the local setup

All changes are in `README.md`, under "How to launch".

**a. No clone step.** Add before Option 1:

```bash
git clone https://github.com/mamataliev-dev/dionysos.git
cd dionysos
```

**b. No way to start PostgreSQL.** The Compose database is not published to the host. Add to Option 2:

```bash
docker run -d --name dionysos-pg \
  -e POSTGRES_USER=appuser -e POSTGRES_PASSWORD=apppass -e POSTGRES_DB=appdb \
  -p 127.0.0.1:5432:5432 postgres:18-alpine
```

and set in `.env`:

```
DATABASE_URL=postgresql://appuser:apppass@127.0.0.1:5432/appdb
```

**c. `corepack enable` does not work on every supported Node version.** The `node:25-slim` image has no corepack. Add the alternative `npm install -g pnpm@10.31.0`.

**d. The two `dev` commands need two terminals.** Each one keeps running, so say so in the code block.

**Check:** follow only the README on a new clone. The commands in b and c have not been run as written.

## 5. Outdated material

- **`AI.md`, example prompts:** they describe the earlier app (for example the services `nginx, app, migrate, db`). If these are the prompts really used, keep their wording and add a note that they come from the first version of the project. Add real prompts from the stock app if you have them.
- **`AI.md`, file path:** change `requirements.md` to `specs/requirements.md` (in the tools table and in the spec-driven flow).
- **`Dionysos-Visit-Counter.pdf`:** the name points to the removed visit counter. Remove it with `git rm`, unless reviewers need it. Its contents were not checked.

**Check:** every file path named in `AI.md` exists.
