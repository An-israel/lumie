-- Analytics page (2026-12-30).
-- The funnel beacon now also records, per browser tab: where the visitor came
-- from (a fixed list such as tiktok/instagram/whatsapp, from utm_source, ad
-- click ids or the referring site), the utm_campaign, the device type and the
-- product viewed. Still no personal data: no IP, no user agent, no cookies.
-- Other pages (shop, FAQ...) are counted as step 'page' so the visitor total
-- includes people who never open the home page.

alter table public.metrics_events drop constraint if exists metrics_events_step_check;
alter table public.metrics_events
  add constraint metrics_events_step_check check (step in ('home', 'page', 'product', 'cart', 'checkout', 'order')),
  add column source text check (source in ('tiktok', 'instagram', 'facebook', 'whatsapp', 'google', 'x', 'youtube', 'email', 'other', 'direct')),
  add column campaign text check (length(campaign) <= 80),
  add column device text check (device in ('mobile', 'tablet', 'desktop')),
  add column product_slug text check (length(product_slug) <= 200);
create index metrics_events_session_idx on public.metrics_events (session_hash, id);

-- Everything the analytics page shows, for the last p_days days (Lagos time),
-- plus the same totals for the period before it. Raw events are kept for 90
-- days, so the longest range is 90 days.
create or replace function public.admin_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 90));
  v_today date := (now() at time zone 'Africa/Lagos')::date;
  v_from timestamptz := ((v_today - (v_days - 1))::timestamp at time zone 'Africa/Lagos');
  v_prev timestamptz := ((v_today - (2 * v_days - 1))::timestamp at time zone 'Africa/Lagos');
  v_result jsonb;
begin
  if not public.is_staff() then
    raise exception 'LUMIE:not_allowed';
  end if;

  with ev as (
    select * from public.metrics_events where created_at >= v_prev
  ),
  sess as (
    -- One row per visitor (browser tab) in the current period, with the source,
    -- campaign and device of their first event.
    select distinct on (session_hash) session_hash, coalesce(source, 'direct') as source, campaign, device
      from ev where created_at >= v_from
     order by session_hash, id
  ),
  converted as (
    select distinct session_hash from ev where created_at >= v_from and step = 'order'
  ),
  paid as (
    select o.id, o.total_kobo, o.area_id, coalesce(o.paid_at, o.created_at) as at
      from public.orders o
     where o.payment_status in ('paid', 'cod_collected')
       and coalesce(o.paid_at, o.created_at) >= v_prev
  ),
  days as (
    select d::date as day from generate_series(v_today - (v_days - 1), v_today, interval '1 day') d
  )
  select jsonb_build_object(
    'days', v_days,
    'totals', jsonb_build_object(
      'visitors', (select count(distinct session_hash) from ev where created_at >= v_from),
      'paid_orders', (select count(*) from paid where at >= v_from),
      'revenue_kobo', (select coalesce(sum(total_kobo), 0) from paid where at >= v_from),
      'unpaid_orders', (select count(*) from public.orders where payment_method = 'paystack'
                          and payment_status in ('awaiting_payment', 'failed', 'expired') and created_at >= v_from),
      'unpaid_kobo', (select coalesce(sum(total_kobo), 0) from public.orders where payment_method = 'paystack'
                          and payment_status in ('awaiting_payment', 'failed', 'expired') and created_at >= v_from),
      'refunded_orders', (select count(*) from public.orders where payment_status = 'refunded' and created_at >= v_from)
    ),
    'previous', jsonb_build_object(
      'visitors', (select count(distinct session_hash) from ev where created_at < v_from),
      'paid_orders', (select count(*) from paid where at < v_from),
      'revenue_kobo', (select coalesce(sum(total_kobo), 0) from paid where at < v_from)
    ),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day,
        'visitors', (select count(distinct session_hash) from ev
                      where (created_at at time zone 'Africa/Lagos')::date = d.day),
        'orders', (select count(*) from paid where (at at time zone 'Africa/Lagos')::date = d.day),
        'revenue_kobo', (select coalesce(sum(total_kobo), 0) from paid where (at at time zone 'Africa/Lagos')::date = d.day)
      ) order by d.day), '[]'::jsonb) from days d
    ),
    'funnel', (
      select coalesce(jsonb_object_agg(step, n), '{}'::jsonb) from (
        select step, count(distinct session_hash) as n from ev where created_at >= v_from group by step
      ) f
    ),
    'sources', (
      select coalesce(jsonb_agg(jsonb_build_object('source', source, 'visitors', visitors, 'orders', orders)
                                order by visitors desc), '[]'::jsonb)
        from (select s.source, count(*) as visitors, count(c.session_hash) as orders
                from sess s left join converted c using (session_hash) group by s.source) x
    ),
    'campaigns', (
      select coalesce(jsonb_agg(jsonb_build_object('campaign', campaign, 'source', source, 'visitors', visitors, 'orders', orders)
                                order by visitors desc), '[]'::jsonb)
        from (select s.campaign, min(s.source) as source, count(*) as visitors, count(c.session_hash) as orders
                from sess s left join converted c using (session_hash)
               where s.campaign is not null group by s.campaign order by count(*) desc limit 15) x
    ),
    'devices', (
      select coalesce(jsonb_agg(jsonb_build_object('device', device, 'visitors', visitors, 'orders', orders)
                                order by visitors desc), '[]'::jsonb)
        from (select coalesce(s.device, 'unknown') as device, count(*) as visitors, count(c.session_hash) as orders
                from sess s left join converted c using (session_hash) group by 1) x
    ),
    'products_viewed', (
      select coalesce(jsonb_agg(jsonb_build_object('slug', v.product_slug, 'name', coalesce(p.name, v.product_slug), 'visitors', v.visitors)
                                order by v.visitors desc), '[]'::jsonb)
        from (select product_slug, count(distinct session_hash) as visitors from ev
               where created_at >= v_from and step = 'product' and product_slug is not null
               group by product_slug order by 2 desc limit 15) v
        left join public.products p on p.slug = v.product_slug
    ),
    'products_sold', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'quantity', quantity, 'revenue_kobo', revenue_kobo)
                                order by revenue_kobo desc), '[]'::jsonb)
        from (select i.name_snapshot as name, sum(i.quantity) as quantity, sum(i.quantity * i.unit_price_kobo) as revenue_kobo
                from public.order_items i join paid on paid.id = i.order_id
               where paid.at >= v_from group by i.name_snapshot order by 3 desc limit 15) x
    ),
    'areas', (
      select coalesce(jsonb_agg(jsonb_build_object('area', area, 'orders', orders, 'revenue_kobo', revenue_kobo)
                                order by orders desc), '[]'::jsonb)
        from (select coalesce(a.name, 'Other') as area, count(*) as orders, sum(paid.total_kobo) as revenue_kobo
                from paid left join public.delivery_areas a on a.id = paid.area_id
               where paid.at >= v_from group by 1 order by 2 desc limit 15) x
    )
  ) into v_result;
  return v_result;
end;
$$;
revoke execute on function public.admin_analytics(integer) from public, anon;
grant execute on function public.admin_analytics(integer) to authenticated;
