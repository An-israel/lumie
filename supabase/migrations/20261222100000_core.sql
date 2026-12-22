-- Core: roles, profiles, settings, feature flags, audit log and shared triggers.
-- Conventions used across all migrations:
--   * every amount is an integer in kobo (₦1 = 100 kobo)
--   * timestamps come from the database clock (now()), never from the client
--   * editable records carry a `version` column for optimistic locking
--   * RLS is enabled on every table; the server uses the service role for writes
--     that need business rules, and those go through SECURITY DEFINER functions

create type public.app_role as enum ('owner', 'staff');

-- ---------------------------------------------------------------------------
-- Profiles (admin users only; there are no customer accounts)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role public.app_role not null default 'staff',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Role helpers. SECURITY DEFINER so policies can call them without recursion.
create or replace function public.is_owner(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = 'owner' and p.is_active
  );
$$;

create or replace function public.is_staff(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.is_active
  );
$$;

-- The acting admin for audit purposes: the signed-in user, or the actor the
-- server sets with `select set_config('lumie.actor_id', <uuid>, true)` when it
-- calls a function with the service role.
create or replace function public.current_actor()
returns uuid
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.uid(), nullif(current_setting('lumie.actor_id', true), '')::uuid);
$$;

-- ---------------------------------------------------------------------------
-- Shared triggers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Optimistic locking: callers update with `where version = <expected>`; this
-- trigger bumps the version so a second writer with the old version matches
-- zero rows and the app shows "Someone else edited this. Reload."
create or replace function public.bump_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Audit log (owner can read; written only by triggers and functions)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,           -- insert | update | delete | <domain action>
  entity text not null,           -- table or domain name
  entity_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_created_at_idx on public.audit_log (created_at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);

create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_id text;
begin
  row_id := coalesce(
    (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
    (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'key'
  );
  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values (
    public.current_actor(),
    lower(tg_op),
    tg_table_name,
    row_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function public.audit_row();

-- A deactivated or demoted owner must never leave the store with no owner.
create or replace function public.protect_last_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active) then
    perform 1 from public.profiles
      where role = 'owner' and is_active and id <> old.id
      for update;
    if not found then
      raise exception 'LUMIE:last_owner' using hint = 'Add another owner before removing this one.';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger profiles_last_owner before update or delete on public.profiles
  for each row execute function public.protect_last_owner();

-- ---------------------------------------------------------------------------
-- Settings (key/value) and feature flags
-- ---------------------------------------------------------------------------
create table public.settings (
  key text primary key,
  value jsonb not null,
  description text,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create trigger settings_touch before update on public.settings
  for each row execute function public.touch_updated_at();
create trigger settings_version before update on public.settings
  for each row execute function public.bump_version();
create trigger settings_audit after insert or update or delete on public.settings
  for each row execute function public.audit_row();

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text,
  updated_at timestamptz not null default now()
);
create trigger feature_flags_touch before update on public.feature_flags
  for each row execute function public.touch_updated_at();
create trigger feature_flags_audit after insert or update or delete on public.feature_flags
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.audit_log enable row level security;
alter table public.settings enable row level security;
alter table public.feature_flags enable row level security;

create policy "Admins read their own profile" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "Owner reads all profiles" on public.profiles
  for select to authenticated using (public.is_owner());
create policy "Owner manages profiles" on public.profiles
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

create policy "Owner reads the audit log" on public.audit_log
  for select to authenticated using (public.is_owner());

create policy "Admins read settings" on public.settings
  for select to authenticated using (public.is_staff());
create policy "Owner updates settings" on public.settings
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

create policy "Admins read feature flags" on public.feature_flags
  for select to authenticated using (public.is_staff());
create policy "Owner updates feature flags" on public.feature_flags
  for update to authenticated using (public.is_owner()) with check (public.is_owner());
