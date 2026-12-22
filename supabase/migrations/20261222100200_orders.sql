-- Orders, payments, pay-on-delivery collections, refunds and reconciliation,
-- plus the functions that create orders, reserve stock and move orders
-- through their status flow. All of these functions run with the service role
-- from server code only; they are revoked from anon and authenticated.

create type public.payment_method as enum ('cod', 'paystack');
create type public.payment_status as enum (
  'cod_pending', 'awaiting_payment', 'paid', 'failed', 'expired', 'cod_collected', 'refunded'
);
-- Refinement of the brief's list: `awaiting_payment` is also an order status,
-- so unpaid Paystack orders never appear in the "awaiting WhatsApp
-- confirmation" queue. They move to pending_confirmation once paid.
create type public.order_status as enum (
  'awaiting_payment', 'pending_fee', 'pending_confirmation', 'confirmed',
  'dispatched', 'delivered', 'cancelled', 'cancelled_no_response'
);

create sequence public.order_number_seq start 1;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  idempotency_key text not null unique check (length(idempotency_key) between 16 and 100),
  customer_name text not null check (length(customer_name) between 2 and 120),
  phone text not null check (phone ~ '^\+234[0-9]{10}$'),
  whatsapp text not null check (whatsapp ~ '^\+234[0-9]{10}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  area_id uuid references public.delivery_areas (id),
  area_unlisted_text text check (area_unlisted_text is null or length(area_unlisted_text) between 2 and 120),
  address text not null check (length(address) between 5 and 300),
  landmark text check (landmark is null or length(landmark) <= 200),
  note text check (note is null or length(note) <= 500),
  subtotal_kobo integer not null check (subtotal_kobo >= 0),
  delivery_fee_kobo integer check (delivery_fee_kobo >= 0),
  total_kobo integer not null check (total_kobo >= 0),
  payment_method public.payment_method not null,
  payment_status public.payment_status not null,
  status public.order_status not null,
  cancel_reason text,
  rider_name text,
  rider_phone text,
  expires_at timestamptz,
  paid_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_area_or_unlisted check ((area_id is null) <> (area_unlisted_text is null)),
  constraint orders_unlisted_is_cod check (area_unlisted_text is null or payment_method = 'cod'),
  constraint orders_paystack_needs_email check (payment_method <> 'paystack' or email is not null)
);
create index orders_status_idx on public.orders (status);
create index orders_created_at_idx on public.orders (created_at desc);
create index orders_phone_idx on public.orders (phone);
create index orders_area_idx on public.orders (area_id);
create index orders_expires_idx on public.orders (expires_at) where status = 'awaiting_payment';

create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();
create trigger orders_version before update on public.orders
  for each row execute function public.bump_version();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  name_snapshot text not null,
  unit_price_kobo integer not null check (unit_price_kobo >= 0),
  quantity integer not null check (quantity between 1 and 20)
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  type text not null,
  from_status public.order_status,
  to_status public.order_status,
  note text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  reference text not null unique,
  amount_kobo integer not null check (amount_kobo > 0),
  status text not null default 'initialized' check (status in ('initialized', 'success', 'failed', 'abandoned')),
  paystack_id bigint,
  channel text,
  paid_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id);
create trigger payments_touch before update on public.payments
  for each row execute function public.touch_updated_at();

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  payment_id uuid references public.payments (id),
  amount_kobo integer not null check (amount_kobo > 0),
  reason text not null,
  paystack_refund_reference text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index refunds_order_idx on public.refunds (order_id);

create table public.cod_collections (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete restrict,
  amount_kobo integer not null check (amount_kobo > 0),
  method text not null check (method in ('cash', 'transfer')),
  collected_by uuid,
  collected_at timestamptz not null default now()
);

create table public.reconciliation_flags (
  id uuid primary key default gen_random_uuid(),
  kind text not null,               -- e.g. paid_after_expiry, amount_mismatch, missing_order
  reference text,
  order_id uuid references public.orders (id),
  details jsonb not null default '{}'::jsonb,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz not null default now()
);
create index reconciliation_flags_open_idx on public.reconciliation_flags (created_at desc) where resolved_at is null;
create index reconciliation_flags_order_idx on public.reconciliation_flags (order_id);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  phone text,
  email text,
  message text not null check (length(message) between 5 and 3000),
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index contact_messages_created_idx on public.contact_messages (created_at desc);

-- ---------------------------------------------------------------------------
-- Status flow. The same table is mirrored in src/lib/orders/status.ts and
-- tested on both sides.
-- ---------------------------------------------------------------------------
create table public.order_transitions (
  from_status public.order_status not null,
  to_status public.order_status not null,
  primary key (from_status, to_status)
);
insert into public.order_transitions (from_status, to_status) values
  ('awaiting_payment', 'pending_confirmation'),
  ('awaiting_payment', 'cancelled'),
  ('pending_fee', 'pending_confirmation'),
  ('pending_fee', 'cancelled'),
  ('pending_fee', 'cancelled_no_response'),
  ('pending_confirmation', 'confirmed'),
  ('pending_confirmation', 'cancelled'),
  ('pending_confirmation', 'cancelled_no_response'),
  ('confirmed', 'dispatched'),
  ('confirmed', 'cancelled'),
  ('dispatched', 'delivered'),
  ('dispatched', 'cancelled');

-- ---------------------------------------------------------------------------
-- Domain events (outbox). Inserting an event queues it for the worker in the
-- same transaction (see 20261222100300_ops.sql).
-- ---------------------------------------------------------------------------
create table public.domain_events (
  id bigint generated always as identity primary key,
  type text not null,
  order_id uuid references public.orders (id),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index domain_events_unprocessed_idx on public.domain_events (created_at) where processed_at is null;
create index domain_events_order_idx on public.domain_events (order_id);

-- Internal helper: apply stock effects of a status change. Locks product rows
-- in a consistent order (by id) to avoid deadlocks.
create or replace function public._apply_stock(p_order_id uuid, p_effect text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
begin
  for item in
    select oi.product_id, sum(oi.quantity)::integer as qty
    from public.order_items oi
    where oi.order_id = p_order_id
    group by oi.product_id
    order by oi.product_id
  loop
    perform 1 from public.products where id = item.product_id for update;
    if p_effect = 'release' then
      update public.products
        set stock_reserved = stock_reserved - item.qty
        where id = item.product_id;
    elsif p_effect = 'deduct' then
      update public.products
        set stock_reserved = stock_reserved - item.qty,
            stock_on_hand = stock_on_hand - item.qty
        where id = item.product_id;
    else
      raise exception 'LUMIE:bad_stock_effect';
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_order: the only way an order is created.
-- Input (jsonb): idempotency_key, customer_name, phone, whatsapp, email,
-- area_id | area_unlisted_text, address, landmark, note, payment_method,
-- items: [{product_id, quantity}].
-- Prices, fees and totals are read from the database here; nothing priced by
-- the browser is trusted. Errors are raised as 'LUMIE:<code>'.
-- ---------------------------------------------------------------------------
create or replace function public.create_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
      where pr.id = v_item.product_id and pr.is_active and pr.price_kobo is not null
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
$$;

-- ---------------------------------------------------------------------------
-- transition_order: move an order along the status flow, with stock effects,
-- optimistic locking, an order event and a domain event.
-- ---------------------------------------------------------------------------
create or replace function public.transition_order(
  p_order_id uuid,
  p_to public.order_status,
  p_actor uuid,
  p_expected_version integer default null,
  p_note text default null
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_from public.order_status;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'LUMIE:order_not_found';
  end if;
  if p_expected_version is not null and v_order.version <> p_expected_version then
    raise exception 'LUMIE:stale_version';
  end if;
  v_from := v_order.status;
  perform 1 from public.order_transitions where from_status = v_from and to_status = p_to;
  if not found then
    raise exception 'LUMIE:invalid_transition' using detail = v_from || ' -> ' || p_to;
  end if;
  if p_to in ('cancelled', 'cancelled_no_response') and coalesce(trim(p_note), '') = '' then
    raise exception 'LUMIE:cancel_reason_required';
  end if;
  if v_from = 'awaiting_payment' and p_to = 'pending_confirmation' and v_order.payment_status <> 'paid' then
    raise exception 'LUMIE:not_paid';
  end if;
  if v_from = 'pending_fee' and p_to = 'pending_confirmation' and v_order.delivery_fee_kobo is null then
    raise exception 'LUMIE:fee_not_set';
  end if;

  if p_to in ('cancelled', 'cancelled_no_response') then
    perform public._apply_stock(p_order_id, 'release');
  elsif p_to = 'delivered' then
    perform public._apply_stock(p_order_id, 'deduct');
  end if;

  update public.orders
    set status = p_to,
        cancel_reason = case when p_to in ('cancelled', 'cancelled_no_response') then p_note else cancel_reason end,
        payment_status = case
          when p_to = 'cancelled' and v_from = 'awaiting_payment' then 'expired'::public.payment_status
          else payment_status end
    where id = p_order_id
    returning * into v_order;

  insert into public.order_events (order_id, type, from_status, to_status, note, actor_id)
  values (p_order_id, 'status_changed', v_from, p_to, p_note, p_actor);
  insert into public.domain_events (type, order_id, payload)
  values ('order.' || case p_to
            when 'pending_confirmation' then 'awaiting_confirmation'
            when 'cancelled_no_response' then 'cancelled'
            else p_to::text end,
          p_order_id,
          jsonb_build_object('from', v_from, 'to', p_to, 'note', p_note));
  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values (p_actor, 'status:' || p_to, 'orders', p_order_id::text,
          jsonb_build_object('status', v_from), jsonb_build_object('status', p_to, 'note', p_note));
  return v_order;
end;
$$;

-- Owner sets the fee for an order from an unlisted area, then it joins the
-- normal confirmation queue. The owner check is enforced here, not in the UI.
create or replace function public.set_unlisted_area_fee(p_order_id uuid, p_fee_kobo integer, p_actor uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if not public.is_owner(p_actor) then
    raise exception 'LUMIE:owner_only';
  end if;
  if p_fee_kobo is null or p_fee_kobo < 0 then
    raise exception 'LUMIE:bad_fee';
  end if;
  update public.orders
    set delivery_fee_kobo = p_fee_kobo, total_kobo = subtotal_kobo + p_fee_kobo
    where id = p_order_id and status = 'pending_fee'
    returning * into v_order;
  if not found then
    raise exception 'LUMIE:order_not_pending_fee';
  end if;
  insert into public.order_events (order_id, type, note, actor_id)
  values (p_order_id, 'fee_set', p_fee_kobo::text, p_actor);
  insert into public.audit_log (actor_id, action, entity, entity_id, after)
  values (p_actor, 'set_unlisted_fee', 'orders', p_order_id::text, jsonb_build_object('fee_kobo', p_fee_kobo));
  return public.transition_order(p_order_id, 'pending_confirmation', p_actor, null, 'Delivery fee confirmed');
end;
$$;

-- Record cash or transfer received for a delivered pay-on-delivery order.
create or replace function public.record_cod_collection(
  p_order_id uuid, p_amount_kobo integer, p_method text, p_actor uuid
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'LUMIE:order_not_found';
  end if;
  if v_order.payment_method <> 'cod' or v_order.status <> 'delivered' then
    raise exception 'LUMIE:not_a_delivered_cod_order';
  end if;
  if v_order.payment_status = 'cod_collected' then
    return v_order; -- idempotent
  end if;
  insert into public.cod_collections (order_id, amount_kobo, method, collected_by)
  values (p_order_id, p_amount_kobo, p_method, p_actor);
  update public.orders set payment_status = 'cod_collected' where id = p_order_id returning * into v_order;
  insert into public.order_events (order_id, type, note, actor_id)
  values (p_order_id, 'cod_collected', p_method || ' ' || p_amount_kobo, p_actor);
  if p_amount_kobo <> v_order.total_kobo then
    insert into public.reconciliation_flags (kind, order_id, details)
    values ('cod_amount_mismatch', p_order_id,
            jsonb_build_object('expected_kobo', v_order.total_kobo, 'collected_kobo', p_amount_kobo));
  end if;
  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- Paystack: register a payment attempt, and mark it paid (idempotent).
-- The webhook verifies the signature and calls Verify Transaction before
-- calling mark_payment_success; this function re-checks amount and state.
-- ---------------------------------------------------------------------------
create or replace function public.create_payment_attempt(p_order_id uuid)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_attempt integer;
  v_payment public.payments;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'LUMIE:order_not_found';
  end if;
  if v_order.payment_method <> 'paystack' or v_order.status <> 'awaiting_payment' then
    raise exception 'LUMIE:order_not_awaiting_payment';
  end if;
  if v_order.expires_at is not null and v_order.expires_at < now() then
    raise exception 'LUMIE:order_expired';
  end if;
  select count(*) + 1 into v_attempt from public.payments where order_id = p_order_id;
  insert into public.payments (order_id, reference, amount_kobo)
  values (p_order_id, v_order.number || '-' || v_attempt, v_order.total_kobo)
  returning * into v_payment;
  return v_payment;
end;
$$;

create or replace function public.mark_payment_success(
  p_reference text, p_amount_kobo integer, p_currency text, p_paystack_id bigint,
  p_channel text, p_paid_at timestamptz, p_raw jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments;
  v_order public.orders;
begin
  select * into v_payment from public.payments where reference = p_reference for update;
  if not found then
    insert into public.reconciliation_flags (kind, reference, details)
    values ('unknown_reference', p_reference, jsonb_build_object('amount_kobo', p_amount_kobo));
    return jsonb_build_object('result', 'unknown_reference');
  end if;
  if v_payment.status = 'success' then
    return jsonb_build_object('result', 'already_recorded', 'order_id', v_payment.order_id);
  end if;

  select * into v_order from public.orders where id = v_payment.order_id for update;

  if p_currency <> 'NGN' or p_amount_kobo <> v_payment.amount_kobo then
    insert into public.reconciliation_flags (kind, reference, order_id, details)
    values ('amount_mismatch', p_reference, v_order.id,
            jsonb_build_object('expected_kobo', v_payment.amount_kobo, 'paid_kobo', p_amount_kobo, 'currency', p_currency));
    update public.payments set status = 'failed', raw = p_raw where id = v_payment.id;
    return jsonb_build_object('result', 'amount_mismatch', 'order_id', v_order.id);
  end if;

  update public.payments
    set status = 'success', paystack_id = p_paystack_id, channel = p_channel,
        paid_at = coalesce(p_paid_at, now()), raw = p_raw
    where id = v_payment.id;

  if v_order.status <> 'awaiting_payment' then
    -- Paid after the order expired or was cancelled: money taken, no stock held.
    insert into public.reconciliation_flags (kind, reference, order_id, details)
    values ('paid_after_expiry', p_reference, v_order.id, jsonb_build_object('order_status', v_order.status));
    insert into public.domain_events (type, order_id, payload)
    values ('payment.problem', v_order.id, jsonb_build_object('reference', p_reference, 'kind', 'paid_after_expiry'));
    return jsonb_build_object('result', 'paid_after_expiry', 'order_id', v_order.id);
  end if;

  update public.orders
    set payment_status = 'paid', paid_at = coalesce(p_paid_at, now()), expires_at = null
    where id = v_order.id;
  insert into public.domain_events (type, order_id, payload)
  values ('payment.succeeded', v_order.id, jsonb_build_object('reference', p_reference, 'amount_kobo', p_amount_kobo));
  perform public.transition_order(v_order.id, 'pending_confirmation', null, null, 'Payment confirmed by Paystack');
  return jsonb_build_object('result', 'paid', 'order_id', v_order.id);
end;
$$;

-- Expire unpaid Paystack orders and release their stock. Uses an advisory
-- lock so only one cron instance runs at a time, and SKIP LOCKED so it never
-- waits on an order a webhook is processing.
create or replace function public.expire_unpaid_orders(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('cron:expire_unpaid_orders', 0)) then
    return 0;
  end if;
  for v_id in
    select id from public.orders
    where status = 'awaiting_payment' and expires_at < now()
    order by expires_at
    limit p_limit
    for update skip locked
  loop
    perform public.transition_order(v_id, 'cancelled', null, null, 'Payment not completed in time');
    insert into public.domain_events (type, order_id, payload)
    values ('payment.expired', v_id, '{}'::jsonb);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Public order tracking: needs both the order number and the phone number,
-- and returns only non-personal fields.
create or replace function public.track_order(p_number text, p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'number', o.number,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'created_at', o.created_at,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('to_status', e.to_status, 'at', e.created_at) order by e.created_at)
      from public.order_events e
      where e.order_id = o.id and e.to_status is not null
    ), '[]'::jsonb)
  )
  from public.orders o
  where o.number = upper(trim(p_number)) and o.phone = p_phone;
$$;

-- ---------------------------------------------------------------------------
-- RLS: customers never read these tables directly. Admins read them (and get
-- Realtime updates); every write goes through the functions above.
-- ---------------------------------------------------------------------------
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.cod_collections enable row level security;
alter table public.reconciliation_flags enable row level security;
alter table public.contact_messages enable row level security;
alter table public.order_transitions enable row level security;
alter table public.domain_events enable row level security;

create policy "Admins read orders" on public.orders for select to authenticated using (public.is_staff());
create policy "Admins read order items" on public.order_items for select to authenticated using (public.is_staff());
create policy "Admins read order events" on public.order_events for select to authenticated using (public.is_staff());
create policy "Admins read payments" on public.payments for select to authenticated using (public.is_staff());
create policy "Admins read refunds" on public.refunds for select to authenticated using (public.is_staff());
create policy "Admins read COD collections" on public.cod_collections for select to authenticated using (public.is_staff());
create policy "Admins read reconciliation flags" on public.reconciliation_flags for select to authenticated using (public.is_staff());
create policy "Admins read messages" on public.contact_messages for select to authenticated using (public.is_staff());
create policy "Admins mark messages handled" on public.contact_messages for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy "Anyone reads the status flow" on public.order_transitions for select using (true);
create policy "Owner reads domain events" on public.domain_events for select to authenticated using (public.is_owner());

-- Functions are for the server (service role) only.
revoke execute on function public._apply_stock(uuid, text) from public, anon, authenticated;
revoke execute on function public.create_order(jsonb) from public, anon, authenticated;
revoke execute on function public.transition_order(uuid, public.order_status, uuid, integer, text) from public, anon, authenticated;
revoke execute on function public.set_unlisted_area_fee(uuid, integer, uuid) from public, anon, authenticated;
revoke execute on function public.record_cod_collection(uuid, integer, text, uuid) from public, anon, authenticated;
revoke execute on function public.create_payment_attempt(uuid) from public, anon, authenticated;
revoke execute on function public.mark_payment_success(text, integer, text, bigint, text, timestamptz, jsonb) from public, anon, authenticated;
revoke execute on function public.expire_unpaid_orders(integer) from public, anon, authenticated;
revoke execute on function public.track_order(text, text) from public, anon, authenticated;
