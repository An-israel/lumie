-- Reverses 20261222180000_hardening.sql. Safe: only removes helpers.
-- After running: delete the row from supabase_migrations.schema_migrations
-- (see supabase/rollbacks/README.md) and redeploy the previous app version.
begin;
drop index if exists public.orders_number_trgm_idx;
drop index if exists public.orders_name_trgm_idx;
drop index if exists public.orders_phone_trgm_idx;
drop function if exists public.orphaned_media(integer);
drop function if exists public.admin_schema_version();
drop function if exists public.system_health();
drop function if exists public.release_cron(text);
drop function if exists public.claim_cron(text, integer);
drop table if exists public.cron_leases;
commit;
