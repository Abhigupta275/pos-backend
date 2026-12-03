#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/lib/postgresql/12/bin:${HOME}/.local/bin:${PATH}"

PGDATA="${HOME}/pgdata"
PGLOG="${HOME}/pglogs/pg.log"
REDIS_DIR="${HOME}/redis-data"

mkdir -p "${HOME}/pglogs" "${REDIS_DIR}"

if ! pg_ctl -D "${PGDATA}" status >/dev/null 2>&1; then
  echo "Starting PostgreSQL on port 5435..."
  pg_ctl -D "${PGDATA}" -l "${PGLOG}" start
else
  echo "PostgreSQL already running"
fi

if ! redis-cli ping >/dev/null 2>&1; then
  echo "Starting Redis on port 6379..."
  redis-server --port 6379 --dir "${REDIS_DIR}" --daemonize yes
else
  echo "Redis already running"
fi

echo "Services ready."
