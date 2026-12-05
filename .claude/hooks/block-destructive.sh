#!/bin/bash
# PreToolUse (Bash): block destructive, remote-touching and secret-reading
# commands. Exit 0 allows, exit 2 blocks. See README.md for known gaps.

HOOK_DIR=$(cd "$(dirname "$0")" && pwd) || exit 2
# shellcheck source=lib/common.sh
. "$HOOK_DIR/lib/common.sh" || exit 2
fail_closed
set -f

US=$'\037'
RS=$'\036'
OP=$'\035'
MAX_DEPTH=5

SQL_CLIENT=0
BRANCH_UNSURE=0
VIA_XARGS=0

# Docker resources the agent may remove: names that mark them as throwaway.
DISPOSABLE='^(smoke|mock|test)[-_][A-Za-z0-9_.-]+'

# --- helpers -----------------------------------------------------------------

check_docker_host() {
  case "$1" in
    "" | unix://* | npipe://*) return 0 ;;
  esac
  if [[ "$1" =~ ^tcp://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?/?$ ]]; then
    return 0
  fi
  deny "non-local DOCKER_HOST. This project is local-only. Unset DOCKER_HOST and use the local Docker daemon."
}

check_assignment() {
  local name=${1%%=*} value=${1#*=}
  name=${name%+}
  case "$name" in
    DOCKER_HOST) check_docker_host "$value" ;;
    DOCKER_CONTEXT) deny "DOCKER_CONTEXT can point Docker at a remote daemon. Unset it and use the local daemon." ;;
  esac
}

deny_secret_read() {
  deny "reading a secret file ($1) from Bash. Read .env.example for variable names, or ask the user to check the value."
}

# Check one word, plus the path inside forms like if=PATH, @PATH or REV:PATH.
check_secret_word() {
  local word=$1 candidate
  for candidate in "$word" "${word#*=}" "${word##*@}" "${word##*:}"; do
    is_secret_ref "$candidate" && deny_secret_read "$candidate"
  done
  return 0
}

# --- rules -------------------------------------------------------------------

check_reader() {
  local cmd=$1
  shift
  local skip_first=0 arg
  case "$cmd" in
    grep | egrep | fgrep | zgrep | rg | ag | ack | sed | awk | gawk | jq | yq) skip_first=1 ;;
  esac
  # With -e or -f the pattern is not positional, so every positional is a file.
  for arg in "$@"; do
    case "$arg" in
      -e | -f | --regexp | --regexp=* | --file | --file=* | --expression | --expression=*)
        [ "$cmd" != jq ] && skip_first=0 ;;
    esac
  done

  local files
  files=()
  for arg in "$@"; do
    case "$arg" in
      --exclude* | --ignore* | --glob=!* | !*) ;;
      --*=*) check_secret_word "${arg#*=}" ;;
      -*) ;;
      *)
        if [ "$skip_first" -eq 1 ]; then
          skip_first=0
        else
          files[${#files[@]}]=$arg
        fi
        ;;
    esac
  done

  local count=${#files[@]}
  case "$cmd" in
    # The last operand is the destination, which is written rather than read.
    cp | mv | ln | scp | rsync) [ "$count" -ge 2 ] && count=$((count - 1)) ;;
  esac

  local i=0
  while [ "$i" -lt "$count" ]; do
    check_secret_word "${files[$i]}"
    i=$((i + 1))
  done
}

check_rm() {
  local recursive=0 force=0 arg
  for arg in "$@"; do
    case "$arg" in
      --) break ;;
      --r | --re | --rec | --recu | --recur | --recurs | --recursi | --recursiv | --recursive) recursive=1 ;;
      --f | --fo | --for | --forc | --force) force=1 ;;
      --*) ;;
      -?*)
        case "$arg" in *[rR]*) recursive=1 ;; esac
        case "$arg" in *f*) force=1 ;; esac
        ;;
    esac
  done
  if [ "$recursive" -eq 1 ] && [ "$force" -eq 1 ]; then
    deny "recursive forced rm. Delete named files with 'rm <file>', or use 'rm -r <dir>' without -f after listing the directory. For anything larger, ask the user to run it."
  fi
}

check_push() {
  local dir=$1
  shift
  local positional=0 refspecs=0 tags_only=0 implicit=0 have_repo=0 dst arg
  local protected_msg="push to remote main/master. Push a feature branch ('git push -u origin <branch>') and open a pull request."
  local force_msg="forced git push. Use a normal 'git push' to a new feature branch, or ask the user to handle the rewrite."

  while [ $# -gt 0 ]; do
    arg=$1
    shift
    case "$arg" in
      --force | --force=* | --force-with-lease | --force-with-lease=* | --force-if-includes) deny "$force_msg" ;;
      --mirror | --all | --branches) deny "'git push $arg' includes main/master. Push one feature branch by name." ;;
      --tags) tags_only=1 ;;
      --repo=*) have_repo=1 ;;
      --repo) have_repo=1; [ $# -gt 0 ] && shift ;;
      --push-option | --receive-pack | --exec) [ $# -gt 0 ] && shift ;;
      --*) ;;
      -o) [ $# -gt 0 ] && shift ;;
      -o*) ;;
      -*f*) deny "$force_msg" ;;
      -*) ;;
      *)
        positional=$((positional + 1))
        if [ "$positional" -eq 1 ] && [ "$have_repo" -eq 0 ]; then
          continue # the remote name
        fi
        refspecs=$((refspecs + 1))
        case "$arg" in +*) deny "$force_msg" ;; esac
        dst=${arg##*:}
        dst=${dst#refs/heads/}
        dst=${dst#heads/}
        case "$(lower "$dst")" in
          main | master) deny "$protected_msg" ;;
          head | @) implicit=1 ;;
          "") [ "$arg" = ":" ] && deny "'git push $arg' can update main/master. Push one feature branch by name." ;;
          *\$* | *\**) deny "cannot tell which branch '$arg' pushes to. Name the feature branch literally." ;;
        esac
        ;;
    esac
  done

  if [ "$refspecs" -eq 0 ] && [ "$tags_only" -eq 0 ]; then
    implicit=1
  fi
  [ "$implicit" -eq 1 ] || return 0

  # The target depends on the checked-out branch.
  if [ "$BRANCH_UNSURE" -eq 1 ]; then
    deny "implicit push after cd/checkout/switch, so the target branch is unknown. Name it: 'git push origin <feature-branch>'."
  fi
  local branch upstream
  branch=$(git -C "$dir" symbolic-ref --short HEAD 2>/dev/null) ||
    deny "cannot determine the current branch. Name it: 'git push origin <feature-branch>'."
  upstream=$(git -C "$dir" rev-parse --abbrev-ref '@{upstream}' 2>/dev/null) || upstream=""
  case "$(lower "$branch")" in main | master) deny "$protected_msg" ;; esac
  case "$(lower "$upstream")" in */main | */master) deny "$protected_msg" ;; esac
}

check_git() {
  local dir=$CWD
  while [ $# -gt 0 ]; do
    case "$1" in
      -C)
        shift
        [ $# -gt 0 ] || return 0
        case "$1" in /*) dir=$1 ;; *) dir=$dir/$1 ;; esac
        shift
        ;;
      -c)
        shift
        [ $# -gt 0 ] || return 0
        case "$1" in alias.*) deny "inline git aliases hide the real command. Run the git command directly." ;; esac
        shift
        ;;
      --git-dir | --work-tree | --namespace) BRANCH_UNSURE=1; shift; [ $# -gt 0 ] && shift ;;
      -*) shift ;;
      *) break ;;
    esac
  done
  [ $# -gt 0 ] || return 0

  local sub=$1 arg
  shift
  case "$sub" in
    push) check_push "$dir" "$@" ;;
    checkout | switch) BRANCH_UNSURE=1 ;;
    show | cat-file | diff | blame)
      for arg in "$@"; do
        case "$arg" in -*) ;; *) check_secret_word "$arg" ;; esac
      done
      ;;
    grep) check_reader grep "$@" ;;
  esac
}

# check_removal KIND ARG...: every target of a Docker removal command must be a
# literal disposable name. IDs, variables, globs and substitutions do not match.
check_removal() {
  local kind=$1 pattern="$DISPOSABLE\$" arg names=0 options=1
  shift
  [ "$kind" = image ] && pattern="$DISPOSABLE(:[A-Za-z0-9_.-]+)?\$"
  local hint="Only names starting with smoke-, mock- or test- (or with '_') may be removed, written literally. Ask the user to remove anything else."

  [ "$VIA_XARGS" -eq 0 ] || deny "xargs adds $kind names that cannot be checked. $hint"
  for arg in "$@"; do
    if [ "$options" -eq 1 ]; then
      case "$arg" in
        --help) return 0 ;;
        --) options=0; continue ;;
        -*) continue ;;
      esac
    fi
    [[ "$arg" =~ $pattern ]] || deny "removing Docker $kind '$arg' is not allowed. $hint"
    names=$((names + 1))
  done
  [ "$names" -gt 0 ] || deny "cannot tell which Docker $kind would be removed. $hint"
}

# 'docker exec/run' and 'compose exec/run': find the command run in the
# container. Option parsing differs per subcommand, so look for the first word
# that names a command this hook has a rule for.
check_embedded() {
  local depth=$1
  shift
  while [ $# -gt 0 ]; do
    case "$(lower "${1##*/}")" in
      rm | sh | bash | zsh | dash | ash | ksh | eval | env | xargs | find | git | docker | docker-compose | \
        psql | dropdb | dropuser | mysql | aws | kubectl | terraform | helm | \
        prisma | npx | pnpm | pnpx | yarn | bunx | npm | bun | \
        cat | tac | less | more | head | tail | grep | egrep | fgrep | sed | awk | cut | strings | xxd | od | base64 | nl | cp)
        check_command "$depth" "$@"
        return 0
        ;;
    esac
    shift
  done
}

# Prisma commands that reset or overwrite the database, or bypass migrations.
# 'migrate deploy', 'migrate status', 'generate' and 'validate' stay allowed.
# Looks for 'prisma' among the words, so npx, pnpm exec, pnpm dlx and a direct
# call are all covered.
check_prisma() {
  local group="" arg a
  for arg in "$@"; do
    a=$(lower "$arg")
    if [ -z "$group" ]; then
      # Drop any path prefix and '@version' suffix (prisma@6, prisma@latest).
      a=${a##*/}
      [ "${a%%@*}" = prisma ] && group=-
      continue
    fi
    case "$a" in
      --force-reset | --accept-data-loss)
        deny "'prisma $a' can erase database data. Use 'prisma migrate deploy' and ask the user to reset the database."
        ;;
      -*) continue ;;
    esac
    case "$group:$a" in
      migrate:reset) deny "'prisma migrate reset' drops the database and all its data. Use 'prisma migrate deploy', or ask the user to reset it." ;;
      migrate:dev) deny "'prisma migrate dev' can reset the database when it drifts from the migrations. Write the migration SQL by hand and apply it with 'prisma migrate deploy', or ask the user to run it." ;;
      db:push) deny "'prisma db push' bypasses migrations and can drop data. Add a migration and apply it with 'prisma migrate deploy'." ;;
      db:execute) deny "'prisma db execute' runs raw SQL that cannot be checked. Ask the user to run it." ;;
      -:migrate | -:db) group=$a ;;
      migrate:* | db:*) group=skip ;;
    esac
  done
}

check_compose() {
  local depth=$1
  shift
  while [ $# -gt 0 ]; do
    case "$1" in
      -H | -H?* | --host | --host=*) deny "'-H/--host' targets another Docker daemon. Use the local daemon without it." ;;
      -c | --context | --context=*) deny "'--context' can target a remote daemon. Use the local daemon without it." ;;
      -f | --file | -p | --project-name | --profile | --env-file | --project-directory | --ansi | --parallel | --progress)
        shift
        [ $# -gt 0 ] && shift
        ;;
      -*) shift ;;
      *) break ;;
    esac
  done
  [ $# -gt 0 ] || return 0

  local sub=$1 arg
  shift
  case "$sub" in
    down)
      for arg in "$@"; do
        case "$arg" in
          --volumes | --volumes=*) ;;
          --*) continue ;;
          -*v*) ;;
          *) continue ;;
        esac
        deny "'compose down' with volume removal deletes database data. Run 'docker compose down' without -v/--volumes."
      done
      ;;
    exec | run) check_embedded "$depth" "$@" ;;
    cp) check_reader cp "$@" ;;
  esac
}

check_docker() {
  local depth=$1
  shift
  # The ambient variable matters as much as an inline assignment.
  check_docker_host "${DOCKER_HOST:-}"

  while [ $# -gt 0 ]; do
    case "$1" in
      -H | -H?* | --host | --host=*) deny "'docker -H/--host' targets another daemon. Use the local daemon without it." ;;
      -c | -c?* | --context | --context=*) deny "'docker --context' can target a remote daemon. Use the local daemon without it." ;;
      --config | -l | --log-level | --tlscacert | --tlscert | --tlskey)
        shift
        [ $# -gt 0 ] && shift
        ;;
      -*) shift ;;
      *) break ;;
    esac
  done
  [ $# -gt 0 ] || return 0

  local group=$1 sub arg
  shift
  sub=${1:-}
  case "$group" in
    compose) check_compose "$depth" "$@" ;;
    context)
      [ "$sub" = use ] && deny "'docker context use' can switch to a remote daemon. Stay on the current local context."
      ;;
    system)
      [ "$sub" = prune ] && deny "'docker system prune' removes resources from every project. Use 'docker compose down' for this stack."
      ;;
    rm) check_removal container "$@" ;;
    rmi) check_removal image "$@" ;;
    volume | network)
      case "$sub" in
        rm | remove) shift; check_removal "$group" "$@" ;;
        prune) deny "'docker $group prune' removes other projects' resources. Remove disposable ones by name with 'docker $group rm'." ;;
      esac
      ;;
    image | container)
      case "$sub" in
        rm | remove) shift; check_removal "$group" "$@"; return 0 ;;
      esac
      [ "$group:$sub" = container:prune ] &&
        deny "'docker container prune' removes other projects' containers. Remove disposable ones by name with 'docker rm'."
      if [ "$sub" = prune ]; then
        for arg in "$@"; do
          case "$arg" in
            --all | --all=* | --force | --force=*) ;;
            --*) continue ;;
            -*[af]*) ;;
            *) continue ;;
          esac
          deny "'docker $group prune' with -a/-f removes other projects' resources. Use 'docker compose down' for this stack."
        done
      fi
      case "$sub" in
        exec | run) shift; check_embedded "$depth" "$@" ;;
        cp) shift; check_reader cp "$@" ;;
      esac
      ;;
    exec | run) check_embedded "$depth" "$@" ;;
    cp) check_reader cp "$@" ;;
  esac
}

check_shell() {
  local depth=$1 shell=$2
  shift 2
  local has_c=0 arg
  while [ $# -gt 0 ]; do
    arg=$1
    case "$arg" in
      --version | --help) return 0 ;;
      --) shift; break ;;
      --*) shift ;;
      -o | +o | -O | +O) shift; [ $# -gt 0 ] && shift ;;
      -?*)
        case "$arg" in *c*) has_c=1 ;; esac
        case "$arg" in *s*) [ "$has_c" -eq 0 ] && break ;; esac
        shift
        ;;
      *) break ;;
    esac
  done

  if [ "$has_c" -eq 1 ]; then
    [ $# -gt 0 ] || deny "'$shell -c' without a command string cannot be checked."
    analyze "${1//$RS/$'\n'}" $((depth + 1))
    return 0
  fi
  case "${1:-}" in
    "" | - | -* | /dev/stdin | /dev/fd/* | \$\(\))
      deny "'$shell' reading commands from stdin or a substitution cannot be checked. Run the commands directly, or save them to a script and run '$shell <file>'."
      ;;
  esac
}

# --- dispatcher --------------------------------------------------------------

# check_command DEPTH WORD...
check_command() {
  local depth=$1
  shift
  local cmd word opt
  VIA_XARGS=0

  # Strip assignments, shell keywords and wrapper programs.
  while [ $# -gt 0 ]; do
    word=$1
    if [[ "$word" =~ ^[A-Za-z_][A-Za-z0-9_]*\+?= ]]; then
      check_assignment "$word"
      shift
      continue
    fi
    cmd=$(lower "${word##*/}")
    case "$cmd" in
      if | then | elif | else | while | until | do | '!' | '{' | '}' | coproc | nohup | setsid | noglob | nocorrect | builtin | unbuffer | chronic)
        shift
        ;;
      command)
        case "${2:-}" in -v | -V) return 0 ;; esac
        shift
        while [ $# -gt 0 ]; do case "$1" in -*) shift ;; *) break ;; esac; done
        ;;
      sudo | doas | env | nice | ionice | stdbuf | time | timeout | gtimeout | xargs | exec | caffeinate)
        shift
        [ "$cmd" = xargs ] && VIA_XARGS=1
        while [ $# -gt 0 ]; do
          opt=$1
          case "$cmd:$opt" in
            env:-S) shift; [ $# -gt 0 ] && analyze "${1//$RS/$'\n'}" $((depth + 1)); return 0 ;;
            sudo:-[ugCDhprtTU] | doas:-[uC] | env:-[uCP] | nice:-n | ionice:-[cnp] | stdbuf:-[ioe] | \
              timeout:-[sk] | gtimeout:-[sk] | xargs:-[InPLsEdaRJS] | exec:-a | time:-[of])
              shift
              [ $# -gt 0 ] && shift
              ;;
            *:-*) shift ;;
            *)
              # env and sudo accept NAME=value before the command.
              if [[ "$opt" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; then
                check_assignment "$opt"
                shift
              else
                break
              fi
              ;;
          esac
        done
        case "$cmd" in
          timeout | gtimeout) [ $# -gt 0 ] && shift ;; # the duration
        esac
        ;;
      *) break ;;
    esac
  done
  [ $# -gt 0 ] || return 0

  word=$1
  cmd=$(lower "${word##*/}")
  shift

  case "$cmd" in
    '[' | '[[') ;;
    *\$* | *\`* | *\?* | *\** | *\[* | *\{*,*\}*)
      deny "the command name is expanded by the shell ($word), so it cannot be checked. Write the command name literally."
      ;;
  esac

  local arg
  case "$cmd" in
    export | declare | typeset | local | readonly)
      for arg in "$@"; do
        [[ "$arg" =~ ^[A-Za-z_][A-Za-z0-9_]*\+?= ]] && check_assignment "$arg"
      done
      ;;
    cd | pushd | popd) BRANCH_UNSURE=1 ;;
    sh | bash | zsh | dash | ash | ksh | fish) check_shell "$depth" "$cmd" "$@" ;;
    eval | watch)
      while [ "$cmd" = watch ] && [ $# -gt 0 ]; do
        case "$1" in -n | -d) shift; [ $# -gt 0 ] && shift ;; -*) shift ;; *) break ;; esac
      done
      arg="$*"
      [ -n "$arg" ] && analyze "${arg//$RS/$'\n'}" $((depth + 1))
      ;;
    trap)
      [ "${1:-}" = -- ] && shift
      [ $# -gt 1 ] && analyze "${1//$RS/$'\n'}" $((depth + 1))
      ;;
    rm) check_rm "$@" ;;
    prisma | npx | pnpm | pnpx | yarn | bunx | npm | bun) check_prisma "$cmd" "$@" ;;
    git) check_git "$@" ;;
    docker) check_docker "$depth" "$@" ;;
    docker-compose) check_docker_host "${DOCKER_HOST:-}"; check_compose "$depth" "$@" ;;
    aws | kubectl | terraform | helm)
      deny "'$cmd' can touch remote or shared infrastructure. This project is local-only. Use Docker Compose locally, or ask the user to run it."
      ;;
    psql | pgcli | mysql | mariadb | sqlite3) SQL_CLIENT=1 ;;
    dropdb | dropuser) deny "'$cmd' runs SQL DROP. Inspect with read-only SQL and ask the user to drop objects." ;;
    find)
      local reads=0 names_secret=0 sub
      while [ $# -gt 0 ]; do
        case "$1" in
          -exec | -execdir | -ok | -okdir)
            shift
            sub=()
            while [ $# -gt 0 ] && [ "$1" != ';' ] && [ "$1" != '+' ]; do
              sub[${#sub[@]}]=$1
              shift
            done
            if [ "${#sub[@]}" -gt 0 ]; then
              check_command "$depth" "${sub[@]}"
              case "$(lower "${sub[0]##*/}")" in cat | less | more | head | tail | grep | sed | awk | strings | xxd | base64 | cp) reads=1 ;; esac
            fi
            ;;
          *) is_secret_ref "$1" && names_secret=1 ;;
        esac
        [ $# -gt 0 ] && shift
      done
      if [ "$reads" -eq 1 ] && [ "$names_secret" -eq 1 ]; then
        deny_secret_read "matched by find"
      fi
      ;;
    cat | tac | nl | less | more | most | head | tail | grep | egrep | fgrep | zgrep | rg | ag | ack | sed | awk | gawk | \
      cut | sort | uniq | comm | join | paste | diff | cmp | strings | xxd | od | hexdump | base64 | base32 | bat | \
      view | vim | vi | nvim | nano | emacs | open | code | source | . | jq | yq | column | fold | rev | fmt | pr | wc | \
      tee | dd | openssl | curl | wget | scp | rsync | cp | mv | ln | tar | zip | gzip)
      check_reader "$cmd" "$@"
      ;;
  esac
  return 0
}

# analyze COMMAND_STRING DEPTH
analyze() {
  local source=$1 depth=$2
  [ "$depth" -le "$MAX_DEPTH" ] || deny "shell wrappers are nested too deeply to check. Run the command directly."

  local lexed
  lexed=$(printf '%s' "$source" | LC_ALL=C awk -f "$HOOK_DIR/lib/lex.awk") ||
    deny "the command could not be parsed (unbalanced quotes, unterminated heredoc or escaped \$'...'). Rewrite it more simply."
  LEXED_ALL="$LEXED_ALL
$lexed"

  local line i word
  local words argv
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    words=()
    IFS=$US read -r -a words <<<"$line"

    # Separate redirections from the argument list.
    argv=()
    i=0
    while [ "$i" -lt "${#words[@]}" ]; do
      word=${words[$i]}
      case "$word" in
        "$OP<")
          i=$((i + 1))
          [ "$i" -lt "${#words[@]}" ] && check_secret_word "${words[$i]}"
          ;;
        "$OP"*) i=$((i + 1)) ;;
        *) argv[${#argv[@]}]=$word ;;
      esac
      i=$((i + 1))
    done

    if [ "${#argv[@]}" -gt 0 ]; then
      check_command "$depth" "${argv[@]}"
    fi
  done <<<"$lexed"
}

# --- main --------------------------------------------------------------------

command -v jq >/dev/null 2>&1 || deny "jq is not installed, so the command cannot be checked. Install jq (brew install jq)."
command -v awk >/dev/null 2>&1 || deny "awk is not available, so the command cannot be checked."

INPUT=$(cat) || deny "could not read the hook input."
COMMAND=$(printf '%s' "$INPUT" | jq -er '.tool_input.command | strings' 2>/dev/null) ||
  deny "could not parse the hook input (expected JSON with a string .tool_input.command)."
CWD=$(printf '%s' "$INPUT" | jq -r '.cwd // empty' 2>/dev/null) || CWD=""
CWD=${CWD:-${CLAUDE_PROJECT_DIR:-$PWD}}

case "$COMMAND" in
  *[$'\035\036\037']*) deny "the command contains control characters." ;;
esac

LEXED_ALL=""
analyze "$COMMAND" 0

# SQL can arrive through -c, a pipe or a heredoc, so once a SQL client is
# involved, search the whole command (as written and with quoting removed).
if [ "$SQL_CLIENT" -eq 1 ]; then
  if printf '%s\n%s\n' "$COMMAND" "$LEXED_ALL" | LC_ALL=C grep -Eiq '(^|[^A-Za-z0-9_])(drop|truncate)([^A-Za-z0-9_]|$)'; then
    deny "SQL DROP/TRUNCATE destroys data. Use read-only SQL (SELECT, \\d) and ask the user to run destructive statements."
  fi
fi

exit 0
