#!/usr/bin/env bash
# Prove a backup restores: load its business data (the public schema) into a
# database that already has Lumie's schema (a fresh local Supabase, where
# `npx supabase start` applies the migrations), and check orders and payments
# match the counts taken at backup time. The public tables are emptied first,
# so the result equals the backup. (Auth and Storage rows belong to
# Supabase's own services; a full restore into a new, empty project loads
# them too: docs/RUNBOOK.md, "Restore the database".)
#   scripts/backup/restore-check.sh <backup-dir> [target-db-url]
set -euo pipefail
DIR="$1"
TARGET="${2:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
PUBLIC_SQL="$(mktemp)"
trap 'rm -f "$PUBLIC_SQL"' EXIT

# Keep session settings, the public COPY blocks (up to their "\." line) and
# public sequence positions.
awk '
  /^COPY "?public"?\./ { copying = 1 }
  copying { print; if ($0 == "\\.") copying = 0; next }
  /^SET / { print; next }
  /setval\(.\"?public\"?\./ { print }
' "$DIR/data.sql" > "$PUBLIC_SQL"

tables=$(grep -oE '^COPY ("[^"]+"|[A-Za-z0-9_]+)\.("[^"]+"|[A-Za-z0-9_]+)' "$PUBLIC_SQL" | sed 's/^COPY //' | sort -u | paste -sd, -)
[ -n "$tables" ] || { echo "No public table data found in the backup"; exit 1; }
echo "Restoring $(echo "$tables" | tr ',' '\n' | wc -l) public tables"

psql "$TARGET" -v ON_ERROR_STOP=1 -q --single-transaction \
  -c "set session_replication_role = replica" \
  -c "truncate $tables cascade" \
  -f "$PUBLIC_SQL"

for t in orders payments; do
  restored=$(psql "$TARGET" -At -c "select count(*) from public.$t")
  expected=$(cat "$DIR/$t.count")
  echo "$t: backup $expected, restored $restored"
  [ "$restored" = "$expected" ] || { echo "Restore check FAILED for $t"; exit 1; }
done
echo "Restore check passed."
