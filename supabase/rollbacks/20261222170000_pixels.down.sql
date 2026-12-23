-- Reverses 20261222170000_pixels.sql. Deletes ad-matching data (it is only
-- kept 30 days anyway). Funnel events and settings rows are kept.
begin;
drop trigger if exists settings_null_value on public.settings;
drop function if exists public.settings_null_value();
drop function if exists public.admin_funnel(integer);
drop table if exists public.order_attribution;
delete from public.settings where key in ('cod_purchase_event', 'meta_test_event_code', 'tiktok_test_event_code');
insert into public.feature_flags (key, enabled, description)
values ('consent_banner', true, 'Ask for consent before loading ad pixels (NDPA 2023)')
on conflict (key) do nothing;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('lumie-rollup-metrics');
  end if;
end;
$$;
-- rollup_metrics keeps its newer body (it only adds a cleanup of the dropped
-- table, guarded below so it still runs).
create or replace function public.rollup_metrics(p_day date default (now() - interval '1 day')::date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.metrics_daily (day, step, sessions, events)
  select p_day, step, count(distinct session_hash), count(*)
    from public.metrics_events where created_at >= p_day and created_at < p_day + 1
   group by step
  on conflict (day, step) do update set sessions = excluded.sessions, events = excluded.events;
  delete from public.metrics_events where created_at < now() - interval '90 days';
  delete from public.rate_limits where window_start < now() - interval '1 day';
end;
$$;
revoke execute on function public.rollup_metrics(date) from public, anon, authenticated;
commit;
