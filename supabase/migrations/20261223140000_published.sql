-- Published flag: buyers only ever see products the owner has approved.
--
-- is_active stays "can be ordered"; is_published is "shown to buyers". A
-- product is public only when both are true. Every existing product starts
-- hidden (nothing is deleted), and the owner publishes products one by one.
--
-- A product can only be published once it has what a buyer needs: a price,
-- at least one photo, runtime per speed and what's in the box, and no
-- placeholder text in its name or description. The admin checks this first
-- and names what is missing; this trigger is the backstop for any other path.

alter table public.products add column is_published boolean not null default false;
comment on column public.products.is_published is
  'Shown to buyers. Needs a price, a photo, runtime per speed, what is in the box and no placeholder text (see products_publish_guard).';

create or replace function public.product_publish_missing(p public.products)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array_remove(array[
    case when p.price_kobo is null then 'price' end,
    case when coalesce(array_length(p.images, 1), 0) = 0 then 'photo' end,
    case when jsonb_typeof(p.specs -> 'runtimes') is distinct from 'array'
           or jsonb_array_length(p.specs -> 'runtimes') = 0
           or exists (select 1 from jsonb_array_elements(p.specs -> 'runtimes') r
                      where jsonb_typeof(r -> 'hours') is distinct from 'number')
         then 'runtime per speed' end,
    case when jsonb_typeof(p.specs -> 'in_the_box') is distinct from 'array'
           or not exists (select 1 from jsonb_array_elements_text(p.specs -> 'in_the_box') b where btrim(b) <> '')
         then 'what''s in the box' end,
    case when p.name ~ '\[' or p.description ~ '\[[^]]*\]([^(]|$)'
           or p.name || ' ' || p.description ~* '(need fact|to confirm|\mtbc\M|supplier.s figure|to be checked)'
         then 'remove placeholder text from the name or description' end
  ], null);
$$;

create or replace function public.guard_product_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_missing text[];
begin
  if new.is_published then
    v_missing := public.product_publish_missing(new);
    if cardinality(v_missing) > 0 then
      raise exception 'LUMIE:not_publishable' using detail = array_to_string(v_missing, ', ');
    end if;
  end if;
  return new;
end;
$$;
create trigger products_publish_guard before insert or update on public.products
  for each row execute function public.guard_product_publish();

-- Visitors see published products only. Staff still see everything.
drop policy "Anyone reads active products" on public.products;
create policy "Anyone reads published products" on public.products
  for select using (is_active and is_published);

drop index if exists public.products_shop_idx;
create index products_shop_idx on public.products (category, sort_order) where is_active and is_published;

-- Orders: an unpublished product can't be bought, even by calling the API
-- directly. Same function as before with one extra condition (is_published).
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
    total_kobo, payment_method, payment_status, status, expires_at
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
    case when v_method = 'paystack' then now() + make_interval(mins => v_expiry_minutes) end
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
