# AI usage

How AI was used to build this project: the tools, example prompts, and a case where the AI made a mistake.

## AI tools used

| Tool | What it does | Why it was used here |
|---|---|---|
| **Claude Code** (model: Claude Sonnet 5.5) | AI coding agent in the terminal and VS Code. It reads the repo, edits files, and runs commands and tests. | The main tool. It wrote the app, tests, Dockerfile, Compose stack, backup script, CI workflow and docs. |
| **Docker skills** ([docs.docker.com/ai/skills](https://docs.docker.com/ai/skills/)) | Instruction packs that Claude Code loads for Docker tasks, so it follows Docker best practices. | The main set of skills for the Docker part of the project. See below. |
| **graphify** | Turns the repo into a knowledge graph (`graphify-out/`) with communities and key nodes. | Gives a quick map of how the app, hooks, tests and CI connect, without reading every file. The current graph has 293 nodes in 17 communities. Run `graphify update .` after code changes. |
| **Claude Code hooks** (`.claude/hooks/`) | Scripts that run before or after the AI's tool calls. | Guard rails: block destructive commands (such as `docker system prune`), block reads and writes of secrets, and lint Compose, Dockerfile, workflow and nginx files after every edit. |
| **`/smoke` command** (`.claude/commands/smoke.md`) | A custom Claude Code command that tests the Compose stack under a throwaway project name. | Lets the AI check the real stack and clean up after itself without touching development data. |
| **`/code-review`** | Claude Code review of a diff or a file. | Used on `ci.yml` and on the backup script before merging. |
| **`/plan`** | Makes the AI write a plan and wait for approval before it writes code. | Used at the start to plan the mock backend from `plan.md`. |
| **Claude Code GitHub workflows** (`.github/workflows/`) | Claude PR assistant and automated PR review on GitHub. | Reviews pull requests. |
| **`CLAUDE.md`** | Project instructions that the AI reads at the start of every session. | Keeps the AI to the project rules: migration is a separate step, the app survives a database outage, and `DATABASE_URL` is never shown in errors. |

## Example prompts

These are representative prompts for each step. The results are in the commits named next to them.

### 1. Docker skills

The Docker skills were the main set used to build the project. Claude Code picks a skill from the task, and the skill supplies the Docker rules.

**`docker-project-foundations`**: used for the Dockerfile and the base Compose file.

> Dockerize this Node.js app. It uses `pg` and needs PostgreSQL. Add a Dockerfile, a `.dockerignore` and a base compose.yaml. The app must not run as root.

Result: a two-stage Dockerfile that installs production dependencies only and runs as a non-root user, plus a `.dockerignore` that keeps the build context small (commit "add Dockerfile and document Docker usage").

**`docker-compose-patterns`**: used for the full Compose stack.

> Create a Docker Compose stack with nginx as a reverse proxy, the app, a one-shot migrate service, and PostgreSQL. Add health checks, make the services start in the right order, and keep the database in a named volume.

Result: `docker-compose.yml` with nginx, app, migrate and db, health checks and dependency ordering (commit "add Docker Compose stack with nginx, app, migrate and db").

**`docker-destructive-guardrails`**: used for the hook that guards `docker rm` and `docker volume rm`.

> The smoke test leaves volumes behind. Let the hook allow `docker rm`, `rmi` and `volume rm` only when every target is a literal name starting with `smoke-`, `mock-` or `test-`. Keep prune commands blocked.

Result: the hardened hook and the updated `/smoke` cleanup (commit "harden destructive-command hook and update smoke script").

### 2. Planning with `/plan`

> /plan plan.md

The AI turned the idea in `plan.md` into requirements, a stack choice (plain Node.js with only `pg` as a dependency), a file list and risks. It then wrote the code. Rule from `plan.md`: no DevOps files in the first step, because the DevOps part comes in later steps.

## A mistake the AI made, and the fix

While cleaning up Docker during testing, the AI ran destructive commands without asking me. It stopped and removed running containers and volumes, and it killed a process that another program was using. I had not approved any of it, and the data and the running service were lost.

This is why the project has hooks and settings:

- `block-destructive.sh` blocks commands like `docker system prune`, `docker volume prune` and `compose down -v`. It allows `docker rm`, `rmi` and `volume rm` only for names that start with `smoke-`, `mock-` or `test-`.
- `protect-secrets.sh` blocks reads and writes of secret files such as `.env`.
- `settings.json` adds `permissions.deny` rules as a second layer.
- `/smoke` runs the stack under a throwaway project name, so tests never touch my own containers or data.

Now the AI cannot delete or stop anything that is not clearly a test resource.
