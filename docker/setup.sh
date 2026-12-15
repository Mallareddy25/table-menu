#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
if [[ ! -e .env.docker ]]; then
  set -C
  root=$(openssl rand -hex 32)
  app=$(openssl rand -hex 32)
  printf 'MYSQL_ROOT_PASSWORD=%s\nDB_PASSWORD=%s\n' "$root" "$app" > .env.docker
fi
docker compose --env-file .env.docker -f compose.yaml -f docker/local.yaml up --build --wait
