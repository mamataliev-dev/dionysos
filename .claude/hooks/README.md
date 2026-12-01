# Claude Code hooks

Guard rails for a local-only project. They catch mistakes. **They are not a sandbox** and will not stop someone who is trying to get around them.

The hooks require `jq`, `awk` and bash 3.2 or newer. Run the tests with `tests/hooks/run-tests.sh` (add `-v` to list every case). The tests also need `git`. The real Compose checks run if `docker compose` is installed; no Docker daemon is needed.

## What runs

| Script | Event | Result |
|---|---|---|
| `block-destructive.sh` | before `Bash` | exit 2 blocks, with a safer alternative |
| `protect-secrets.sh` | before `Read`, `Edit`, `Write`, `MultiEdit` | exit 2 blocks |
| `validate-after-edit.sh` | after `Edit`, `Write`, `MultiEdit` | reports lint errors to Claude |

`../settings.json` registers them and adds `permissions.deny` rules as a second layer. The `Bash` deny rules cover only the common spellings, so the hooks do most of the work.

**Fail closed:** the two blocking hooks exit 2 if `jq` is missing, the input cannot be parsed, the command cannot be tokenized or the script fails. `onFailure: "block"` is set to cover timeouts and a script that cannot start. It needs a recent Claude Code; older versions may let the call through.

**After an edit:** the file is already written, so nothing can be blocked. The hook exits 0 and prints `{"decision": "block", "reason": ...}` for errors, or `hookSpecificOutput.additionalContext` for notes. See the [hooks reference](https://code.claude.com/docs/en/hooks).

| Edited file | Check |
|---|---|
| `compose.yml`, `compose.*.yml`, `docker-compose*.yml` (or `.yaml`) | `docker compose config -q` |
| `Dockerfile*`, `*.Dockerfile` | `hadolint` |
| `.github/workflows/*.yml` or `.yaml` | `actionlint` |
| other YAML | `yamllint` (project config if present, else `relaxed`) |
| `nginx*.conf`, `*.conf` under `nginx/` (and `.template`) | `nginx -t` in a temporary, offline container, file mounted read-only |

A missing linter produces a one-line skip notice. To install them: `brew install hadolint actionlint yamllint`. The nginx check needs a running daemon and a local `nginx:alpine` image (`docker pull nginx:alpine`); set `NGINX_LINT_IMAGE` to use another image. Only the edited file is mounted, so `include` of other project files fails, and `.template` variables are not substituted.

The Compose check adds `--env-file /dev/null` so `.env` is not used for interpolation. Error text about env files is withheld, because Compose quotes the bad line.

`/smoke` (`../commands/smoke.md`, `../scripts/smoke.sh`) is a manual command, not a hook. It refuses to run against a non-local daemon, or when the Compose file has a fixed `container_name` or volumes shared across projects. Cleanup runs `down --remove-orphans --volumes --rmi local`, which removes that run's containers, network, volumes and built images. Any volume still left is listed.

## Removing Docker resources

`docker rm`, `rmi`, `image rm`, `container rm`, `volume rm` and `network rm` are allowed only if **every** target is written literally and starts with `smoke-`, `mock-` or `test-` (or the same with `_`). Image names may have a tag, but no registry or namespace. IDs, variables, globs, substitutions and names added by `xargs` are blocked. The rule trusts the name, so do not use these prefixes for data you want to keep.

`docker volume prune`, `network prune`, `container prune` and `system prune` are always blocked. `compose down -v` stays blocked too, because it could delete the development database; remove a leftover test volume by name instead.

`settings.json` has no deny rule for `docker volume rm`, because a deny rule would override the hook. The hook is the only automatic check for it.

## Blocked beyond the original list

- Shell input that cannot be checked: `... | bash`, `bash <<EOF`, `$CMD args`, globs or braces in a command name, escaped `$'...'` strings, unbalanced quotes.
- Pushes that include main indirectly: `--all`, `--mirror`, `:`, or a bare `git push` from main, from a branch tracking main, or after `cd`, `checkout` or `switch` in the same command.
- `dropdb`, `dropuser`, `DOCKER_CONTEXT=`, inline `git -c alias.*`.
- `id_ed25519*`, `id_ecdsa*` and `*.tfstate.*` count as secrets.

## Expected false positives

- Any command that runs a SQL client and has the word `drop` or `truncate` anywhere, even in a string literal.
- `credentials*` matches source files such as `credentials.js`. `*.key` and `id_rsa*` also match public or harmless files.
- Removing your own resources by ID, or under another name, is blocked.
- A command that only mentions a secret file name as an argument to a reading tool, such as `diff a.key b.key`.

## Known gaps

**Code the hook never sees**
- Script files and task runners: `bash deploy.sh`, `./x.sh`, `npm run ...`, `make`, `npx`.
- Other languages: `python -c`, `node -e` (deleting files, running SQL through `pg`, reading `.env`). Application code and migrations can drop tables.
- SQL in files: `psql -f x.sql`, `psql < x.sql`, `pg_restore --clean`.
- Git and shell aliases or functions defined outside the command.

**Values known only at run time**
- Arguments from variables or substitutions: `rm $FLAGS x`, `docker compose down $ARGS`, `cat "$FILE"`.
- A current Docker context that already points to a remote daemon. Only `/smoke` checks it.

**Commands without a rule**
- Other ways to delete: `find -delete`, `git clean -fdx`, `git reset --hard`, `docker compose rm -v`, `docker compose down --rmi all`, `docker buildx rm`, `DELETE FROM`.
- Other remote access: `ssh`, `curl` to a remote API, `gh` (including merging a pull request into main), `docker push`, `npm publish`, `gcloud`, `az`. `scp` and `rsync` are blocked only when they read a secret file.

**Other ways to see secrets**
- `docker compose config` (without `-q`) and `docker inspect` print resolved environment values. `docker compose logs` and `printenv` can too.
- Recursive searches such as `grep -r PASSWORD .` read `.env` without naming it.
- Interpreters, and bind mounts such as `docker run -v "$PWD:/x" ...`.
- The `Grep` tool and files attached with `@` do not pass through `protect-secrets.sh`. The `Read` deny rules are the only layer there.
- Writes from Bash (`echo x > .env`) are not checked by the hooks, which check reads only. The `Edit` deny rules may catch some of them.

**The guard rails themselves**
- Nothing stops edits to these scripts or to `settings.json`. Review changes to `.claude/` like any other code.

For real isolation, keep production credentials off this machine, protect `main` on the Git host and use Claude Code's sandbox.
