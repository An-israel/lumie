-- Step 7: emails.

-- One log row per email we intend to send. The dedupe key (template + the
-- event that caused it) makes a retried job or a replayed event send at most
-- once; Resend also receives it as its Idempotency-Key.
alter table public.email_log
  add column dedupe_key text unique,
  add column subject text,
  add column attempts integer not null default 0;
alter table public.email_log drop constraint email_log_status_check;
alter table public.email_log add constraint email_log_status_check
  check (status in ('queued', 'sent', 'failed', 'skipped', 'delivered', 'bounced', 'complained', 'delayed'));

-- Addresses that bounced hard or complained are never emailed again
-- (protects the sending domain's reputation).
create table public.email_suppressions (
  email text primary key check (email = lower(email)),
  reason text not null check (reason in ('bounced', 'complained', 'manual')),
  created_at timestamptz not null default now()
);
alter table public.email_suppressions enable row level security;
create policy "staff read suppressions" on public.email_suppressions for select to authenticated using (public.is_staff());
create policy "owner manages suppressions" on public.email_suppressions for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- Where owner alerts go (new order, low stock, contact form, payment problems).
insert into public.settings (key, value, description) values
  ('owner_alert_email', 'null', 'Owner alerts go here: new orders, low stock, contact messages, payment problems [TO CONFIRM]')
on conflict (key) do nothing;

-- Low stock: when available stock (on hand minus reserved) drops to or below
-- the product's threshold, queue one alert. It re-arms once stock is back
-- above the threshold.
alter table public.products add column low_stock_alerted_at timestamptz;

create or replace function public.check_low_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_available integer := new.stock_on_hand - new.stock_reserved;
begin
  if new.low_stock_threshold is null or not new.is_active then
    return new;
  end if;
  if v_available <= new.low_stock_threshold and new.low_stock_alerted_at is null
     and (old.stock_on_hand - old.stock_reserved) > new.low_stock_threshold then
    new.low_stock_alerted_at := now();
    insert into public.domain_events (type, order_id, payload)
    values ('stock.low', null, jsonb_build_object('product_id', new.id, 'name', new.name,
            'available', v_available, 'threshold', new.low_stock_threshold));
  elsif v_available > new.low_stock_threshold and new.low_stock_alerted_at is not null then
    new.low_stock_alerted_at := null;
  end if;
  return new;
end;
$$;
create trigger products_low_stock before update of stock_on_hand, stock_reserved on public.products
  for each row execute function public.check_low_stock();

-- Run the background worker every minute from inside the database
-- (Vercel's free plan only allows daily cron jobs). It calls
-- <site>/api/cron/jobs with the CRON_SECRET, both read from Supabase Vault at
-- run time; until the owner stores them (see README), the call is skipped.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('lumie-run-jobs', '* * * * *', $job$
      select net.http_get(
        url := s.url || '/api/cron/jobs',
        headers := jsonb_build_object('Authorization', 'Bearer ' || s.secret),
        timeout_milliseconds := 55000
      )
      from (
        select
          (select decrypted_secret from vault.decrypted_secrets where name = 'lumie_site_url') as url,
          (select decrypted_secret from vault.decrypted_secrets where name = 'lumie_cron_secret') as secret
      ) s
      where s.url is not null and s.secret is not null
    $job$);
  end if;
end;
$$;
