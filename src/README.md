# Visit counter

A minimal mock backend for DevOps practice. It keeps one counter per user in PostgreSQL. Each load of the page adds 1 to that user's counter and shows it.

The user comes from the URL: `/?user=alice`. Without `user`, the visit counts for `guest`. A name is 1 to 32 letters, digits, `-` or `_`, and is case-sensitive. There is no authentication, so anyone can increment any user's counter.

All data is in one table, `counters`, with one row per user: `username` (primary key) and `count`.

## Requirements

- Node.js 24 or newer
- PostgreSQL, with a database and a user that can create tables in it

## Configuration

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | Yes | none | `postgresql://USER:PASSWORD@HOST:5432/DATABASE` |
| `PORT` | No | `3000` | HTTP port |

For local development, copy `.env.example` to `.env` and edit it. `npm start` and `npm run migrate` load `.env` if it exists. Variables already set in your environment take priority over the file. Running `node src/server.js` directly does not load `.env`.

## Commands

```bash
npm ci               # install dependencies
npm test             # run tests (no database needed)
cp .env.example .env # then edit .env (skip if you already have one)
npm run migrate      # create the table; safe to run again
npm start            # start the server
```

Run the migration before sending traffic to the app. The app does not create the table itself. Run one migration at a time, as its own step, not once per app instance.

## Docker

Docker Compose runs the whole local stack, so you do not need to install Node.js or PostgreSQL. Run these from the project root.

```bash
docker compose up --build --wait   # start, then open http://127.0.0.1:8080
docker compose logs -f app         # follow the app logs
docker compose run --rm migrate    # run the migration again
docker compose down                # stop; the database volume is kept
```

| Service | Role |
|---|---|
| `nginx` | Reverse proxy, and the only service with a published port (loopback only) |
| `app` | The visit counter, on port 3000 inside the Compose network |
| `migrate` | Runs the migration once and exits; `app` starts only if it succeeds |
| `db` | PostgreSQL, with data in the `db-data` volume |

Both settings are optional. Compose reads them from your environment or `.env`. It sets `DATABASE_URL` and `PORT` for the containers itself, so the values of those two in `.env` are not used.

| Variable | Default | Description |
|---|---|---|
| `HTTP_PORT` | `8080` | Host port for nginx |
| `POSTGRES_PASSWORD` | `apppass` | Database password, for local development only. Use only letters, digits, `-` and `_`. It takes effect only when the database volume is first created. |

`app` runs with `node --watch` and mounts `src/`, so it restarts when the source changes. Rebuild after changing dependencies. Restart `nginx` (`docker compose restart nginx`) after changing `nginx/default.conf`.

On its own, the image runs `node src/server.js` as a non-root user and needs `DATABASE_URL`. To migrate with the same image, run `node src/migrate.js`.

## Backup and restore

`scripts/db-backup.sh` dumps the database to a gzip-compressed SQL file and restores it. Run it from any directory.

```bash
scripts/db-backup.sh backup [FILE]          # default: backups/counters-<timestamp>.sql.gz
scripts/db-backup.sh restore FILE [--yes]   # replaces the existing data; asks first unless --yes
```

By default it runs `pg_dump` and `psql` inside the Compose `db` service, using that container's `POSTGRES_USER` and `POSTGRES_DB`. If `DATABASE_URL` is set in the environment (`.env` is not read), it uses the `pg_dump` and `psql` on your machine instead; their version must be at least the server's (PostgreSQL 18 for the Compose stack). Backup files are readable by the owner only, and `backups/` is git-ignored. A restore runs in one transaction, so a failed restore leaves the database unchanged.

## Endpoints

| Route | Success | Failure | Use |
|---|---|---|---|
| `GET /?user=NAME` | 200, adds 1 to the user's counter | 400 (invalid name), 503 | The page: the user, their count and the hostname that served it |
| `GET /healthz` | 200 | none | Liveness: the process is running; does not query the database |
| `GET /readyz` | 200 | 503 | Readiness: the database is reachable and the table exists |

All other requests return 404. Only `GET /` with a valid name changes a counter.

## Runtime behavior

- **Logs:** normal messages go to stdout and errors to stderr. There are no per-request access logs; only failed requests are logged.
- **Invalid configuration:** the app prints the reason and exits with code 1.
- **Database outage:** the app starts and keeps running without the database. `/` and `/readyz` return 503 until it is available again. Database connections and queries time out after 3 seconds.
- **Shutdown:** on `SIGTERM` or `SIGINT`, the app finishes active requests, closes database connections and exits with code 0. If this takes more than 10 seconds, it exits with code 1.
- **Signals:** to make sure signals reach the app, have your process manager run `node src/server.js` directly instead of `npm start`.
