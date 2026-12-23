-- Step 10: hardening.

-- ---------------------------------------------------------------------------
-- Distributed lock for scheduled tasks (item 38). A lease row, not an
-- advisory lock: each API call is its own transaction, so a session lock
-- would be released at once. A lease survives the call and expires on its
-- own if the task crashes.
-- ---------------------------------------------------------------------------
create table public.cron_leases (
  name text primary key check (name ~ '^[a-z0-9_:-]{1,60}$'),
  locked_until timestamptz not null,
  last_started_at timestamptz not null default now()
);
alter table public.cron_leases enable row level security;

create or replace function public.claim_cron(p_name text, p_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed text;
begin
  insert into public.cron_leases as l (name, locked_until, last_started_at)
  values (p_name, now() + make_interval(secs => greatest(10, least(p_seconds, 3600))), now())
  on conflict (name) do update
    set locked_until = excluded.locked_until, last_started_at = now()
    where l.locked_until <= now()
  returning name into v_claimed;
  return v_claimed is not null;
end;
$$;

create or replace function public.release_cron(p_name text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.cron_leases set locked_until = now() where name = p_name;
$$;
revoke execute on function public.claim_cron(text, integer), public.release_cron(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- System health for alerts (item 62) and the admin system page.
-- ---------------------------------------------------------------------------
create or replace function public.system_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'dead_letter', (select count(*) from public.dead_letter_jobs),
    'queue_stuck', (select count(*) from public.jobs
                     where status = 'queued' and run_at < now() - interval '15 minutes'),
    'email_failures_1h', (select count(*) from public.email_log
                           where status in ('failed', 'bounced', 'complained') and updated_at > now() - interval '1 hour'),
    'open_flags', (select count(*) from public.reconciliation_flags where resolved_at is null),
    'last_reconcile', (select last_started_at from public.cron_leases where name = 'reconcile-payments')
  );
$$;
revoke execute on function public.system_health() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Schema version for the admin Settings page (item 82).
-- ---------------------------------------------------------------------------
create or replace function public.admin_schema_version()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not public.is_owner() then
    raise exception 'LUMIE:not_allowed';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is null then
    return jsonb_build_object('version', null, 'count', 0);
  end if;
  execute 'select jsonb_build_object(''version'', max(version), ''count'', count(*)) from supabase_migrations.schema_migrations' into v;
  return v;
end;
$$;
revoke execute on function public.admin_schema_version() from public, anon;
grant execute on function public.admin_schema_version() to authenticated;

-- ---------------------------------------------------------------------------
-- Orphaned uploads (items 18 and 21): files in the media bucket older than
-- two days that no product, setting or page refers to. The server deletes
-- them through the Storage API (never by deleting rows here).
-- ---------------------------------------------------------------------------
create or replace function public.orphaned_media(p_limit integer default 100)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  with refs as (
    select string_agg(t, ' ') as all_text from (
      select array_to_string(images, ' ') as t from public.products
      union all select value::text from public.settings
      union all select body from public.pages
    ) r
  )
  select o.name
    from storage.objects o, refs
   where o.bucket_id = 'media'
     and o.created_at < now() - interval '2 days'
     and position(o.name in coalesce(refs.all_text, '')) = 0
   order by o.created_at
   limit greatest(1, least(p_limit, 500));
$$;
revoke execute on function public.orphaned_media(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin order search ("contains" on number, name, phone) without scanning
-- every order (item 26: measured 21 ms at 20k orders with a full scan).
-- ---------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create index if not exists orders_number_trgm_idx on public.orders using gin (number extensions.gin_trgm_ops);
create index if not exists orders_name_trgm_idx on public.orders using gin (customer_name extensions.gin_trgm_ops);
create index if not exists orders_phone_trgm_idx on public.orders using gin (phone extensions.gin_trgm_ops);
