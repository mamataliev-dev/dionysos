#!/bin/bash
# Feeds sample hook JSON to each hook and asserts allow/deny.
# Usage: tests/hooks/run-tests.sh [-v]
# The dangerous commands below are only ever passed to the hook as text.

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
HOOKS=$ROOT/.claude/hooks
VERBOSE=0
[ "${1:-}" = -v ] && VERBOSE=1

TMP=$(mktemp -d "${TMPDIR:-/tmp}/hook-tests.XXXXXX") || exit 1
TMP=$(cd "$TMP" && pwd -P)
trap 'rm -rf "$TMP"' EXIT

unset DOCKER_HOST DOCKER_CONTEXT
export CLAUDE_PROJECT_DIR=$ROOT

PASS=0
FAIL=0

ok() {
  PASS=$((PASS + 1))
  [ "$VERBOSE" -eq 1 ] && printf '  ok    %s\n' "$1"
  return 0
}

bad() {
  FAIL=$((FAIL + 1))
  printf '  FAIL  %s\n' "$1"
  [ -n "${2:-}" ] && printf '        %s\n' "$2"
  return 0
}

section() {
  printf '\n== %s\n' "$1"
}

# expect allow|deny LABEL STATUS STDERR
# A deny must be exit 2 with a message. Exit 1 would let the call through.
expect() {
  local want=$1 label=$2 status=$3 err=$4
  case "$want" in
    allow)
      if [ "$status" -eq 0 ]; then ok "allow: $label"; else bad "allow: $label" "exit $status: $err"; fi
      ;;
    deny)
      if [ "$status" -eq 2 ] && [ -n "$err" ]; then ok "deny: $label"; else bad "deny: $label" "expected exit 2 with a message, got exit $status"; fi
      ;;
  esac
}

# --- throwaway git repos for the push rules ----------------------------------

make_repo() {
  git init -q "$1" &&
    git -C "$1" symbolic-ref HEAD "refs/heads/$2" &&
    git -C "$1" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q --allow-empty -m init
}
make_repo "$TMP/on-main" main || exit 1
make_repo "$TMP/on-feature" feature/x || exit 1
make_repo "$TMP/tracks-main" topic || exit 1
git -C "$TMP/tracks-main" update-ref refs/remotes/origin/main HEAD
git -C "$TMP/tracks-main" config remote.origin.url "$TMP/nowhere"
git -C "$TMP/tracks-main" config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'
git -C "$TMP/tracks-main" config branch.topic.remote origin
git -C "$TMP/tracks-main" config branch.topic.merge refs/heads/main
mkdir -p "$TMP/not-a-repo"

# --- hook 1 ------------------------------------------------------------------

# cmd allow|deny COMMAND [CWD]
cmd() {
  local json err status
  json=$(jq -n --arg c "$2" --arg d "${3:-$TMP/on-feature}" '{tool_name: "Bash", cwd: $d, tool_input: {command: $c}}')
  err=$(printf '%s' "$json" | "$HOOKS/block-destructive.sh" 2>&1 >/dev/null)
  status=$?
  expect "$1" "$2" "$status" "$err"
}

section "block-destructive: everyday commands"
cmd allow 'ls -la'
cmd allow 'npm ci && npm test'
cmd allow 'node --test --test-name-pattern="database outage"'
cmd allow ''
cmd allow 'echo "docker compose down -v is blocked"'
cmd allow 'ls # rm -rf /'
cmd allow "git commit -m 'drop the rm -rf step and truncate logs'"
cmd allow $'git commit -m "$(cat <<\'EOF\'\nfix: don\'t DROP TABLE (see: rm -rf)\n\n$(aws) `kubectl`\nEOF\n)"'
cmd allow $'cat > notes.txt <<\'EOF\'\nrm -rf / ; it\'s only text\nEOF'
cmd allow 'for f in a b; do echo "$f"; done'
cmd allow 'echo "$(date) $((1 + 2))" 2>&1 | tee out.log'
cmd allow 'which aws kubectl'
cmd allow 'command -v terraform'
cmd allow 'grep -rn "DROP TABLE" src/'
cmd allow 'truncate -s 0 app.log'
cmd allow 'bash tests/hooks/run-tests.sh'
cmd allow '"$CLAUDE_PROJECT_DIR"/tests/hooks/run-tests.sh -v'
cmd allow "bash -c 'npm test'"

section "block-destructive: compose down and prune"
cmd allow 'docker compose down'
cmd allow 'docker compose -p smoke-123 -f compose.yml down --remove-orphans -t 5'
cmd allow 'docker compose up --build --wait'
cmd allow 'docker compose logs -f web'
cmd allow 'docker volume ls'
cmd allow 'docker image prune'
cmd allow 'docker run --rm -v "$PWD:/w" -h box alpine ls'
cmd deny 'docker compose down -v'
cmd deny 'docker compose down --volumes'
cmd deny 'docker-compose down -v'
cmd deny 'docker compose -f compose.yml -p x down --remove-orphans -v'
cmd deny 'docker compose down -tv 5'
cmd deny 'docker compose down --volumes=true'
cmd deny 'docker system prune'
cmd deny 'docker system prune -af --volumes'
cmd deny 'docker volume rm pgdata'
cmd deny 'docker volume prune'
cmd deny 'docker image prune -a'
cmd deny 'docker image prune --force'
cmd deny 'docker container prune -f'
cmd deny 'docker container prune'
cmd deny 'docker network prune'

section "block-destructive: removing disposable Docker resources"
cmd allow 'docker volume rm smoke-9398_db-data'
cmd allow 'docker volume remove -f mock-data test_data'
cmd allow 'docker rmi smoke-12-app smoke-12-migrate:latest'
cmd allow 'docker image rm -f test-app:dev'
cmd allow 'docker rm -fv test-db-1'
cmd allow 'docker container rm mock_api'
cmd allow 'docker network rm smoke-12_default'
cmd allow 'docker volume rm --help'
cmd allow 'docker volume rm smoke-1_db-data 2>/dev/null'
cmd deny 'docker volume rm deploy_pgdata'
cmd deny 'docker volume rm ci_cd_test_mongo_data'
cmd deny 'docker volume rm smoke-1_db-data deploy_pgdata'
cmd deny 'docker volume rm -- deploy_pgdata'
cmd deny 'docker volume rm testdata'
cmd deny 'docker volume rm test-'
cmd deny 'docker volume rm'
cmd deny 'docker volume rm smoke-*'
cmd deny 'docker volume rm "smoke-1 deploy_pgdata"'
cmd deny 'docker volume rm smoke-{1,2}'
cmd deny 'docker volume rm test-$NAME'
cmd deny 'docker volume rm $(docker volume ls -q)'
cmd deny 'docker volume rm smoke-1 `cat names`'
cmd deny 'docker volume ls -q | xargs docker volume rm'
cmd deny 'docker volume ls -q | xargs docker volume rm smoke-1_db-data'
cmd deny 'find . -exec docker volume rm {} +'
cmd deny 'docker rmi postgres:18-alpine'
cmd deny 'docker rmi 84eb673a845f'
cmd deny 'docker rmi myorg/test-app'
cmd deny 'docker rmi app:test-1'
cmd deny 'docker image remove visit-counter'
cmd deny 'docker rm -f murmur-demo-db-1'
cmd deny 'docker container rm minikube'
cmd deny 'docker network rm minikube'
cmd deny 'sh -c "docker rm -f prod-db"'

section "block-destructive: rm"
cmd allow 'rm file.txt'
cmd allow 'rm -f file.txt'
cmd allow 'rm -r build'
cmd allow 'rm -- -rf'
cmd deny 'rm -rf build'
cmd deny 'rm -fr build'
cmd deny 'rm -r -f build'
cmd deny 'rm -f -R build'
cmd deny 'rm --recursive --force build'
cmd deny 'rm --force --recursive build'
cmd deny 'rm build -rf'
cmd deny 'rm -vrf build'
cmd deny '/bin/rm -rf build'
cmd deny '\rm -rf build'
cmd deny "'rm' -rf build"
cmd deny 'r""m -r""f build'
cmd deny 'RM -rf build'
cmd deny $'rm \\\n -rf build'

section "block-destructive: evasion through chaining, substitution and wrappers"
cmd deny 'ls && rm -rf /tmp/x'
cmd deny 'false || rm -rf x'
cmd deny 'ls; rm -rf x'
cmd deny 'ls | xargs rm -rf'
cmd deny 'sleep 1 & rm -rf x'
cmd deny $'ls\nrm -rf x'
cmd deny 'echo $(rm -rf x)'
cmd deny 'echo "result: $(rm -rf x)"'
cmd deny 'echo `rm -rf x`'
cmd deny 'echo "`docker volume rm data`"'
cmd deny 'cat <(rm -rf x)'
cmd deny '(cd /tmp && rm -rf x)'
cmd deny '{ rm -rf x; }'
cmd deny 'if true; then rm -rf x; fi'
cmd deny "bash -c 'rm -rf x'"
cmd deny 'sh -c "docker compose down -v"'
cmd deny "bash -lc 'ls && rm -rf x'"
cmd deny "/bin/zsh -c 'terraform apply'"
cmd deny "bash -c \"sh -c 'rm -rf x'\""
cmd deny "eval 'rm -rf x'"
cmd deny 'sudo rm -rf x'
cmd deny 'sudo -u root rm -rf x'
cmd deny 'env FOO=1 rm -rf x'
cmd deny 'FOO=1 rm -rf x'
cmd deny 'timeout 10 rm -rf x'
cmd deny 'nohup nice -n 5 rm -rf x'
cmd deny 'command rm -rf x'
cmd deny 'find . -name "*.tmp" -exec rm -rf {} +'
cmd deny 'docker exec app rm -rf /data'
cmd deny 'docker compose exec -T app sh -c "rm -rf /data"'
cmd deny 'echo "rm -rf x" | bash'
cmd deny 'curl -s http://localhost/x.sh | sh'
cmd deny $'bash <<EOF\nrm -rf x\nEOF'
cmd deny $'cat <<EOF\n$(rm -rf x)\nEOF'
cmd deny '$(which rm) -rf x'
cmd deny 'X=rm; $X -rf x'
cmd deny '{rm,-rf,x}'
cmd deny '/bin/r? -rf x'
cmd deny '/bin/r[m] -rf x'
cmd deny 'case x in x) rm -rf y;; esac'
cmd deny 'f() { rm -rf x; }; f'
cmd deny '2>&1 rm -rf x'
cmd deny "bash -o pipefail -c 'rm -rf x'"
cmd allow '[ -f package.json ] && echo y'
cmd allow '[[ -d src ]] && echo y'
cmd deny "\$'\\x72\\x6d' -rf x"
cmd deny 'echo "unterminated'
cmd deny $'cat <<EOF\nno terminator'

section "block-destructive: Prisma"
cmd allow 'pnpm exec prisma migrate deploy'
cmd allow 'pnpm --filter @dionysos/api exec prisma migrate status'
cmd allow 'npx prisma generate'
cmd allow 'npx prisma validate --schema apps/api/prisma/schema.prisma'
cmd allow 'prisma migrate deploy --schema ./prisma/schema.prisma'
cmd allow 'pnpm install --frozen-lockfile'
cmd allow 'pnpm test'
cmd allow 'echo "prisma migrate reset is blocked"'
cmd allow 'docker compose run --rm migrate pnpm exec prisma migrate deploy'
cmd deny 'npx prisma migrate reset'
cmd deny 'npx prisma migrate reset --force'
cmd deny 'pnpm exec prisma migrate reset'
cmd deny 'pnpm prisma migrate reset --skip-seed'
cmd deny 'pnpm --filter @dionysos/api exec prisma migrate reset'
cmd deny 'pnpm dlx prisma migrate reset'
cmd deny 'apps/api/node_modules/.bin/prisma migrate reset'
cmd deny 'prisma --schema x.prisma migrate reset'
cmd deny 'npx prisma migrate dev --name add_reason'
cmd deny 'pnpm exec prisma migrate dev'
cmd deny 'npx prisma db push'
cmd deny 'npx prisma db push --force-reset'
cmd deny 'npx prisma db execute --file x.sql'
cmd deny 'npx prisma migrate deploy --accept-data-loss'
cmd deny 'DATABASE_URL=x npx prisma migrate reset'
cmd deny 'cd apps/api && npx prisma migrate reset'
cmd deny 'docker compose run --rm migrate npx prisma migrate reset'
cmd deny 'docker exec test-db pnpm exec prisma db push'
cmd deny "bash -c 'npx prisma migrate reset'"

section "block-destructive: SQL"
cmd allow 'psql -c "select count(*) from visits"'
cmd allow 'docker compose exec -T db psql -U app -c "select * from drop_log"'
cmd allow 'docker compose exec -T db pg_isready'
cmd deny 'psql -c "DROP TABLE visits"'
cmd deny 'psql -c "drop table visits"'
cmd deny "psql -c 'TrUnCaTe visits'"
cmd deny 'docker exec -it pg psql -U app -c "DROP DATABASE app"'
cmd deny 'docker compose exec -T db psql -c "TRUNCATE TABLE visits"'
cmd deny 'echo "DROP TABLE visits;" | docker compose exec -T db psql -U app'
cmd deny $'psql <<\'SQL\'\nDROP SCHEMA public CASCADE;\nSQL'
cmd deny 'psql <<< "truncate visits"'
cmd deny "bash -c \"psql -c 'DROP TABLE visits'\""
cmd deny 'psql -c "DR""OP TABLE visits"'
cmd deny 'psql -c "DROP/**/TABLE visits"'
cmd deny 'dropdb app'

section "block-destructive: git push"
cmd allow 'git push -u origin feature/x'
cmd allow 'git push origin HEAD'
cmd allow 'git push'
cmd allow 'git push origin main-fix'
cmd allow 'git push --tags origin'
cmd allow 'git checkout main && git pull'
cmd deny 'git push --force origin feature/x'
cmd deny 'git push -f'
cmd deny 'git push -uf origin feature/x'
cmd deny 'git push origin feature/x -f'
cmd deny 'git push --force-with-lease'
cmd deny 'git push --force-with-lease=feature/x origin feature/x'
cmd deny 'git push origin +feature/x'
cmd deny 'git push origin main'
cmd deny 'git push upstream master'
cmd deny 'git push origin HEAD:main'
cmd deny 'git push origin feature/x:refs/heads/main'
cmd deny 'git push origin --delete main'
cmd deny 'git push origin :master'
cmd deny 'git push --all origin'
cmd deny 'git push --mirror'
cmd deny 'git -c push.default=current push origin main'
cmd deny 'npm test && git push origin main'
cmd deny 'git push' "$TMP/on-main"
cmd deny 'git push origin' "$TMP/on-main"
cmd deny 'git push origin HEAD' "$TMP/on-main"
cmd deny "git -C $TMP/on-main push" "$TMP/on-feature"
cmd deny 'git push' "$TMP/tracks-main"
cmd deny 'git push' "$TMP/not-a-repo"
cmd deny 'git checkout main && git push'
cmd deny "cd $TMP/on-main && git push"

section "block-destructive: remote Docker and cloud tools"
cmd allow 'DOCKER_HOST=unix:///var/run/docker.sock docker ps'
cmd allow 'DOCKER_HOST=tcp://127.0.0.1:2375 docker ps'
cmd allow 'docker context ls'
cmd deny 'DOCKER_HOST=tcp://prod.example.com:2376 docker ps'
cmd deny 'DOCKER_HOST=ssh://user@host docker compose up -d'
cmd deny 'DOCKER_HOST=tcp://localhost.evil.com:2375 docker ps'
cmd deny 'export DOCKER_HOST=tcp://10.0.0.5:2375'
cmd deny 'env DOCKER_HOST=ssh://h docker ps'
cmd deny 'sudo DOCKER_HOST=ssh://h docker ps'
cmd deny 'DOCKER_HOST="$REMOTE" docker ps'
cmd deny 'DOCKER_CONTEXT=prod docker ps'
cmd deny 'docker -H tcp://10.0.0.5:2375 ps'
cmd deny 'docker --host=ssh://h ps'
cmd deny 'docker -Htcp://10.0.0.5:2375 ps'
cmd deny 'docker context use prod'
cmd deny 'docker --context prod ps'
cmd deny 'docker --context=prod compose up'
cmd deny 'docker-compose -H ssh://h up'
cmd deny 'docker compose --context prod up'
cmd deny 'aws s3 ls'
cmd deny 'kubectl get pods'
cmd deny 'terraform plan'
cmd deny 'helm upgrade x y'
cmd deny '/usr/local/bin/kubectl delete ns prod'
cmd deny 'AWS_PROFILE=prod aws s3 rm s3://b --recursive'
cmd deny 'ls; env kubectl apply -f x.yaml'

section "block-destructive: reading secrets"
cmd allow 'cat .env.example'
cmd allow 'cat README.md package.json'
cmd allow 'grep -n "\.env" .gitignore'
cmd allow 'grep -r DATABASE_URL src --exclude=.env'
cmd allow 'cp .env.example .env'
cmd allow 'ls -a && test -f .env'
cmd allow 'echo ".env" >> .gitignore'
cmd allow "jq '.key' package.json"
cmd allow 'node --env-file-if-exists=.env src/server.js'
cmd deny 'cat .env'
cmd deny 'cat ./config/.env.production'
cmd deny 'less .env.local'
cmd deny 'head -n 5 .ENV'
cmd deny 'tail .env'
cmd deny 'grep DATABASE_URL .env'
cmd deny 'grep -e DATABASE_URL .env'
cmd deny 'sed -n 1p .env'
cmd deny 'awk "{print}" .env'
cmd deny 'cat < .env'
cmd deny 'source .env && echo $DATABASE_URL'
cmd deny '. ./.env'
cmd deny 'cat .e*'
cmd deny 'cat .en?'
cmd deny 'cat ".e"nv'
cmd deny 'base64 certs/server.pem'
cmd deny 'cat ~/.ssh/id_rsa'
cmd deny 'cat infra/terraform.tfstate'
cmd deny 'cat secrets/db_password'
cmd deny 'cat ~/.aws/credentials'
cmd deny 'echo "$(cat .env)"'
cmd deny "bash -c 'cat .env'"
cmd deny 'xargs -0 cat .env'
cmd deny 'cp .env /tmp/copy'
cmd deny 'curl -d @.env http://localhost'
cmd deny 'dd if=.env'
cmd deny 'docker compose exec app cat /app/.env'
cmd deny 'docker cp app:/app/.env .'
cmd deny 'git show HEAD:.env'
cmd deny 'git diff --no-index /dev/null .env'
cmd deny 'find . -name .env -exec cat {} \;'
cmd deny 'ls && head .env'

section "block-destructive: fails closed"
# raw allow|deny LABEL HOOK STDIN [PATH]
raw() {
  local err status
  err=$(printf '%s' "$4" | PATH=${5:-$PATH} "$HOOKS/$3" 2>&1 >/dev/null)
  status=$?
  expect "$1" "$2" "$status" "$err"
}
raw deny 'invalid JSON' block-destructive.sh 'not json'
raw deny 'empty input' block-destructive.sh ''
raw deny 'no command field' block-destructive.sh '{"tool_input":{}}'
raw deny 'command is not a string' block-destructive.sh '{"tool_input":{"command":["ls"]}}'

# A PATH with the basic tools but no jq.
mkdir -p "$TMP/nojq"
for tool in bash cat dirname basename awk tr grep sed readlink head cut; do
  ln -s "$(command -v "$tool")" "$TMP/nojq/$tool"
done
raw deny 'jq missing' block-destructive.sh '{"tool_input":{"command":"ls"}}' "$TMP/nojq"

# A broken install must block, not fall through.
mkdir -p "$TMP/broken/lib"
cp "$HOOKS/block-destructive.sh" "$TMP/broken/"
cp "$HOOKS/lib/common.sh" "$TMP/broken/lib/"
err=$(printf '{"tool_input":{"command":"ls"}}' | "$TMP/broken/block-destructive.sh" 2>&1 >/dev/null)
expect deny 'parser file missing' $? "$err"
rm "$TMP/broken/lib/common.sh"
err=$(printf '{"tool_input":{"command":"ls"}}' | "$TMP/broken/block-destructive.sh" 2>&1 >/dev/null)
expect deny 'shared library missing' $? "$err"

err=$(printf '{"tool_input":{"command":"docker ps"}}' | DOCKER_HOST=tcp://10.0.0.5:2375 "$HOOKS/block-destructive.sh" 2>&1 >/dev/null)
expect deny 'remote DOCKER_HOST already in the environment' $? "$err"

# Every deny message should offer a way forward.
message_has() {
  local err
  err=$(jq -n --arg c "$1" '{tool_input: {command: $c}}' | "$HOOKS/block-destructive.sh" 2>&1 >/dev/null)
  case "$err" in *"$2"*) ok "message for '$1' names: $2" ;; *) bad "message for '$1' should name: $2" "$err" ;; esac
}
message_has 'docker compose down -v' 'without -v'
message_has 'rm -rf x' "rm -r <dir>"
message_has 'git push -f' "normal 'git push'"
message_has 'cat .env' '.env.example'

# --- hook 2 ------------------------------------------------------------------

# file allow|deny TOOL PATH
file() {
  local json err status
  json=$(jq -n --arg t "$2" --arg p "$3" '{tool_name: $t, tool_input: {file_path: $p}}')
  err=$(printf '%s' "$json" | "$HOOKS/protect-secrets.sh" 2>&1 >/dev/null)
  status=$?
  expect "$1" "$2 $3" "$status" "$err"
}

section "protect-secrets"
file allow Read /p/.env.example
file allow Edit /p/.env.example
file allow Read /p/src/config.js
file allow Write /p/README.md
file allow MultiEdit /p/src/app.js
file allow Read /p/.gitignore
file allow Read /p/docs/environment.md
file allow Read /p/monkey.txt
file deny Read /p/.env
file deny Edit /p/.env
file deny Write /p/.env.local
file deny MultiEdit /p/deploy/.env.production
file deny Read /p/.env.example.bak
file deny Read /p/.ENV
file deny Read /p/certs/server.pem
file deny Write /p/tls/private.KEY
file deny Read /home/u/.ssh/id_rsa
file deny Read /home/u/.ssh/id_rsa.pub
file deny Read /home/u/.aws/credentials
file deny Edit /p/credentials.json
file deny Read /p/terraform.tfstate
file deny Read /p/terraform.tfstate.backup
file deny Read /p/secrets/db.txt
file deny Write /p/config/secrets/new-file
file deny Read /p/.secrets/token
file deny Read /p/secrets
file deny Read /p/x/../.env
file deny Read '/p/secrets/./a'
file deny Read '/p//secrets//a'

mkdir -p "$TMP/links"
: >"$TMP/links/.env"
: >"$TMP/links/plain.txt"
ln -s .env "$TMP/links/innocent.txt"
ln -s innocent.txt "$TMP/links/double.txt"
ln -s plain.txt "$TMP/links/ok.txt"
file deny Read "$TMP/links/innocent.txt"
file deny Read "$TMP/links/double.txt"
file allow Read "$TMP/links/ok.txt"

raw deny 'invalid JSON' protect-secrets.sh '{'
raw deny 'empty input' protect-secrets.sh ''
raw deny 'no file_path' protect-secrets.sh '{"tool_input":{}}'
raw deny 'empty file_path' protect-secrets.sh '{"tool_input":{"file_path":""}}'
raw deny 'jq missing' protect-secrets.sh '{"tool_input":{"file_path":"/p/a"}}' "$TMP/nojq"

# --- protect-migrations ------------------------------------------------------

section "protect-migrations"
MR=$TMP/migrepo
mkdir -p "$MR/apps/api/prisma/migrations/20240101_init"
printf 'CREATE TABLE t ();\n' >"$MR/apps/api/prisma/migrations/20240101_init/migration.sql"
printf 'provider = "postgresql"\n' >"$MR/apps/api/prisma/migrations/migration_lock.toml"
printf 'model P {}\n' >"$MR/apps/api/prisma/schema.prisma"
git init -q "$MR"
git -C "$MR" add -A
git -C "$MR" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -q -m init
# Created after the commit, so not committed.
mkdir -p "$MR/apps/api/prisma/migrations/20240202_add_reason"
printf 'ALTER TABLE t ADD c int;\n' >"$MR/apps/api/prisma/migrations/20240202_add_reason/migration.sql"
# Staged but not committed still counts as new.
printf 'SELECT 1;\n' >"$MR/apps/api/prisma/migrations/20240202_add_reason/staged.sql"
git -C "$MR" add apps/api/prisma/migrations/20240202_add_reason/staged.sql
# A repository without commits, and a directory outside any repository.
git init -q "$TMP/emptyrepo"
mkdir -p "$TMP/emptyrepo/prisma/migrations/1_a" "$TMP/norepo/prisma/migrations/1_a"
printf 'x\n' >"$TMP/emptyrepo/prisma/migrations/1_a/migration.sql"
printf 'x\n' >"$TMP/norepo/prisma/migrations/1_a/migration.sql"

# mig allow|deny TOOL PATH
mig() {
  local json err status
  json=$(jq -n --arg t "$2" --arg p "$3" '{tool_name: $t, tool_input: {file_path: $p}}')
  err=$(printf '%s' "$json" | "$HOOKS/protect-migrations.sh" 2>&1 >/dev/null)
  status=$?
  expect "$1" "$2 ${3#$TMP/}" "$status" "$err"
}

M=$MR/apps/api/prisma
mig deny Edit "$M/migrations/20240101_init/migration.sql"
mig deny Write "$M/migrations/20240101_init/migration.sql"
mig deny MultiEdit "$M/migrations/20240101_init/migration.sql"
mig deny Edit "$M/migrations/migration_lock.toml"
mig deny Edit "$M/migrations/./20240101_init//migration.sql"
mig allow Edit "$M/migrations/20240202_add_reason/migration.sql"
mig allow Edit "$M/migrations/20240202_add_reason/staged.sql"
mig allow Write "$M/migrations/20240303_new/migration.sql"
mig allow Write "$M/migrations/20240202_add_reason/other.sql"
mig allow Edit "$M/schema.prisma"
mig allow Edit "$MR/apps/api/src/main.ts"
mig allow Edit "$TMP/emptyrepo/prisma/migrations/1_a/migration.sql"
mig allow Edit "$TMP/norepo/prisma/migrations/1_a/migration.sql"
mig allow Edit /p/migrations/001.sql
mig allow Edit /p/prisma/seed.ts

raw deny 'invalid JSON' protect-migrations.sh '{'
raw deny 'empty input' protect-migrations.sh ''
raw deny 'no file_path' protect-migrations.sh '{"tool_input":{}}'
raw deny 'jq missing' protect-migrations.sh '{"tool_input":{"file_path":"/p/a"}}' "$TMP/nojq"

# --- hook 3 ------------------------------------------------------------------
# PostToolUse cannot allow or deny. The three outcomes are:
#   clean    exit 0, no output
#   report   exit 0, {"decision":"block","reason":...}
#   skip     exit 0, additionalContext holding a one-line notice

section "validate-after-edit (stub linters)"
W=$TMP/proj
mkdir -p "$W/.github/workflows" "$W/nginx" "$W/k8s" "$W/secrets" "$TMP/stub" "$TMP/nolint"

# Each stub records its arguments. It fails if the target contains BROKEN.
for tool in hadolint actionlint yamllint; do
  cat >"$TMP/stub/$tool" <<'EOF'
#!/bin/bash
name=${0##*/}
printf '%s %s\n' "$name" "$*" >>"$STUB_LOG"
for last; do :; done
if grep -q BROKEN "$last"; then
  echo "$last:1: $name says this is BROKEN"
  exit 1
fi
EOF
done
cat >"$TMP/stub/docker" <<'EOF'
#!/bin/bash
printf 'docker %s\n' "$*" >>"$STUB_LOG"
case "$*" in
  "compose version" | info | "image inspect"*) exit 0 ;;
  "compose config --help") echo "--no-env-resolution"; exit 0 ;;
esac
file=""
previous=""
for arg; do
  [ "$previous" = -f ] && file=$arg
  case "$arg" in type=bind,*) file=${arg#*source=}; file=${file%%,*} ;; esac
  previous=$arg
done
if grep -q BROKEN "$file"; then
  echo 'nginx: [emerg] stub says this is BROKEN'
  exit 1
fi
if grep -q UPSTREAM "$file" && ! printf '%s' "$*" | grep -q -- '--add-host app:127.0.0.1'; then
  echo 'nginx: [emerg] host not found in upstream "app" in /etc/nginx/conf.d/default.conf:3'
  exit 1
fi
EOF
chmod +x "$TMP"/stub/*
export STUB_LOG=$TMP/stub.log
STUB_PATH=$TMP/stub:$PATH

# A PATH with jq and the basic tools but no linters and no docker.
for tool in bash cat dirname basename awk tr grep sed readlink head cut jq; do
  ln -s "$(command -v "$tool")" "$TMP/nolint/$tool"
done

post() {
  jq -n --arg p "$1" '{tool_name: "Edit", tool_input: {file_path: $p}}' |
    PATH=${2:-$STUB_PATH} "$HOOKS/validate-after-edit.sh" 2>"$TMP/stderr"
}

# check clean|report|skip RELATIVE_PATH CONTENT EXPECTED_TOOL [PATH]
check() {
  local want=$1 path=$W/$2 tool=$4 out status got=unknown
  printf '%s\n' "$3" >"$path"
  : >"$STUB_LOG"
  out=$(post "$path" "${5:-}")
  status=$?
  if [ "$status" -ne 0 ]; then
    got="exit $status"
  elif [ -z "$out" ]; then
    got=clean
  elif printf '%s' "$out" | jq -e '.decision == "block" and (.reason | length > 0)' >/dev/null 2>&1; then
    got=report
  elif printf '%s' "$out" | jq -e '.hookSpecificOutput.hookEventName == "PostToolUse" and (.hookSpecificOutput.additionalContext | test("skipped") and (test("\n") | not))' >/dev/null 2>&1; then
    got=skip
  fi
  if [ "$got" != "$want" ]; then
    bad "$want: $2 ($tool)" "got $got: $out"
  elif [ "$tool" = none ] && [ -s "$STUB_LOG" ]; then
    bad "$want: $2 should run no linter" "$(cat "$STUB_LOG")"
  elif [ "$tool" != none ] && [ "$want" != skip ] && ! grep -q -e "$tool" "$STUB_LOG"; then
    bad "$want: $2 should run $tool" "$(cat "$STUB_LOG")"
  else
    ok "$want: $2 ($tool)"
  fi
}

check clean compose.yml 'services: {}' 'compose --env-file /dev/null'
check clean docker-compose.override.yaml 'services: {}' 'config -q --no-env-resolution'
check report compose.yaml 'BROKEN' 'compose --env-file /dev/null'
check report compose.prod.yml 'BROKEN' 'config -q'
check clean Dockerfile 'FROM node:24' hadolint
check clean api.Dockerfile 'FROM node:24' hadolint
check report Dockerfile.dev 'BROKEN' hadolint
check clean Dockerfile.dockerignore 'node_modules' none
check clean .github/workflows/ci.yml 'on: push' actionlint
check report .github/workflows/release.yaml 'BROKEN' actionlint
check clean k8s/values.yaml 'a: 1' yamllint
check report other.yml 'BROKEN' yamllint
check clean nginx/default.conf 'server {}' 'nginx -t'
check clean nginx.conf 'events {}' 'target=/etc/nginx/nginx.conf,readonly'
check clean nginx/app.conf 'server {} # UPSTREAM' '--add-host app:127.0.0.1'
check report nginx/bad.conf 'BROKEN' 'nginx -t'
check clean README.md 'BROKEN' none
check clean other.conf 'BROKEN' none
check clean secrets/values.yaml 'BROKEN' none
check clean .env 'BROKEN=1' none

: >"$STUB_LOG"
printf 'server {}\n' >"$W/nginx/default.conf"
post "$W/nginx/default.conf" >/dev/null
if grep -q 'run --rm --pull never --network none .*readonly' "$STUB_LOG"; then
  ok 'nginx container is throwaway, offline and mounted read-only'
else
  bad 'nginx container flags' "$(cat "$STUB_LOG")"
fi

check skip Dockerfile 'FROM node:24' hadolint "$TMP/nolint"
check skip .github/workflows/ci.yml 'on: push' actionlint "$TMP/nolint"
check skip k8s/values.yaml 'a: 1' yamllint "$TMP/nolint"
check skip compose.yml 'services: {}' docker "$TMP/nolint"
check skip nginx/default.conf 'server {}' docker "$TMP/nolint"

# Project-installed tools, found by walking up from the edited file.
mkdir -p "$W/node_modules/.bin" "$W/apps/api/prisma" "$W/src" "$TMP/bare"
for tool in prettier eslint prisma; do
  case $tool in prettier) marker=UNFORMATTED ;; eslint) marker=LINTERR ;; *) marker=BROKEN ;; esac
  cat >"$W/node_modules/.bin/$tool" <<STUB
#!/bin/bash
printf '%s %s db=%s\n' "$tool" "\$*" "\${DATABASE_URL:-}" >>"\$STUB_LOG"
for last; do :; done
if grep -q $marker "\$last"; then
  echo "\$last: $tool says this is $marker"
  exit 1
fi
STUB
  chmod +x "$W/node_modules/.bin/$tool"
done

check clean src/app.ts 'const a = 1' 'prettier --check'
check clean src/app.ts 'const a = 1' 'eslint --no-warn-ignored'
check clean src/page.tsx 'export default 1' prettier
check clean src/util.mts 'export {}' eslint
check clean src/util.cts 'export {}' prettier
check report src/app.ts 'UNFORMATTED' prettier
check report src/page.tsx 'LINTERR' eslint
check clean src/types.d.ts 'LINTERR' none
check clean node_modules/dep.ts 'LINTERR' none
check clean src/app.js 'LINTERR' none
check clean apps/api/prisma/schema.prisma 'model P {}' 'prisma validate --schema'
check report apps/api/prisma/schema.prisma 'BROKEN' prisma
printf 'model P {}\n' >"$W/apps/api/prisma/schema.prisma"
: >"$STUB_LOG"
post "$W/apps/api/prisma/schema.prisma" >/dev/null
if grep -q 'db=postgresql://hook:hook@' "$STUB_LOG"; then
  ok 'prisma validate gets a placeholder DATABASE_URL, not the real one'
else
  bad 'prisma validate placeholder DATABASE_URL' "$(cat "$STUB_LOG")"
fi

# prettier runs first, so its failure is the one reported.
printf 'UNFORMATTED LINTERR\n' >"$W/src/both.ts"
if post "$W/src/both.ts" | jq -e '.decision == "block" and (.reason | contains("prettier") and contains("--write"))' >/dev/null 2>&1; then
  ok 'prettier failure includes the fix command'
else
  bad 'prettier failure includes the fix command'
fi

# No project tools installed: skip with a notice, run nothing.
for f in x.ts y.prisma; do
  printf 'model P {}\n' >"$TMP/bare/$f"
  out=$(post "$TMP/bare/$f")
  if printf '%s' "$out" | jq -e '.hookSpecificOutput.additionalContext | test("skipped") and test("pnpm install")' >/dev/null 2>&1; then
    ok "skip: $f without installed tools"
  else
    bad "skip: $f without installed tools" "$out"
  fi
done

out=$(post "$W/does-not-exist.yml")
status=$?
if [ "$status" -eq 0 ] && [ -z "$out" ]; then ok 'missing file is ignored'; else bad 'missing file is ignored' "exit $status: $out"; fi

printf 'BROKEN\n' >"$W/long.yml"
cat >"$TMP/stub/yamllint" <<'EOF'
#!/bin/bash
i=0
while [ "$i" -lt 500 ]; do echo "line $i: a long complaint about this file"; i=$((i + 1)); done
exit 1
EOF
lines=$(post "$W/long.yml" | jq -r .reason | wc -l | tr -d ' ')
if [ "$lines" -gt 1 ] && [ "$lines" -le 21 ]; then ok "long output is truncated ($lines lines)"; else bad 'long output is truncated' "$lines lines"; fi

# Real Compose needs no daemon to validate a file.
section "validate-after-edit (real docker compose)"
if docker compose version >/dev/null 2>&1; then
  mkdir -p "$TMP/real"
  printf 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "${WEB_PORT:-8080}:80"\n    env_file: .env\n' >"$TMP/real/compose.yaml"
  : >"$TMP/real/.env"
  out=$(post "$TMP/real/compose.yaml" "$PATH")
  if [ -z "$out" ]; then ok 'valid compose file is clean'; else bad 'valid compose file is clean' "$out"; fi

  # Synthetic values: they must not appear in the feedback.
  printf 'WEB_PORT=sentinel-must-not-leak\nnot a valid line "sentinel-two\n' >"$TMP/real/.env"
  out=$(post "$TMP/real/compose.yaml" "$PATH")
  case "$out" in *sentinel*) bad '.env values stay out of the feedback' "$out" ;; *) ok '.env values stay out of the feedback' ;; esac

  printf 'services:\n  web:\n    imagee: nginx\n' >"$TMP/real/compose.yaml"
  out=$(post "$TMP/real/compose.yaml" "$PATH")
  if printf '%s' "$out" | jq -e '.decision == "block"' >/dev/null 2>&1; then ok 'invalid compose file is reported'; else bad 'invalid compose file is reported' "$out"; fi
else
  echo '  skipped: docker compose is not installed'
fi

# The stubs above test how the hook calls each linter. These test that the real
# ones accept those arguments and that their results reach the feedback.
section "validate-after-edit (real linters)"
R=$TMP/real-lint
mkdir -p "$R/.github/workflows" "$R/k8s" "$R/configured"

# real clean|report LABEL RELATIVE_PATH CONTENT [EXPECTED_TEXT] [PROJECT_DIR]
# A report must contain EXPECTED_TEXT, so a crashing linter does not pass.
real() {
  local want=$1 label=$2 path=$R/$3 out status
  printf '%s\n' "$4" >"$path"
  # An empty project directory keeps this repo's linter config out of the result.
  out=$(CLAUDE_PROJECT_DIR=${6:-$R} post "$path" "$PATH")
  status=$?
  if [ "$status" -ne 0 ]; then
    bad "$label" "exit $status: $out"
  elif [ "$want" = clean ]; then
    if [ -z "$out" ]; then ok "$label"; else bad "$label" "$out"; fi
  elif printf '%s' "$out" | jq -e --arg t "${5:?}" '.decision == "block" and (.reason | contains($t))' >/dev/null 2>&1; then
    ok "$label"
  else
    bad "$label" "wanted a report containing '$5': $out"
  fi
}

# have TOOL: true if installed, otherwise says that its checks are skipped.
have() {
  command -v "$1" >/dev/null 2>&1 && return 0
  printf '  skipped: %s is not installed\n' "$1"
  return 1
}

if have hadolint; then
  # A numeric user, because newer hadolint versions report 'USER node'.
  real clean 'hadolint passes a valid Dockerfile' Dockerfile \
    $'FROM node:24-alpine\nWORKDIR /app\nCOPY . .\nUSER 1000\nCMD ["node", "src/server.js"]'
  real report 'hadolint reports a latest tag' Dockerfile 'FROM node:latest' DL3007
  real report 'hadolint reports a syntax error' bad.Dockerfile 'FRM node:24' unexpected
fi

if have actionlint; then
  real clean 'actionlint passes a valid workflow' .github/workflows/ok.yml \
    $'on: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test'
  real report 'actionlint reports an undefined property' .github/workflows/bad.yml \
    $'on: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ${{ github.nope }}' \
    'property "nope" is not defined'
fi

if have yamllint; then
  real clean 'yamllint passes a valid file' k8s/ok.yml $'a: 1\nb:\n  - c'
  # The default rules would reject the extra spaces; the relaxed ones only warn.
  real clean 'yamllint ignores a warning under the relaxed rules' k8s/warning.yml 'a:    1'
  real report 'yamllint reports a duplicate key' k8s/duplicate.yml $'a: 1\na: 2' key-duplicates
  real report 'yamllint reports a syntax error' k8s/syntax.yml 'a: [1, 2' 'syntax error'
  printf 'extends: default\n' >"$R/configured/.yamllint"
  real report "yamllint uses the project's own config" configured/strict.yml 'a:    1' '(colons)' "$R/configured"
fi

# TypeScript checks with the repo's own prettier and eslint, found through a
# node_modules link in a scratch project.
mkdir -p "$R/ts/src"
ln -s "$ROOT/node_modules" "$R/ts/node_modules"
printf 'export default [{ files: ["**/*.ts"], rules: { "no-var": "error" } }];\n' >"$R/ts/eslint.config.mjs"
if [ -x "$ROOT/node_modules/.bin/prettier" ] && [ -x "$ROOT/node_modules/.bin/eslint" ]; then
  real clean 'real prettier and eslint pass clean TypeScript' ts/src/ok.ts 'const a = 1;' '' "$R/ts"
  real report 'real prettier reports bad formatting' ts/src/format.ts 'const a   =   1' 'Code style issues' "$R/ts"
  real report 'real eslint reports a rule violation' ts/src/lint.ts 'var a = 1;' 'no-var' "$R/ts"
fi

# --- /smoke script -----------------------------------------------------------

section "smoke.sh (stub docker)"
mkdir -p "$TMP/smoke-stub"
cat >"$TMP/smoke-stub/docker" <<'EOF'
#!/bin/bash
printf '%s\n' "$*" >>"$STUB_LOG"
case "$*" in
  "context inspect"*) echo "${STUB_ENDPOINT:-unix:///var/run/docker.sock}" ;;
  info) ;;
  *"config --format json") default='{}'; echo "${STUB_CONFIG:-$default}" ;;
  *" up "*)
    [ "${STUB_FAIL:-}" = up ] && { echo "build exploded"; exit 1; }
    [ "${STUB_FAIL:-}" = envfile ] && { echo 'failed to read .env: line 1: "sentinel-value'; exit 1; }
    [ "${STUB_FAIL:-}" = interrupt ] && kill -TERM "$PPID"
    ;;
  *" port "*) echo "0.0.0.0:49152" ;;
  *pg_isready*) [ "${STUB_FAIL:-}" = pg ] && exit 2 ;;
  *" down "*) [ "${STUB_FAIL:-}" = down ] && exit 1 ;;
  "volume ls"*) [ "${STUB_FAIL:-}" = leftover ] && echo smoke-1_db-data ;;
esac
exit 0
EOF
cat >"$TMP/smoke-stub/curl" <<'EOF'
#!/bin/bash
printf '%s' "${STUB_HTTP:-200}"
EOF
chmod +x "$TMP"/smoke-stub/*
: >"$TMP/compose.yaml"

# smoke LABEL EXPECTED_STATUS EXPECTED_TEXT down|no-down [VAR=value ...]
smoke() {
  local label=$1 want=$2 text=$3 down=$4 out status
  shift 4
  : >"$STUB_LOG"
  out=$(env PATH="$TMP/smoke-stub:$PATH" "$@" \
    "$ROOT/.claude/scripts/smoke.sh" "$TMP/compose.yaml" nginx 80 /healthz db 2>&1)
  status=$?
  if [ "$status" -ne "$want" ]; then
    bad "$label" "exit $status, wanted $want: $out"
  elif ! printf '%s' "$out" | grep -qF -e "$text"; then
    bad "$label" "output lacks '$text': $out"
  elif grep -E ' down( |$)' "$STUB_LOG" | grep -qvE -e '-p smoke-[0-9]+ '; then
    bad "$label" "down was called outside the throwaway project"
  elif [ "$down" = down ] && ! grep -qE -e '-p smoke-[0-9]+ .* down --remove-orphans --volumes' "$STUB_LOG"; then
    bad "$label" "down was not called"
  elif [ "$down" = no-down ] && grep -qE ' (up|down) ' "$STUB_LOG"; then
    bad "$label" "the stack should not have been touched"
  else
    ok "$label"
  fi
}

smoke 'all checks pass' 0 '| pg_isready in db | PASS |' down
smoke 'unhealthy endpoint fails and cleans up' 1 'HTTP 502' down STUB_HTTP=502
smoke 'pg_isready failure cleans up' 1 '| pg_isready in db | FAIL |' down STUB_FAIL=pg
smoke 'failed up skips checks and cleans up' 1 '| pg_isready in db | SKIP |' down STUB_FAIL=up
smoke 'interrupt still cleans up' 1 'compose down (volumes removed) | PASS' down STUB_FAIL=interrupt
smoke 'failed down is reported' 1 'compose down (volumes removed) | FAIL' down STUB_FAIL=down
smoke 'leftover volumes are listed' 0 'docker volume rm NAME"):' down STUB_FAIL=leftover
smoke 'env file errors are withheld' 1 'Output withheld' down STUB_FAIL=envfile
smoke 'remote DOCKER_HOST is refused' 2 'not local' no-down DOCKER_HOST=tcp://10.0.0.5:2375
smoke 'remote context is refused' 2 'not a local socket' no-down STUB_ENDPOINT=ssh://user@host
smoke 'shared volume is refused' 2 'volumes shared' no-down 'STUB_CONFIG={"volumes":{"data":{"name":"devdata"}}}'
smoke 'fixed container_name is refused' 2 'container_name' no-down 'STUB_CONFIG={"services":{"db":{"container_name":"pg"}}}'

# --- result ------------------------------------------------------------------

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
