-- Operations: background job queue with retries and a dead-letter table,
-- email log, Postgres rate limiter, funnel metrics, and Realtime publication.

-- ---------------------------------------------------------------------------
-- Job queue
-- ---------------------------------------------------------------------------
create table public.jobs (
  id bigint generated always as identity primary key,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  status text not null default 'queued' check (status in ('queued', 'running', 'done')),
  attempts integer not null default 0,
  max_attempts integer not null default 8,
  run_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_ready_idx on public.jobs (run_at) where status = 'queued';
create index jobs_running_idx on public.jobs (locked_until) where status = 'running';

create table public.dead_letter_jobs (
  id bigint primary key,
  type text not null,
  payload jsonb not null,
  attempts integer not null,
  last_error text,
  created_at timestamptz not null,
  failed_at timestamptz not null default now()
);

create or replace function public.enqueue_job(
  p_type text, p_payload jsonb default '{}'::jsonb, p_dedupe_key text default null,
  p_run_at timestamptz default now()
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.jobs (type, payload, dedupe_key, run_at)
  values (p_type, p_payload, p_dedupe_key, p_run_at)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- Workers claim a bounded batch with SKIP LOCKED; a lease lets a crashed
-- worker's jobs be picked up again once it expires.
create or replace function public.claim_jobs(p_batch integer default 10, p_lease_seconds integer default 120)
returns setof public.jobs
language sql
security definer
set search_path = ''
as $$
  update public.jobs j
     set status = 'running',
         attempts = j.attempts + 1,
         locked_until = now() + make_interval(secs => p_lease_seconds)
   where j.id in (
     select id from public.jobs
      where (status = 'queued' and run_at <= now())
         or (status = 'running' and locked_until < now())
      order by run_at
      limit least(greatest(p_batch, 1), 50)
      for update skip locked
   )
  returning j.*;
$$;

create or replace function public.complete_job(p_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.jobs set status = 'done', finished_at = now(), locked_until = null, last_error = null
   where id = p_id;
$$;

-- Exponential backoff with jitter; after max_attempts the job moves to the
-- dead-letter table, where the owner can retry or discard it.
create or replace function public.fail_job(p_id bigint, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs;
begin
  select * into v_job from public.jobs where id = p_id for update;
  if not found then
    return;
  end if;
  if v_job.attempts >= v_job.max_attempts then
    insert into public.dead_letter_jobs (id, type, payload, attempts, last_error, created_at)
    values (v_job.id, v_job.type, v_job.payload, v_job.attempts, left(p_error, 2000), v_job.created_at)
    on conflict (id) do update set attempts = excluded.attempts, last_error = excluded.last_error, failed_at = now();
    delete from public.jobs where id = p_id;
  else
    update public.jobs
       set status = 'queued',
           locked_until = null,
           last_error = left(p_error, 2000),
           run_at = now() + make_interval(
             secs => least(3600, power(2, v_job.attempts) * 15) * (0.5 + random())
           )
     where id = p_id;
  end if;
end;
$$;

create or replace function public.retry_dead_letter_job(p_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dead public.dead_letter_jobs;
  v_id bigint;
begin
  delete from public.dead_letter_jobs where id = p_id returning * into v_dead;
  if not found then
    raise exception 'LUMIE:job_not_found';
  end if;
  insert into public.jobs (type, payload) values (v_dead.type, v_dead.payload) returning id into v_id;
  return v_id;
end;
$$;

-- Outbox: every domain event becomes a dispatch job in the same transaction,
-- so an event is never lost and never processed twice (dedupe key).
create or replace function public.queue_domain_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.enqueue_job('domain_event', jsonb_build_object('event_id', new.id, 'type', new.type),
                             'domain_event:' || new.id);
  return new;
end;
$$;
create trigger domain_events_queue after insert on public.domain_events
  for each row execute function public.queue_domain_event();

-- ---------------------------------------------------------------------------
-- Email log (every send attempt and Resend delivery webhook)
-- ---------------------------------------------------------------------------
create table public.email_log (
  id bigint generated always as identity primary key,
  template text not null,
  to_address text not null,
  order_id uuid references public.orders (id),
  status text not null check (status in ('queued', 'sent', 'failed', 'delivered', 'bounced', 'complained')),
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index email_log_order_idx on public.email_log (order_id);
create index email_log_provider_idx on public.email_log (provider_id);
create index email_log_created_idx on public.email_log (created_at desc);
create trigger email_log_touch before update on public.email_log
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window, Postgres-backed; no extra service needed)
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

create or replace function public.rate_limit_hit(p_bucket text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.rate_limits (bucket, window_start, hits)
  values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  allowed := v_hits <= p_limit;
  retry_after_seconds := case when allowed then 0
    else ceil(extract(epoch from (v_window + make_interval(secs => p_window_seconds) - now())))::integer end;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- Funnel metrics (no personal data: hashed session id only). Raw events are
-- rolled up daily and deleted after 90 days instead of partitioning; see
-- docs/ENGINEERING.md item 31.
-- ---------------------------------------------------------------------------
create table public.metrics_events (
  id bigint generated always as identity primary key,
  step text not null check (step in ('home', 'product', 'cart', 'checkout', 'order')),
  session_hash text not null check (length(session_hash) between 16 and 128),
  path text,
  created_at timestamptz not null default now()
);
create index metrics_events_created_idx on public.metrics_events (created_at);

create table public.metrics_daily (
  day date not null,
  step text not null,
  sessions integer not null,
  events integer not null,
  primary key (day, step)
);

create or replace function public.rollup_metrics(p_day date default (now() - interval '1 day')::date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.metrics_daily (day, step, sessions, events)
  select p_day, step, count(distinct session_hash), count(*)
    from public.metrics_events
   where created_at >= p_day and created_at < p_day + 1
   group by step
  on conflict (day, step) do update set sessions = excluded.sessions, events = excluded.events;
  delete from public.metrics_events where created_at < now() - interval '90 days';
  delete from public.rate_limits where window_start < now() - interval '1 day';
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS: owner can see the system tables in the admin; everything else goes
-- through the service role.
-- ---------------------------------------------------------------------------
alter table public.jobs enable row level security;
alter table public.dead_letter_jobs enable row level security;
alter table public.email_log enable row level security;
alter table public.rate_limits enable row level security;
alter table public.metrics_events enable row level security;
alter table public.metrics_daily enable row level security;

create policy "Owner reads jobs" on public.jobs for select to authenticated using (public.is_owner());
create policy "Owner reads dead-letter jobs" on public.dead_letter_jobs for select to authenticated using (public.is_owner());
create policy "Admins read the email log" on public.email_log for select to authenticated using (public.is_staff());
create policy "Admins read funnel metrics" on public.metrics_daily for select to authenticated using (public.is_staff());

revoke execute on function public.enqueue_job(text, jsonb, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.claim_jobs(integer, integer) from public, anon, authenticated;
revoke execute on function public.complete_job(bigint) from public, anon, authenticated;
revoke execute on function public.fail_job(bigint, text) from public, anon, authenticated;
revoke execute on function public.retry_dead_letter_job(bigint) from public, anon, authenticated;
revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.rollup_metrics(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: live admin updates for new orders, payments and messages.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.payments, public.contact_messages,
      public.reconciliation_flags;
  end if;
end;
$$;
