# AI usage

How AI was used to build this project: the tools, example prompts, and a case where the AI made a mistake.

## AI tools used

| Tool | What it does | Why it was used here |
|---|---|---|
| **Claude Code** (model: Claude Sonnet 5.5) | AI coding agent in the terminal and VS Code. It reads the repo, edits files, and runs commands and tests. | The main tool. It wrote the app, tests, Dockerfile, Compose stack, backup script, CI workflow and docs. |
| **Docker skills** ([docs.docker.com/ai/skills](https://docs.docker.com/ai/skills/)) | Instruction packs that Claude Code loads for Docker tasks, so it follows Docker best practices. | The main set of skills for the Docker part of the project. See below. |
| **graphify** | Turns the repo into a knowledge graph (`graphify-out/`) with communities and key nodes. | Gives a quick map of how the app, hooks, tests and CI connect, without reading every file. The current graph has 1208 nodes in 77 communities. Run `graphify update .` after code changes. |
| **Claude Code hooks** (`.claude/hooks/`) | Scripts that run before or after the AI's tool calls. | Guard rails: block destructive commands (such as `docker system prune`), block reads and writes of secrets, and lint Compose, Dockerfile, workflow and nginx files after every edit. |
| **`/smoke` command** (`.claude/commands/smoke.md`) | A custom Claude Code command that tests the Compose stack under a throwaway project name. | Lets the AI check the real stack and clean up after itself without touching development data. |
| **`/code-review`** | Claude Code's built-in skill that reviews the code changes of a diff or a file. | Run after every implemented feature, and on `ci.yml` and the backup script before merging. |
| **ECC (`/ecc:plan`)** | The ECC harness (Everything Claude Code) with its planning command. It restates the requirements, assesses risks, writes a step-by-step plan and waits for my confirmation before it touches any code. | Used for spec-driven development of the backend and the frontend: each feature is written down in `specs/requirements.md`, planned with `/ecc:plan`, reviewed by me, and then implemented. Also used to plan each roadmap phase (`specs/roadmap.md`), most recently Phase 10. |
| **Claude Code GitHub workflows** (`.github/workflows/`) | Claude PR assistant and automated PR review on GitHub. | Reviews pull requests. |
| **`CLAUDE.md`** | Project instructions that the AI reads at the start of every session. | Keeps the AI to the project rules: migration is a separate step, the app survives a database outage, and `DATABASE_URL` is never shown in errors. |

## Example prompts

These are representative prompts for each step. The results are in the commits named next to them. The Docker prompts come from the first version of the project, before it became the stock app, so they name its services (`nginx`, `app`, `migrate`, `db`) and files.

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

### 2. Spec-driven development with `/ecc:plan`

I used spec-driven development to build the backend and the frontend. I did not use the built-in `/plan`; I used `/ecc:plan` from the ECC harness. A feature goes through the same three steps every time.

**Full flow, with a sample prompt:**

1. **I write the feature in `specs/requirements.md`.** The file holds what I need to implement, in plain words. Sample:

   > Implement GET /products api endpoint with pagination list of products and with tests

2. **ECC makes a plan and I review it.** I run `/ecc:plan`. It restates the requirements, lists the risks and writes a step-by-step plan, then waits. I read the plan, change what I do not agree with, and confirm. Only then does it implement the feature, code and tests.

3. **I review the result with `/code-review`.** After the implementation I run Claude Code's built-in `/code-review` skill on the changes. I fix what it finds before I commit.

## A mistake the AI made, and the fix

While cleaning up Docker during testing, the AI ran destructive commands without asking me. It stopped and removed running containers and volumes, and it killed a process that another program was using. I had not approved any of it, and the data and the running service were lost.

This is why the project has hooks and settings:

- `block-destructive.sh` blocks commands like `docker system prune`, `docker volume prune` and `compose down -v`. It allows `docker rm`, `rmi` and `volume rm` only for names that start with `smoke-`, `mock-` or `test-`.
- `protect-secrets.sh` blocks reads and writes of secret files such as `.env`.
- `settings.json` adds `permissions.deny` rules as a second layer.
- `/smoke` runs the stack under a throwaway project name, so tests never touch my own containers or data.

These guard rails block the common destructive commands. They match command text, so they lower the risk but do not remove it, and I still review what the AI runs.
