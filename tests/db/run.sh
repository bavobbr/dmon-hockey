#!/usr/bin/env bash
# Run the SQL tests in a throwaway Postgres container without network access.
# Usage: tests/db/run.sh [test-name ...]   (default: every test)
set -euo pipefail
cd "$(dirname "$0")/../.."
name="dmon-dbtest-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$name" --network none -e POSTGRES_HOST_AUTH_METHOD=trust \
  -v "$PWD:/repo:ro" postgres:17-alpine -c fsync=off >/dev/null
psql() { docker exec -i -w /repo/tests/db "$name" psql -h 127.0.0.1 -U postgres -qAt -v ON_ERROR_STOP=1 "$@"; }
for _ in $(seq 60); do psql -c 'select 1' >/dev/null 2>&1 && break; sleep 0.5; done

psql -c 'CREATE DATABASE base'
psql -d base -f stub.sql
# The cron migration needs pg_cron and Vault; the raw-data drop has its own test.
for m in supabase/migrations/2026122510[1-9]*.sql; do
  [ -e "$m" ] && psql -d base -f "/repo/$m"
done

tests=("$@")
[ ${#tests[@]} -gt 0 ] || for f in tests/db/*.sql; do
  t=$(basename "$f" .sql); [ "$t" = stub ] || tests+=("$t")
done
for t in "${tests[@]}"; do psql -c "CREATE DATABASE t_$t TEMPLATE base"; done

pids=(); failed=0
for t in "${tests[@]}"; do
  ( if out=$(psql -d "t_$t" -f "$t.sql" 2>&1 >/dev/null); then echo "ok   $t"; else echo "FAIL $t: $out"; exit 1; fi ) &
  pids+=($!)
done
for p in "${pids[@]}"; do wait "$p" || failed=$((failed + 1)); done
echo "$((${#tests[@]} - failed)) passed, $failed failed"
[ "$failed" -eq 0 ]
