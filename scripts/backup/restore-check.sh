#!/usr/bin/env bash
# Restore a backup's data into a database that already has Lumie's schema
# (a fresh local Supabase: `npx supabase start` applies the migrations), and
# check orders and payments match. Every table in the backup is emptied first,
# so the result equals the backup.
#   scripts/backup/restore-check.sh <backup-dir> [target-db-url]
set -euo pipefail
DIR="$1"
TARGET="${2:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
tables=$(grep -oE '^COPY "?[A-Za-z_]+"?\."?[A-Za-z_]+"?' "$DIR/data.sql" | sed 's/^COPY //' | sort -u | paste -sd, -)
[ -n "$tables" ] || { echo "No table data found in the backup"; exit 1; }
psql "$TARGET" -v ON_ERROR_STOP=1 -q --single-transaction \
  -c "set session_replication_role = replica" \
  -c "truncate $tables cascade" \
  -f "$DIR/data.sql"
for t in orders payments; do
  restored=$(psql "$TARGET" -At -c "select count(*) from public.$t")
  expected=$(cat "$DIR/$t.count")
  echo "$t: backup $expected, restored $restored"
  [ "$restored" = "$expected" ] || { echo "Restore check FAILED for $t"; exit 1; }
done
echo "Restore check passed."
