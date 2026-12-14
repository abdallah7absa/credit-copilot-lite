#!/usr/bin/env bash
# One command for everything.
#   ./run.sh          install, set up, load the demo documents and start the app
#   ./run.sh check    lint, type check, tests and build (what CI runs)
#   ./run.sh eval     run the 15 evaluation cases
#   ./run.sh docker   build and start with Docker
set -euo pipefail
cd "$(dirname "$0")"

say() { printf '\n==> %s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

# Reads a value from .env without executing the file.
env_value() { sed -n "s/^$1=//p" .env | tail -n 1; }

require_node() {
  command -v node >/dev/null || fail "Node.js 24 or newer is required"
  local major
  major=$(node -p 'process.versions.node.split(".")[0]')
  [ "$major" -ge 24 ] || fail "Node.js 24 or newer is required, found $(node -v)"
}

install() {
  # Install again only when the lockfile is newer than what is installed.
  if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    say "Installing dependencies"
    npm ci --no-audit --no-fund
  fi
}

# Creates .env on the first run with a random secret and random demo passwords.
create_env() {
  [ -f .env ] && return 0
  say "Creating .env with a random secret and demo passwords"
  cp .env.example .env
  chmod 600 .env
  local secret
  secret=$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')
  sed -i.bak "s/^JWT_SECRET=$/JWT_SECRET=$secret/" .env
  for name in LOAN_OFFICER_PASSWORD CREDIT_OFFICER_PASSWORD SENIOR_OFFICER_PASSWORD; do
    local password
    password=$(node -e 'console.log(require("crypto").randomBytes(9).toString("base64url"))')
    sed -i.bak "s/^$name=$/$name=$password/" .env
  done
  rm -f .env.bak
}

# Without a key the app still runs, using the offline stand-in model.
choose_llm() {
  if [ "${LLM_PROVIDER:-$(env_value LLM_PROVIDER)}" != "fake" ] && [ -z "${GEMINI_API_KEY:-$(env_value GEMINI_API_KEY)}" ]; then
    say "No GEMINI_API_KEY in .env: running with the offline stand-in model (not a real LLM)."
    echo "    Get a free key at https://aistudio.google.com/apikey and add it to .env."
    export LLM_PROVIDER=fake RELEVANCE_THRESHOLD=0.15
  fi
}

case "${1:-start}" in
  start)
    require_node
    install
    create_env
    choose_llm
    say "Building"
    npm run build
    say "Setting up the database"
    npm run setup
    say "Loading demo accounts, policy documents and applications"
    npm run seed
    say "Demo accounts (passwords are in .env)"
    for pair in loan.officer:LOAN_OFFICER_PASSWORD credit.officer:CREDIT_OFFICER_PASSWORD senior.officer:SENIOR_OFFICER_PASSWORD; do
      echo "    ${pair%%:*}  /  $(env_value "${pair##*:}")"
    done
    port=${PORT:-$(env_value PORT)}
    say "Open http://localhost:${port:-3000}   API docs: http://localhost:${port:-3000}/api/docs"
    exec npm run start
    ;;
  check)
    require_node
    install
    say "Lint"
    npm run lint
    say "Type check"
    npm run typecheck
    say "Tests"
    npm test
    say "Build"
    npm run build
    ;;
  eval)
    require_node
    install
    create_env
    choose_llm
    npm run build
    npm run evaluate
    ;;
  docker)
    command -v docker >/dev/null || fail "Docker is not installed"
    command -v node >/dev/null || [ -f .env ] || fail "Create .env from .env.example first"
    create_env
    [ -n "$(env_value GEMINI_API_KEY)" ] || [ "$(env_value LLM_PROVIDER)" = "fake" ] ||
      fail "Add GEMINI_API_KEY to .env, or set LLM_PROVIDER=fake and RELEVANCE_THRESHOLD=0.15"
    docker compose up --build -d
    docker compose exec app npm run seed
    say "Open http://localhost:3000"
    ;;
  *)
    fail "Unknown command: $1 (use start, check, eval or docker)"
    ;;
esac
