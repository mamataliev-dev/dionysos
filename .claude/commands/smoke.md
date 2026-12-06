---
description: Smoke-test the local Compose stack under a throwaway project name
---

Run a smoke test of the local Docker Compose stack.

## 1. Discover the settings from the repo

Read the files; do not guess or reuse values from memory. Never open `.env`.

1. Find the Compose file (`compose.y*ml` or `docker-compose*.y*ml`). If there are several candidates and no obvious base file, ask which one to use.
2. In it, find the nginx service and the PostgreSQL service.
3. Find the nginx health endpoint. Check the nginx config mounted or copied into that service for the health `location`, and compare it with the service's `healthcheck`. If the location proxies to the app, confirm that the app serves the upstream path.
4. Find the **container** port that nginx listens on, and confirm the Compose file publishes it.

If any of these is missing or ambiguous, stop and say what you looked for and where. Do not make up a Compose file, port or health path.

Tell the user the values you found and the file and line each came from.

## 2. Run the test

From the project root:

```bash
.claude/scripts/smoke.sh <compose-file> <nginx-service> <nginx-container-port> <health-path> <postgres-service>
```

Use a Bash timeout of 600000 ms. The script uses the project name `smoke-$RANDOM`, runs `up --build --wait`, checks the health endpoint, `/api/readyz` and `/` through nginx, and `pg_isready`, and always runs `down --volumes`. Cleanup also removes that run's volumes and the images built for it.

## 3. Report

Show the pass/fail table exactly as printed. For a failure, give the likely cause from the output.

- If the script refused to start (exit status 2), report why and do not work around it.
- If cleanup failed, say so first and give the command from the table.
- If volumes were left behind, list them and remove each by name with `docker volume rm <name>`. Only remove names that start with this run's project name.
- Do not edit project files to make the test pass unless the user asks.
