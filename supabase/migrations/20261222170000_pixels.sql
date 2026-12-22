-- Step 9: ad pixels (browser + server) and the funnel.

-- When a pay-on-delivery order counts as a Purchase for the ads. NULL until
-- the owner chooses in /admin/settings; until then no COD Purchase is sent.
insert into public.settings (key, value, description) values
  ('cod_purchase_event',    'null', 'Pay on delivery counts as a Purchase for ads: "created" (when placed) or "delivered" [owner to choose]'),
  ('meta_test_event_code',  'null', 'Meta Events Manager test code (only while testing; clear it after)'),
  ('tiktok_test_event_code','null', 'TikTok Events Manager test code (only while testing; clear it after)')
on conflict (key) do nothing;

-- Consent is always required before ad tracking (NDPA 2023); it is not a switch.
delete from public.feature_flags where key = 'consent_banner';

-- What the ad platforms need to match a server-side Purchase to the ad click.
-- Written only when the customer accepted ad cookies; kept 30 days; never
-- readable from the browser or by staff.
create table public.order_attribution (
  order_id uuid primary key references public.orders (id) on delete cascade,
  fbp text check (length(fbp) <= 200),
  fbc text check (length(fbc) <= 500),
  ttp text check (length(ttp) <= 200),
  ttclid text check (length(ttclid) <= 500),
  client_ip text check (length(client_ip) <= 64),
  user_agent text check (length(user_agent) <= 500),
  page_url text check (length(page_url) <= 500),
  created_at timestamptz not null default now()
);
alter table public.order_attribution enable row level security;
-- No policies: service role only.

-- Daily roll-up also purges attribution data older than 30 days.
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
  delete from public.order_attribution where created_at < now() - interval '30 days';
end;
$$;
revoke execute on function public.rollup_metrics(date) from public, anon, authenticated;

-- Funnel for the admin overview: distinct visitors per step over the last
-- p_days days (rolled-up days plus today's raw events).
create or replace function public.admin_funnel(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
begin
  if not public.is_staff() then
    raise exception 'LUMIE:not_allowed';
  end if;
  return (
    select coalesce(jsonb_object_agg(step, sessions), '{}'::jsonb)
    from (
      select step, sum(sessions)::integer as sessions from (
        select step, sessions from public.metrics_daily
         where day >= v_today - greatest(1, least(p_days, 90)) + 1 and day < v_today
        union all
        select step, count(distinct session_hash)::integer from public.metrics_events
         where created_at >= v_today
         group by step
      ) d group by step
    ) s
  );
end;
$$;
revoke execute on function public.admin_funnel(integer) from public, anon;
grant execute on function public.admin_funnel(integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lumie-rollup-metrics', '15 0 * * *', 'select public.rollup_metrics()');
  end if;
end;
$$;

-- Clearing a setting from the admin sends SQL NULL (the API can't send a
-- JSON null); store it as JSON null, which is how "not set" is kept.
create or replace function public.settings_null_value()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.value := coalesce(new.value, 'null'::jsonb);
  return new;
end;
$$;
create trigger settings_null_value before insert or update on public.settings
  for each row execute function public.settings_null_value();

-- Privacy policy: say exactly what the server-side events share. Replaces
-- only the original sentence, so an owner's own edits are left alone.
update public.pages
   set body = replace(body,
     'Advertising pixels load only after you agree in the consent banner. You can change your choice at any time from the link in the footer.',
     'Advertising pixels load only after you agree in the consent banner. You can change your choice at any time from the link in the footer.

If you agreed and then place an order, we also tell Meta and TikTok about the purchase from our server, so they can measure our adverts. We send the order value and products, your email address and phone number in scrambled (hashed) form, your IP address and browser type, and the ad cookies they set. We keep this ad-matching information for 30 days. If you said no, none of this is sent.')
 where slug = 'privacy';
