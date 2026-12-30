-- Reverses 20261230100000_analytics.sql. Events recorded as step 'page' are
-- deleted so the old step check can come back.
drop function if exists public.admin_analytics(integer);
drop index if exists public.metrics_events_session_idx;
delete from public.metrics_events where step = 'page';
alter table public.metrics_events drop constraint if exists metrics_events_step_check;
alter table public.metrics_events
  drop column if exists source,
  drop column if exists campaign,
  drop column if exists device,
  drop column if exists product_slug,
  add constraint metrics_events_step_check check (step in ('home', 'product', 'cart', 'checkout', 'order'));
