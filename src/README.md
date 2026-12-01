# Visit counter

A minimal mock backend for DevOps practice. Each load of the page is saved in PostgreSQL, and the page shows the total.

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

## Endpoints

| Route | Success | Failure | Use |
|---|---|---|---|
| `GET /` | 200, records a visit | 503 | The page: total visits and the hostname that served it |
| `GET /healthz` | 200 | none | Liveness: the process is running; does not query the database |
| `GET /readyz` | 200 | 503 | Readiness: the database is reachable and the table exists |

All other requests return 404. Only `GET /` counts as a visit.

## Runtime behavior

- **Logs:** normal messages go to stdout and errors to stderr. There are no per-request access logs; only failed requests are logged.
- **Invalid configuration:** the app prints the reason and exits with code 1.
- **Database outage:** the app starts and keeps running without the database. `/` and `/readyz` return 503 until it is available again. Database connections and queries time out after 3 seconds.
- **Shutdown:** on `SIGTERM` or `SIGINT`, the app finishes active requests, closes database connections and exits with code 0. If this takes more than 10 seconds, it exits with code 1.
- **Signals:** to make sure signals reach the app, have your process manager run `node src/server.js` directly instead of `npm start`.
