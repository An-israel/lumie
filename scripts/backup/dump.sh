#!/usr/bin/env bash
# Dump a Supabase database (roles, schema, data) and its stored-file list.
#   scripts/backup/dump.sh <db-url> <out-dir>
set -euo pipefail
DB_URL="$1"
OUT="$2"
mkdir -p "$OUT"
npx supabase db dump --remote="$DB_URL" -f "$OUT/roles.sql" --role-only
npx supabase db dump --remote="$DB_URL" -f "$OUT/schema.sql"
npx supabase db dump --remote="$DB_URL" -f "$OUT/data.sql" --use-copy --data-only
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -c "\copy (select bucket_id, name, created_at, metadata->>'size' as size from storage.objects order by bucket_id, name) to '$OUT/storage-files.csv' csv header"
psql "$DB_URL" -At -c "select count(*) from public.orders" > "$OUT/orders.count"
psql "$DB_URL" -At -c "select count(*) from public.payments" > "$OUT/payments.count"
echo "Backup written:"
ls -l "$OUT" | awk 'NR>1 {print "  " $5 " bytes  " $9}'
