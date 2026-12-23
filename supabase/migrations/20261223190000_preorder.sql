-- Pre-order until launch (owner, 2026-12-23).
--   * settings.launch_at: the launch moment. Until then every order is a
--     pre-order: paid online only (no pay on delivery, no unlisted areas) and
--     delivered from the launch date, which is stored on the order.
--   * products.launch_price_kobo: the price from launch day. The site shows it
--     crossed out next to today's pre-order price. At launch, apply_launch()
--     makes it the real price and clears launch_at, so the discount shown
--     before launch is true. pg_cron runs it every minute.
--   * Only the owner can set launch prices (same guard as prices).

alter table public.products add column launch_price_kobo integer check (launch_price_kobo > 0);
alter table public.orders add column delivery_from date;

insert into public.settings (key, value, description) values
  ('launch_at', '"2027-01-03T00:00:00+01:00"', 'Launch moment: pre-order until then, launch prices from then')
on conflict (key) do nothing;

-- The hero sentence still described the old one-fan shop; replace it only if
-- the owner never changed it.
update public.settings
   set value = '"Rechargeable fans, lamps and power banks for every power cut in Lagos."'
 where key = 'hero_subline'
   and value = '"The rechargeable table fan with a built-in LED light. Order in a minute, we confirm on WhatsApp, and you pay when it arrives."';

create or replace function public.guard_product_prices()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_owner()
     and (new.price_kobo is distinct from old.price_kobo
          or new.bundle_price_kobo is distinct from old.bundle_price_kobo
          or new.launch_price_kobo is distinct from old.launch_price_kobo) then
    raise exception 'LUMIE:owner_only_price' using hint = 'Only the owner can change prices.';
  end if;
  return new;
end;
$$;

-- The delivery date of an order placed now: the launch date (Lagos) while
-- pre-orders are open, otherwise null.
create or replace function public.preorder_delivery_from()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select ((value #>> '{}')::timestamptz at time zone 'Africa/Lagos')::date
    from public.settings
   where key = 'launch_at'
     and (value #>> '{}')::timestamptz > now();
$$;
revoke execute on function public.preorder_delivery_from() from public, anon, authenticated;

-- Launch: launch prices become the prices, and the pre-order ends.
create or replace function public.apply_launch()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
  v_count integer;
begin
  select (value #>> '{}')::timestamptz into v_at from public.settings where key = 'launch_at';
  if v_at is null or v_at > now() then
    return 0;
  end if;
  update public.products
     set price_kobo = launch_price_kobo, launch_price_kobo = null
   where launch_price_kobo is not null;
  get diagnostics v_count = row_count;
  update public.settings set value = 'null'::jsonb where key = 'launch_at';
  return v_count;
end;
$$;
revoke execute on function public.apply_launch() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('lumie-apply-launch', '* * * * *', 'select public.apply_launch()');
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.create_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := p ->> 'idempotency_key';
  v_existing public.orders;
  v_method public.payment_method := (p ->> 'payment_method')::public.payment_method;
  v_area_id uuid := nullif(p ->> 'area_id', '')::uuid;
  v_unlisted text := nullif(trim(p ->> 'area_unlisted_text'), '');
  v_email text := nullif(trim(p ->> 'email'), '');
  v_zone record;
  v_fee integer;
  v_subtotal integer := 0;
  v_status public.order_status;
  v_pay_status public.payment_status;
  v_expiry_minutes integer;
  v_order public.orders;
  v_item record;
  v_cod_enabled boolean;
  v_delivery_from date := public.preorder_delivery_from();
begin
  if v_key is null then
    raise exception 'LUMIE:missing_idempotency_key';
  end if;

  -- Serialise concurrent submissions of the same key (double tap, retry).
  perform pg_advisory_xact_lock(hashtextextended('order:' || v_key, 0));
  select * into v_existing from public.orders where idempotency_key = v_key;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'number', v_existing.number,
                              'total_kobo', v_existing.total_kobo, 'existing', true);
  end if;

  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'LUMIE:empty_cart';
  end if;

  select coalesce((select enabled from public.feature_flags where key = 'cod_enabled'), false)
    into v_cod_enabled;

  -- Pre-order (until the launch date): pay online only, delivery from launch.
  if v_delivery_from is not null and (v_method = 'cod' or v_unlisted is not null) then
    raise exception 'LUMIE:preorder_pay_online';
  end if;

  -- Delivery area and fee.
  if v_area_id is not null and v_unlisted is not null then
    raise exception 'LUMIE:area_ambiguous';
  elsif v_area_id is not null then
    select z.id, z.fee_kobo, (z.cod_allowed and z.state = 'Lagos') as cod_allowed
      into v_zone
      from public.delivery_areas a
      join public.delivery_zones z on z.id = a.zone_id
      where a.id = v_area_id and a.is_active and z.is_active;
    if not found then
      raise exception 'LUMIE:area_unavailable';
    end if;
    if v_zone.fee_kobo is null then
      raise exception 'LUMIE:zone_fee_unavailable';
    end if;
    if v_method = 'cod' and (not v_zone.cod_allowed or not v_cod_enabled) then
      raise exception 'LUMIE:cod_not_allowed';
    end if;
    v_fee := v_zone.fee_kobo;
  elsif v_unlisted is not null then
    -- Unlisted area: accepted pending fee confirmation, pay on delivery only.
    if v_method <> 'cod' or not v_cod_enabled then
      raise exception 'LUMIE:unlisted_area_cod_only';
    end if;
    v_fee := null;
  else
    raise exception 'LUMIE:area_required';
  end if;

  if v_method = 'paystack' and v_email is null then
    raise exception 'LUMIE:email_required';
  end if;

  -- Lock products in id order, check availability and price.
  for v_item in
    select (i ->> 'product_id')::uuid as product_id, sum((i ->> 'quantity')::integer)::integer as qty
    from jsonb_array_elements(p -> 'items') i
    group by 1
    order by 1
  loop
    if v_item.qty is null or v_item.qty < 1 or v_item.qty > 20 then
      raise exception 'LUMIE:bad_quantity';
    end if;
    perform 1 from public.products pr
      where pr.id = v_item.product_id and pr.is_active and pr.is_published and pr.price_kobo is not null
      for update;
    if not found then
      raise exception 'LUMIE:product_unavailable';
    end if;
    perform 1 from public.products pr
      where pr.id = v_item.product_id and pr.stock_on_hand - pr.stock_reserved >= v_item.qty;
    if not found then
      raise exception 'LUMIE:out_of_stock' using detail = v_item.product_id::text;
    end if;
  end loop;

  -- Subtotal: the add-on uses its bundle price when a main product is in the
  -- same order and a bundle price has been set.
  select coalesce(sum(
           case
             when pr.type = 'addon' and pr.bundle_price_kobo is not null
                  and exists (
                    select 1 from jsonb_array_elements(p -> 'items') j
                    join public.products m on m.id = (j ->> 'product_id')::uuid
                    where m.type = 'main'
                  )
               then pr.bundle_price_kobo
             else pr.price_kobo
           end * q.qty), 0)::integer
    into v_subtotal
    from (
      select (i ->> 'product_id')::uuid as product_id, sum((i ->> 'quantity')::integer)::integer as qty
      from jsonb_array_elements(p -> 'items') i group by 1
    ) q
    join public.products pr on pr.id = q.product_id;

  if v_method = 'paystack' then
    v_status := 'awaiting_payment';
    v_pay_status := 'awaiting_payment';
    select coalesce((select (value #>> '{}')::integer from public.settings where key = 'payment_expiry_minutes'), 30)
      into v_expiry_minutes;
  elsif v_fee is null then
    v_status := 'pending_fee';
    v_pay_status := 'cod_pending';
  else
    v_status := 'pending_confirmation';
    v_pay_status := 'cod_pending';
  end if;

  insert into public.orders (
    number, idempotency_key, customer_name, phone, whatsapp, email, area_id,
    area_unlisted_text, address, landmark, note, subtotal_kobo, delivery_fee_kobo,
    total_kobo, payment_method, payment_status, status, expires_at, delivery_from
  ) values (
    'LUM-' || lpad(nextval('public.order_number_seq')::text, 6, '0'),
    v_key,
    trim(p ->> 'customer_name'),
    p ->> 'phone',
    coalesce(nullif(p ->> 'whatsapp', ''), p ->> 'phone'),
    v_email,
    v_area_id,
    v_unlisted,
    trim(p ->> 'address'),
    nullif(trim(p ->> 'landmark'), ''),
    nullif(trim(p ->> 'note'), ''),
    v_subtotal,
    v_fee,
    v_subtotal + coalesce(v_fee, 0),
    v_method,
    v_pay_status,
    v_status,
    case when v_method = 'paystack' then now() + make_interval(mins => v_expiry_minutes) end,
    v_delivery_from
  )
  returning * into v_order;

  insert into public.order_items (order_id, product_id, name_snapshot, unit_price_kobo, quantity)
  select v_order.id, pr.id, pr.name,
         case
           when pr.type = 'addon' and pr.bundle_price_kobo is not null
                and exists (
                  select 1 from jsonb_array_elements(p -> 'items') j
                  join public.products m on m.id = (j ->> 'product_id')::uuid
                  where m.type = 'main'
                )
             then pr.bundle_price_kobo
           else pr.price_kobo
         end,
         q.qty
  from (
    select (i ->> 'product_id')::uuid as product_id, sum((i ->> 'quantity')::integer)::integer as qty
    from jsonb_array_elements(p -> 'items') i group by 1
  ) q
  join public.products pr on pr.id = q.product_id;

  -- Reserve stock (rows already locked above).
  update public.products pr
    set stock_reserved = pr.stock_reserved + oi.quantity
    from public.order_items oi
    where oi.order_id = v_order.id and oi.product_id = pr.id;

  insert into public.order_events (order_id, type, to_status, note)
  values (v_order.id, 'created', v_status, null);
  insert into public.domain_events (type, order_id, payload)
  values ('order.created', v_order.id, jsonb_build_object('number', v_order.number,
          'payment_method', v_method, 'total_kobo', v_order.total_kobo));

  return jsonb_build_object('order_id', v_order.id, 'number', v_order.number,
                            'total_kobo', v_order.total_kobo, 'existing', false);
end;
$function$;

revoke execute on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;
