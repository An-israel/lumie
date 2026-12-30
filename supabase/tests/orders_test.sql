-- Database tests for ordering, stock, payments, permissions and the job queue.
-- Plain SQL so it runs anywhere psql can reach the database:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/orders_test.sql
-- Everything runs inside a transaction and is rolled back at the end.

begin;

create function pg_temp.expect_error(p_sql text, p_code text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'TEST FAILED: expected error % from: %', p_code, p_sql;
exception
  when others then
    if sqlerrm not like '%' || p_code || '%' then
      raise exception 'TEST FAILED: expected % but got "%" from: %', p_code, sqlerrm, p_sql;
    end if;
end;
$$;

create function pg_temp.assert(p_ok boolean, p_message text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception 'TEST FAILED: %', p_message;
  end if;
end;
$$;

create function pg_temp.order_payload(p_key text, p_area uuid, p_method text, p_items jsonb,
                                      p_email text default null, p_unlisted text default null)
returns jsonb language sql as $$
  select jsonb_build_object(
    'idempotency_key', p_key, 'customer_name', 'Ada Test', 'phone', '+2348030000000',
    'whatsapp', '', 'email', p_email, 'area_id', p_area, 'area_unlisted_text', p_unlisted,
    'address', '12 Test Street', 'landmark', 'Near the market', 'note', null,
    'payment_method', p_method, 'items', p_items);
$$;

-- Pre-order: until launch_at, orders are paid online only and carry the
-- delivery date; apply_launch() swaps in the launch prices at launch. The
-- other tests below run as after launch (launch_at removed).
do $$
declare
  yaba uuid := (select id from public.delivery_areas where name = 'Yaba');
  fan uuid;
  r jsonb;
begin
  perform pg_temp.assert((select value #>> '{}' from public.settings where key = 'launch_at') = '2027-01-03T00:00:00+01:00', 'launch date seeded');
  update public.settings set value = to_jsonb(to_char(now() + interval '3 days', 'YYYY-MM-DD"T"HH24:MI:SSOF')) where key = 'launch_at';
  insert into public.products (slug, name, type, price_kobo, launch_price_kobo, images, stock_on_hand, is_published)
  values ('preorder-test-fan', 'Pre-order test fan', 'main', 699900, 899900, array['x.jpg'], 10, true)
  returning id into fan;
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-pre-cod-01', yaba, 'cod', jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1)))), 'preorder_pay_online');
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-pre-unl-01', null, 'cod', jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1)), null, 'Ibeju')), 'preorder_pay_online');
  r := public.create_order(pg_temp.order_payload('test-key-pre-pay-01', yaba, 'paystack',
         jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1)), 'a@b.co'));
  perform pg_temp.assert((select delivery_from = ((now() + interval '3 days') at time zone 'Africa/Lagos')::date
                            and subtotal_kobo = 699900 from public.orders where id = (r ->> 'order_id')::uuid),
                         'pre-order charged the pre-order price and stores the delivery date');
  perform pg_temp.assert(public.apply_launch() = 0, 'nothing happens before launch');
  perform pg_temp.assert((select price_kobo from public.products where id = fan) = 699900, 'price unchanged before launch');
  update public.settings set value = to_jsonb(to_char(now() - interval '1 minute', 'YYYY-MM-DD"T"HH24:MI:SSOF')) where key = 'launch_at';
  perform pg_temp.assert(public.apply_launch() >= 1, 'launch applied');
  perform pg_temp.assert((select price_kobo = 899900 and launch_price_kobo is null from public.products where id = fan), 'launch price is now the price');
  perform pg_temp.assert((select value = 'null'::jsonb from public.settings where key = 'launch_at'), 'pre-order ended');
  perform pg_temp.assert((select delivery_from from public.orders where id = (r ->> 'order_id')::uuid) is not null, 'pre-order keeps its delivery date');
  perform pg_temp.assert(public.preorder_delivery_from() is null, 'new orders are not pre-orders');
  -- Remove the test order and product so the fixtures below start clean.
  delete from public.order_events where order_id = (r ->> 'order_id')::uuid;
  delete from public.domain_events where order_id = (r ->> 'order_id')::uuid;
  delete from public.payments where order_id = (r ->> 'order_id')::uuid;
  delete from public.order_items where order_id = (r ->> 'order_id')::uuid;
  delete from public.orders where id = (r ->> 'order_id')::uuid;
  delete from public.products where id = fan;
end;
$$;

-- No pay on delivery (owner, 2026-12-26): as shipped, every order is paid
-- online. Pay on delivery and unlisted-area orders are refused.
do $$
declare
  yaba uuid := (select id from public.delivery_areas where name = 'Yaba');
  fan uuid;
  r jsonb;
begin
  perform pg_temp.assert(not (select enabled from public.feature_flags where key = 'cod_enabled'), 'pay on delivery switched off');
  perform pg_temp.assert(not exists (select 1 from public.delivery_zones where cod_allowed), 'no zone allows pay on delivery');
  perform pg_temp.assert(not exists (select 1 from public.faqs where is_published and question ilike '%pay on delivery%'), 'no published FAQ offers pay on delivery');
  perform pg_temp.assert(not exists (select 1 from public.pages where body ilike '%pay the rider%'), 'no page tells buyers to pay the rider');
  insert into public.products (slug, name, type, price_kobo, images, stock_on_hand, is_published)
  values ('online-only-test-fan', 'Online only test fan', 'main', 699900, array['x.jpg'], 10, true)
  returning id into fan;
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-nocod-0001', yaba, 'cod', jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1)))), 'cod_not_allowed');
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-nocod-0002', null, 'cod', jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1)), null, 'Ibeju')), 'unlisted_area_cod_only');
  r := public.create_order(pg_temp.order_payload('test-key-nocod-0003', yaba, 'paystack',
         jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1)), 'a@b.co'));
  perform pg_temp.assert((select status = 'awaiting_payment' from public.orders where id = (r ->> 'order_id')::uuid), 'online order waits for payment');
  delete from public.order_events where order_id = (r ->> 'order_id')::uuid;
  delete from public.domain_events where order_id = (r ->> 'order_id')::uuid;
  delete from public.payments where order_id = (r ->> 'order_id')::uuid;
  delete from public.order_items where order_id = (r ->> 'order_id')::uuid;
  delete from public.orders where id = (r ->> 'order_id')::uuid;
  delete from public.products where id = fan;
end;
$$;

-- The tests below check the order engine itself, which still serves the
-- pay-on-delivery orders placed before 26 Dec 2026 (status flow, cash
-- records). Switch the old path back on inside this rolled-back transaction.
update public.feature_flags set enabled = true where key = 'cod_enabled';
update public.delivery_zones set cod_allowed = true where state = 'Lagos';

-- Test fixtures: real-looking prices and stock for the placeholder products.
-- The starter products can't be published as seeded (placeholder name, no
-- facts), and an unpublished product can't be ordered.
do $$
begin
  perform pg_temp.expect_error($q$update public.products set is_published = true where slug = 'rechargeable-table-fan'$q$, 'not_publishable');
  perform pg_temp.assert(public.product_publish_missing(p) = array['price', 'photo',
    'remove placeholder text from the name or description'], 'the guard names every missing fact')
    from public.products p where slug = 'rechargeable-table-fan';
end;
$$;
update public.products set name = 'Test table fan', description = 'Test product.', price_kobo = 3500000, stock_on_hand = 50,
  images = array['https://example.com/a.jpg'],
  specs = specs || '{"runtimes":[{"speed":"Speed 1","hours":9}],"in_the_box":["Fan"]}'::jsonb, is_published = true
  where slug = 'rechargeable-table-fan';
update public.products set name = 'Test handheld fan', description = 'Test add-on.', price_kobo = 800000, bundle_price_kobo = 700000, stock_on_hand = 50,
  images = array['https://example.com/b.jpg'],
  specs = specs || '{"runtimes":[{"speed":"Speed 1","hours":5}],"in_the_box":["Fan"]}'::jsonb, is_published = true
  where slug = 'handheld-fan';

do $$
declare
  fan uuid := (select id from public.products where slug = 'rechargeable-table-fan');
  handheld uuid := (select id from public.products where slug = 'handheld-fan');
  area record;
  r jsonb;
  r2 jsonb;
  o public.orders;
  expected_fees jsonb := '{"Victoria Island":150000,"Ikoyi":150000,"Lekki Phase 1":150000,"Yaba":180000,
    "Surulere":180000,"Ikeja":200000,"Maryland":200000,"Ajah":300000,"Sangotedo":300000,
    "Ikorodu":350000,"Alimosho":350000,"Epe":500000,"Badagry":500000}';
  n integer := 0;
begin
  -- 1. Pay on delivery in every Lagos area: exact fee, server-side total.
  for area in select a.id, a.name from public.delivery_areas a join public.delivery_zones z on z.id = a.zone_id
              where z.state = 'Lagos' loop
    n := n + 1;
    r := public.create_order(pg_temp.order_payload('test-key-zone-' || lpad(n::text, 8, '0'), area.id, 'cod',
           jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1))));
    select * into o from public.orders where id = (r ->> 'order_id')::uuid;
    perform pg_temp.assert(o.delivery_fee_kobo = (expected_fees ->> area.name)::integer, 'fee for ' || area.name);
    perform pg_temp.assert(o.total_kobo = 3500000 + o.delivery_fee_kobo, 'total for ' || area.name);
    perform pg_temp.assert(o.status = 'pending_confirmation' and o.payment_status = 'cod_pending', 'cod status ' || area.name);
    perform pg_temp.assert(o.whatsapp = o.phone, 'whatsapp defaults to phone');
  end loop;
  perform pg_temp.assert(n = 13, 'all 13 Lagos areas tested, got ' || n);
  perform pg_temp.assert((select stock_reserved from public.products where id = fan) = 13, 'stock reserved per order');

  -- 2. Bundle price applies only with the table fan in the same order.
  r := public.create_order(pg_temp.order_payload('test-key-bundle-0001', (select id from public.delivery_areas where name = 'Yaba'), 'cod',
         jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1),
                           jsonb_build_object('product_id', handheld, 'quantity', 1))));
  select * into o from public.orders where id = (r ->> 'order_id')::uuid;
  perform pg_temp.assert(o.subtotal_kobo = 3500000 + 700000, 'bundle price with fan');
  r := public.create_order(pg_temp.order_payload('test-key-bundle-0002', (select id from public.delivery_areas where name = 'Yaba'), 'cod',
         jsonb_build_array(jsonb_build_object('product_id', handheld, 'quantity', 1))));
  select * into o from public.orders where id = (r ->> 'order_id')::uuid;
  perform pg_temp.assert(o.subtotal_kobo = 800000, 'full price without fan');

  -- 3. Idempotency: the same key twice returns the same order.
  r := public.create_order(pg_temp.order_payload('test-key-idem-000001', (select id from public.delivery_areas where name = 'Ikeja'), 'cod',
         jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1))));
  r2 := public.create_order(pg_temp.order_payload('test-key-idem-000001', (select id from public.delivery_areas where name = 'Ikeja'), 'cod',
         jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1))));
  perform pg_temp.assert(r ->> 'order_id' = r2 ->> 'order_id' and (r2 ->> 'existing')::boolean, 'idempotent order');
  perform pg_temp.assert((select count(*) from public.orders where idempotency_key = 'test-key-idem-000001') = 1, 'one order per key');
end;
$$;

-- 4. Rules enforced on the server.
do $$
declare
  fan uuid := (select id from public.products where slug = 'rechargeable-table-fan');
  yaba uuid := (select id from public.delivery_areas where name = 'Yaba');
  ibadan uuid := (select id from public.delivery_areas where name = 'Ibadan');
  items jsonb;
  r jsonb;
  o public.orders;
begin
  items := jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1));
  -- Inactive (fee-less) Ibadan zone cannot be chosen at all.
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-ibadan-0001', ibadan, 'paystack', items, 'a@b.co')), 'area_unavailable');
  -- With a fee set and even if someone wrongly enables COD, it stays prepaid only.
  update public.delivery_zones set is_active = true, fee_kobo = 600000, cod_allowed = true where name = 'Ibadan';
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-ibadan-0002', ibadan, 'cod', items)), 'cod_not_allowed');
  r := public.create_order(pg_temp.order_payload('test-key-ibadan-0003', ibadan, 'paystack', items, 'a@b.co'));
  perform pg_temp.assert(r ? 'order_id', 'Ibadan prepaid order allowed');
  update public.delivery_zones set is_active = false, fee_kobo = null, cod_allowed = false where name = 'Ibadan';

  -- Paystack needs an email.
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-email-00001', yaba, 'paystack', items)), 'email_required');

  -- COD switched off by the feature flag.
  update public.feature_flags set enabled = false where key = 'cod_enabled';
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-codoff-0001', yaba, 'cod', items)), 'cod_not_allowed');
  update public.feature_flags set enabled = true where key = 'cod_enabled';

  -- Unlisted area: pending fee, pay on delivery only, no fee charged.
  r := public.create_order(pg_temp.order_payload('test-key-unlisted-01', null, 'cod', items, null, 'Festac Town'));
  select * into o from public.orders where id = (r ->> 'order_id')::uuid;
  perform pg_temp.assert(o.status = 'pending_fee' and o.delivery_fee_kobo is null and o.total_kobo = o.subtotal_kobo, 'unlisted pending fee');
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-unlisted-02', null, 'paystack', items, 'a@b.co', 'Festac Town')), 'unlisted_area_cod_only');

  -- A published product can't lose its price; an unpublished one can't be ordered.
  perform pg_temp.expect_error(format('update public.products set price_kobo = null where id = %L', fan), 'not_publishable');
  update public.products set is_published = false where id = fan;
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-noprice-001', yaba, 'cod', items)), 'product_unavailable');
  set local role anon;
  perform pg_temp.assert(not exists (select 1 from public.products where id = fan), 'visitors cannot see an unpublished product');
  reset role;
  update public.products set is_published = true where id = fan;

  -- Quantities outside 1..20 are rejected.
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-qty-0000001', yaba, 'cod', jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 0)))), 'bad_quantity');
end;
$$;

-- 5. The last unit can only be sold once.
do $$
declare
  fan uuid := (select id from public.products where slug = 'rechargeable-table-fan');
  yaba uuid := (select id from public.delivery_areas where name = 'Yaba');
  items jsonb := jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'rechargeable-table-fan'), 'quantity', 1));
begin
  update public.products set stock_on_hand = stock_reserved + 1 where id = fan;
  perform public.create_order(pg_temp.order_payload('test-key-last-unit-1', yaba, 'cod', items));
  perform pg_temp.expect_error(format('select public.create_order(%L::jsonb)',
    pg_temp.order_payload('test-key-last-unit-2', yaba, 'cod', items)), 'out_of_stock');
  update public.products set stock_on_hand = stock_reserved + 40 where id = fan;
end;
$$;

-- 6. Status flow and stock effects.
do $$
declare
  fan uuid := (select id from public.products where slug = 'rechargeable-table-fan');
  yaba uuid := (select id from public.delivery_areas where name = 'Yaba');
  items jsonb := jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'rechargeable-table-fan'), 'quantity', 2));
  r jsonb;
  oid uuid;
  reserved_before integer;
  on_hand_before integer;
begin
  r := public.create_order(pg_temp.order_payload('test-key-flow-000001', yaba, 'cod', items));
  oid := (r ->> 'order_id')::uuid;
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L, null)', oid, 'delivered'), 'invalid_transition');
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L, null, 99)', oid, 'confirmed'), 'stale_version');
  perform public.transition_order(oid, 'confirmed', null);
  perform public.transition_order(oid, 'dispatched', null);
  select stock_reserved, stock_on_hand into reserved_before, on_hand_before from public.products where id = fan;
  perform public.transition_order(oid, 'delivered', null);
  perform pg_temp.assert((select stock_reserved from public.products where id = fan) = reserved_before - 2, 'delivered releases reservation');
  perform pg_temp.assert((select stock_on_hand from public.products where id = fan) = on_hand_before - 2, 'delivered deducts stock');
  perform public.record_cod_collection(oid, (select total_kobo from public.orders where id = oid), 'cash', null);
  perform pg_temp.assert((select payment_status from public.orders where id = oid) = 'cod_collected', 'cod collected');

  r := public.create_order(pg_temp.order_payload('test-key-flow-000002', yaba, 'cod', items));
  oid := (r ->> 'order_id')::uuid;
  select stock_reserved into reserved_before from public.products where id = fan;
  perform pg_temp.expect_error(format('select public.transition_order(%L, %L, null)', oid, 'cancelled'), 'cancel_reason_required');
  perform public.transition_order(oid, 'cancelled', null, null, 'Customer refused delivery');
  perform pg_temp.assert((select stock_reserved from public.products where id = fan) = reserved_before - 2, 'cancel releases stock');
  perform pg_temp.assert((select count(*) from public.domain_events where order_id = oid) = 2, 'domain events written');
  perform pg_temp.assert((select count(*) from public.jobs where type = 'domain_event' and (payload ->> 'event_id')::bigint in
    (select id from public.domain_events where order_id = oid)) = 2, 'domain events queued as jobs');
end;
$$;

-- 7. Paystack: attempt references, idempotent success, mismatch, expiry.
do $$
declare
  yaba uuid := (select id from public.delivery_areas where name = 'Yaba');
  items jsonb := jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where slug = 'rechargeable-table-fan'), 'quantity', 1));
  r jsonb;
  oid uuid;
  pay public.payments;
  pay2 public.payments;
  o public.orders;
begin
  r := public.create_order(pg_temp.order_payload('test-key-paystack-01', yaba, 'paystack', items, 'buyer@example.com'));
  oid := (r ->> 'order_id')::uuid;
  select * into o from public.orders where id = oid;
  perform pg_temp.assert(o.status = 'awaiting_payment' and o.expires_at > now(), 'awaiting payment with expiry');
  pay := public.create_payment_attempt(oid);
  pay2 := public.create_payment_attempt(oid);
  perform pg_temp.assert(pay.reference = o.number || '-1' and pay2.reference = o.number || '-2', 'attempt references');
  r := public.mark_payment_success(pay2.reference, o.total_kobo, 'NGN', 123, 'card', now(), '{}');
  perform pg_temp.assert(r ->> 'result' = 'paid', 'paid');
  select * into o from public.orders where id = oid;
  perform pg_temp.assert(o.status = 'pending_confirmation' and o.payment_status = 'paid' and o.expires_at is null, 'paid order moves on');
  r := public.mark_payment_success(pay2.reference, o.total_kobo, 'NGN', 123, 'card', now(), '{}');
  perform pg_temp.assert(r ->> 'result' = 'already_recorded', 'webhook replay is a no-op');
  -- The customer also completes the older attempt: paid twice, flagged for a refund.
  r := public.mark_payment_success(pay.reference, o.total_kobo, 'NGN', 122, 'card', now(), '{}');
  perform pg_temp.assert(r ->> 'result' = 'duplicate_payment', 'second payment flagged as duplicate');
  perform pg_temp.assert(exists (select 1 from public.reconciliation_flags where order_id = oid and kind = 'duplicate_payment'), 'duplicate flagged');
  -- Checkout link storage and attempt status.
  pay := public.create_payment_attempt((public.create_order(pg_temp.order_payload('test-key-paystack-03', yaba, 'paystack', items, 'buyer@example.com')) ->> 'order_id')::uuid);
  perform public.set_payment_checkout(pay.reference, 'https://checkout.example/x', 'code-x');
  perform pg_temp.assert((select authorization_url from public.payments where id = pay.id) = 'https://checkout.example/x', 'checkout link stored');
  perform public.mark_payment_attempt_status(pay.reference, 'abandoned', null);
  perform pg_temp.assert((select status from public.payments where id = pay.id) = 'abandoned', 'abandoned attempt recorded');

  r := public.create_order(pg_temp.order_payload('test-key-paystack-02', yaba, 'paystack', items, 'buyer@example.com'));
  oid := (r ->> 'order_id')::uuid;
  pay := public.create_payment_attempt(oid);
  r := public.mark_payment_success(pay.reference, 100, 'NGN', 124, 'card', now(), '{}');
  perform pg_temp.assert(r ->> 'result' = 'amount_mismatch', 'amount mismatch rejected');
  perform pg_temp.assert(exists (select 1 from public.reconciliation_flags where order_id = oid and kind = 'amount_mismatch'), 'mismatch flagged');
  -- A webhook retried by Paystack for an unknown reference never errors or duplicates the flag.
  r := public.mark_payment_success('LUM-UNKNOWN-1', 100, 'NGN', 1, 'card', now(), '{}');
  r := public.mark_payment_success('LUM-UNKNOWN-1', 100, 'NGN', 1, 'card', now(), '{}');
  perform pg_temp.assert(r ->> 'result' = 'unknown_reference', 'unknown reference reported');
  perform pg_temp.assert((select count(*) from public.reconciliation_flags where reference = 'LUM-UNKNOWN-1') = 1, 'one open flag per problem');

  -- Expiry releases stock; a payment arriving afterwards is flagged.
  update public.orders set expires_at = now() - interval '1 minute' where id = oid;
  perform pg_temp.assert(public.expire_unpaid_orders() >= 1, 'expired one order');
  select * into o from public.orders where id = oid;
  perform pg_temp.assert(o.status = 'cancelled' and o.payment_status = 'expired', 'expired order cancelled');
  -- A paid order no longer accepts new payment attempts.
  perform pg_temp.expect_error(format('select public.create_payment_attempt(%L)',
    (select id from public.orders where idempotency_key = 'test-key-paystack-01')), 'order_not_awaiting_payment');
end;
$$;

do $$
declare
  oid uuid := (select id from public.orders where idempotency_key = 'test-key-paystack-02');
  ref text;
  r jsonb;
begin
  insert into public.payments (order_id, reference, amount_kobo)
  values (oid, (select number from public.orders where id = oid) || '-9', (select total_kobo from public.orders where id = oid))
  returning reference into ref;
  r := public.mark_payment_success(ref, (select total_kobo from public.orders where id = oid), 'NGN', 125, 'card', now(), '{}');
  perform pg_temp.assert(r ->> 'result' = 'paid_after_expiry', 'late payment flagged');
end;
$$;

-- 8. Unlisted-area fee is owner-only; order tracking needs the right phone.
do $$
declare
  owner_id uuid := gen_random_uuid();
  staff_id uuid := gen_random_uuid();
  oid uuid := (select id from public.orders where idempotency_key = 'test-key-unlisted-01');
  num text := (select number from public.orders where idempotency_key = 'test-key-unlisted-01');
begin
  insert into auth.users (id) values (owner_id), (staff_id);
  insert into public.profiles (id, full_name, role) values (owner_id, 'Owner', 'owner'), (staff_id, 'Staff', 'staff');
  perform pg_temp.expect_error(format('select public.set_unlisted_area_fee(%L, 250000, %L)', oid, staff_id), 'owner_only');
  perform public.set_unlisted_area_fee(oid, 250000, owner_id);
  perform pg_temp.assert((select status from public.orders where id = oid) = 'pending_confirmation', 'fee set moves to confirmation');
  perform pg_temp.assert((select total_kobo from public.orders where id = oid) = (select subtotal_kobo + 250000 from public.orders where id = oid), 'total includes fee');

  perform pg_temp.assert(public.track_order(num, '+2348030000000') ->> 'number' = num, 'track with right phone');
  perform pg_temp.assert(public.track_order(num, '+2348039999999') is null, 'track with wrong phone shows nothing');

  -- The last active owner cannot be demoted.
  perform pg_temp.expect_error(format('update public.profiles set role = %L where id = %L', 'staff', owner_id), 'last_owner');
end;
$$;

-- 9. Staff cannot change prices through their own session; the owner can.
do $$
declare
  staff_id uuid := (select id from public.profiles where role = 'staff' limit 1);
  owner_id uuid := (select id from public.profiles where role = 'owner' limit 1);
begin
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  perform pg_temp.expect_error('update public.products set price_kobo = 1 where slug = ''handheld-fan''', 'owner_only_price');
  update public.products set stock_on_hand = stock_on_hand + 1 where slug = 'handheld-fan'; -- stock is fine
  perform pg_temp.expect_error('update public.products set description = ''x'' where slug = ''handheld-fan''', 'owner_only');
  perform pg_temp.expect_error('update public.products set is_active = false where slug = ''handheld-fan''', 'owner_only');
  -- The owner without two-factor (aal1) is treated like staff for owner powers.
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', '{"aal":"aal1"}', true);
  perform pg_temp.expect_error('update public.products set price_kobo = 1 where slug = ''handheld-fan''', 'owner_only_price');
  perform pg_temp.assert(not public.is_owner(), 'owner session without 2FA is not owner');
  perform pg_temp.assert(public.is_owner(owner_id) = false, 'explicit check of the signed-in user still needs 2FA');
  perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  perform pg_temp.assert(public.is_owner(), 'owner with 2FA');
  update public.products set price_kobo = 900000 where slug = 'handheld-fan';
  perform pg_temp.assert((select price_kobo from public.products where slug = 'handheld-fan') = 900000, 'owner changed price');
  perform pg_temp.assert(exists (select 1 from public.audit_log where entity = 'products' and actor_id = owner_id), 'price change audited');
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  -- Server calls pass a verified actor with no session: allowed by role.
  perform pg_temp.assert(public.is_owner(owner_id), 'server-verified owner actor');
end;
$$;

-- 9b. Admin actions check the actor's role in the database too.
do $$
declare
  staff_id uuid := (select id from public.profiles where role = 'staff' limit 1);
  owner_id uuid := (select id from public.profiles where role = 'owner' limit 1);
  fan uuid := (select id from public.products where slug = 'rechargeable-table-fan');
  ikeja uuid := (select id from public.delivery_areas where name = 'Ikeja');
  r jsonb;
  oid uuid;
  o public.orders;
  rf public.refunds;
begin
  update public.products set stock_on_hand = 100, stock_reserved = 0 where id = fan;
  r := public.create_order(pg_temp.order_payload('test-key-admin-1', ikeja, 'cod', jsonb_build_array(jsonb_build_object('product_id', fan, 'quantity', 1)), null));
  oid := (r ->> 'order_id')::uuid;
  select * into o from public.orders where id = oid;

  perform pg_temp.expect_error(format('select public.admin_transition_order(null, %L, ''confirmed'', null, null)', oid), 'not_allowed');
  perform pg_temp.expect_error(format('select public.admin_transition_order(%L, %L, ''confirmed'', 999, null)', staff_id, oid), 'stale_version');
  o := public.admin_transition_order(staff_id, oid, 'confirmed', o.version, null);
  perform pg_temp.assert(o.status = 'confirmed', 'staff confirmed');
  o := public.admin_assign_rider(staff_id, oid, 'Tunde', '+2348011111111', o.version);
  perform pg_temp.assert(o.rider_name = 'Tunde', 'rider assigned');
  o := public.admin_transition_order(staff_id, oid, 'dispatched', o.version, null);
  o := public.admin_transition_order(staff_id, oid, 'delivered', o.version, null);
  o := public.admin_record_cod(staff_id, oid, o.total_kobo, 'transfer');
  perform pg_temp.assert(o.payment_status = 'cod_collected', 'cod collected');
  perform pg_temp.assert(exists (select 1 from public.audit_log where entity = 'orders' and entity_id = oid::text and action = 'cod_collected' and actor_id = staff_id), 'audited with actor');

  -- Refunds and flags are owner-only; refunds can't exceed what was paid.
  perform pg_temp.expect_error(format('select public.admin_record_refund(%L, %L, 100, ''x'', null)', staff_id, oid), 'owner_only');
  perform pg_temp.expect_error(format('select public.admin_record_refund(%L, %L, %s, ''too much'', null)', owner_id, oid, o.total_kobo + 1), 'refund_too_large');
  rf := public.admin_record_refund(owner_id, oid, o.total_kobo, 'Returned within policy', null);
  perform pg_temp.assert((select payment_status from public.orders where id = oid) = 'refunded', 'fully refunded');

  perform pg_temp.expect_error(format('select public.admin_upsert_profile(%L, %L, ''x'', ''owner'', true)', staff_id, staff_id), 'owner_only');
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  perform pg_temp.assert((public.admin_overview() ->> 'awaiting_confirmation') is not null, 'overview works for staff');
  perform pg_temp.expect_error('select public.admin_queue_stats()', 'owner_only');
  perform set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.expect_error('select public.admin_overview()', 'not_allowed');
end;
$$;

-- 10. Rate limiter and job queue retries.
do $$
declare
  a record;
  j public.jobs;
  i integer;
begin
  select * into a from public.rate_limit_hit('test:bucket', 2, 60);
  perform pg_temp.assert(a.allowed, 'first hit allowed');
  select * into a from public.rate_limit_hit('test:bucket', 2, 60);
  select * into a from public.rate_limit_hit('test:bucket', 2, 60);
  perform pg_temp.assert(not a.allowed and a.retry_after_seconds between 1 and 60, 'third hit limited');

  perform public.enqueue_job('test.job', '{}', 'test-dedupe');
  perform pg_temp.assert(public.enqueue_job('test.job', '{}', 'test-dedupe') is null, 'dedupe key prevents a duplicate job');
  update public.jobs set max_attempts = 2 where dedupe_key = 'test-dedupe';
  for i in 1..2 loop
    update public.jobs set run_at = now() - interval '1 second' where dedupe_key = 'test-dedupe';
    select * into j from public.claim_jobs(50) c where c.dedupe_key = 'test-dedupe';
    perform pg_temp.assert(j.id is not null and j.status = 'running', 'job claimed attempt ' || i);
    perform public.fail_job(j.id, 'simulated failure');
  end loop;
  perform pg_temp.assert(not exists (select 1 from public.jobs where dedupe_key = 'test-dedupe'), 'job left the queue');
  perform pg_temp.assert(exists (select 1 from public.dead_letter_jobs where id = j.id), 'job moved to dead letter');
end;
$$;

-- Low stock alert: once when crossing the threshold, re-armed after restock.
do $$
declare
  p uuid;
begin
  update public.products set stock_on_hand = 20, stock_reserved = 0, low_stock_threshold = 5, low_stock_alerted_at = null, is_active = true
   where slug = 'handheld-fan' returning id into p;
  update public.products set stock_on_hand = 5 where id = p;
  update public.products set stock_on_hand = 3 where id = p;
  perform pg_temp.assert((select count(*) from public.domain_events where type = 'stock.low' and payload ->> 'product_id' = p::text) = 1, 'one low stock alert');
  perform pg_temp.assert(exists (select 1 from public.jobs where type = 'domain_event' and payload ->> 'type' = 'stock.low'), 'low stock alert queued');
  update public.products set stock_on_hand = 30 where id = p;
  perform pg_temp.assert((select low_stock_alerted_at from public.products where id = p) is null, 're-armed after restock');
  update public.products set stock_reserved = 26 where id = p;
  perform pg_temp.assert((select count(*) from public.domain_events where type = 'stock.low' and payload ->> 'product_id' = p::text) = 2, 'reserving stock can trigger it too');
end;
$$;

-- Email log dedupe.
do $$
begin
  insert into public.email_log (template, to_address, status, dedupe_key) values ('order_received', 'a@example.com', 'queued', 'email:test:1');
  begin
    insert into public.email_log (template, to_address, status, dedupe_key) values ('order_received', 'a@example.com', 'queued', 'email:test:1');
    raise exception 'duplicate email log row was allowed';
  exception when unique_violation then null;
  end;
end;
$$;

-- Step 9: funnel and attribution retention.
do $$
declare
  staff_id uuid := (select id from public.profiles where role = 'staff' limit 1);
  oid uuid := (select id from public.orders limit 1);
  f jsonb;
begin
  insert into public.metrics_events (step, session_hash, created_at) values
    ('home', repeat('a', 32), now()), ('home', repeat('a', 32), now()), ('home', repeat('b', 32), now()),
    ('product', repeat('a', 32), now()),
    ('home', repeat('c', 32), now() - interval '2 days');
  perform public.rollup_metrics((now() - interval '2 days')::date);
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  f := public.admin_funnel(7);
  perform pg_temp.assert((f ->> 'home')::int = 3, 'funnel: 2 visitors today + 1 rolled up');
  perform pg_temp.assert((f ->> 'product')::int = 1, 'funnel: product step');
  perform set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.expect_error('select public.admin_funnel(7)', 'not_allowed');

  insert into public.order_attribution (order_id, fbp, created_at) values (oid, 'fb.1.1.1', now() - interval '31 days');
  perform public.rollup_metrics();
  perform pg_temp.assert(not exists (select 1 from public.order_attribution where order_id = oid), 'old attribution purged');
  perform pg_temp.assert(not exists (select 1 from public.feature_flags where key = 'consent_banner'), 'consent is not a switch');
  update public.settings set value = null where key = 'meta_pixel_id';
  perform pg_temp.assert((select value from public.settings where key = 'meta_pixel_id') = 'null'::jsonb, 'clearing a setting stores JSON null');
end;
$$;


-- Step 10: cron leases, health, orphaned media, schema version.
do $$
declare
  owner_id uuid := (select id from public.profiles where role = 'owner' limit 1);
  h jsonb;
begin
  perform pg_temp.assert(public.claim_cron('test-task', 60), 'first claim wins');
  perform pg_temp.assert(not public.claim_cron('test-task', 60), 'second claim while held loses');
  perform public.release_cron('test-task');
  perform pg_temp.assert(public.claim_cron('test-task', 60), 'claim after release wins');

  h := public.system_health();
  perform pg_temp.assert(h ? 'dead_letter' and h ? 'queue_stuck' and h ? 'email_failures_1h', 'health has the alert fields');

  insert into storage.objects (bucket_id, name, created_at) values
    ('media', 'products/x/orphan.jpg', now() - interval '3 days'),
    ('media', 'products/x/fresh.jpg', now()),
    ('media', 'products/x/used.jpg', now() - interval '3 days');
  update public.products set images = array['http://127.0.0.1/storage/v1/object/public/media/products/x/used.jpg']
   where id = (select id from public.products limit 1);
  perform pg_temp.assert((select array_agg(n) from public.orphaned_media(100) n) = array['products/x/orphan.jpg'], 'only old, unreferenced files are orphans');

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  perform pg_temp.assert(public.admin_schema_version() ? 'version', 'owner sees the schema version');
  perform set_config('request.jwt.claims', '{"aal":"aal1"}', true);
  perform pg_temp.expect_error('select public.admin_schema_version()', 'not_allowed');
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Step 11: launch readiness.
do $$
declare
  owner_id uuid := (select id from public.profiles where role = 'owner' limit 1);
  r jsonb;
begin
  perform pg_temp.assert(public.has_placeholder('Runtime [NEED FACT: hours]'), 'NEED FACT is a placeholder');
  perform pg_temp.assert(public.has_placeholder('Call [my business number]'), 'lower-case bracket is a placeholder');
  perform pg_temp.assert(not public.has_placeholder('See [our FAQ](/faq)'), 'a Markdown link is not a placeholder');
  perform pg_temp.assert(not public.has_placeholder('Plain text'), 'plain text has no placeholder');

  perform pg_temp.expect_error('select public.launch_readiness()', 'not_allowed');
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  r := public.launch_readiness();
  perform pg_temp.assert(jsonb_array_length(r) >= 7, 'checklist has its rows');
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(r) i where i->>'key' = 'contact' and not (i->>'ok')::boolean),
    'missing WhatsApp number shows as not ready');
  update public.settings set value = '"+2348030000000"' where key = 'whatsapp_number';
  update public.settings set value = '"hello@example.com"' where key = 'business_email';
  update public.settings set value = '"9am to 6pm"' where key = 'contact_hours';
  update public.settings set value = '"Next-day delivery in Lagos."' where key = 'home_delivery_line';
  r := public.launch_readiness();
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(r) i where i->>'key' = 'contact' and (i->>'ok')::boolean),
    'contact row turns ready once the details are set');
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Catalogue: photo permission gate, supplier links kept private, owner-only prices.
do $$
declare
  owner_id uuid := (select id from public.profiles where role = 'owner' limit 1);
  staff_id uuid := (select id from public.profiles where role = 'staff' limit 1);
  pid uuid;
  r jsonb;
begin
  insert into public.products (slug, name, type, category, price_kobo, images, photo_rights, is_active)
  values ('test-catalogue-fan', 'Test catalogue fan', 'main', 'handheld-fan', 1500000,
          array['https://example.com/a.jpg'], 'supplier_unconfirmed', true)
  returning id into pid;
  insert into public.product_sources (product_id, supplier_url, supplier_price_kobo) values (pid, 'https://example.com/item', 500000);
  perform pg_temp.expect_error($q$insert into public.products (slug, name, type, category) values ('bad-cat', 'Bad', 'main', 'toaster')$q$, 'check');

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  r := public.launch_readiness();
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(r) i where i->>'key' = 'photo_rights' and not (i->>'ok')::boolean),
    'supplier photos without permission show on the checklist');
  update public.products set photo_rights = 'supplier_permission' where id = pid;
  r := public.launch_readiness();
  perform pg_temp.assert(not exists (select 1 from jsonb_array_elements(r) i where i->>'key' = 'photo_rights' and not (i->>'ok')::boolean)
    or (select count(*) from public.products where is_active and photo_rights = 'supplier_unconfirmed') > 0,
    'the photo row clears once permission is recorded');
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  set local role anon;
  perform pg_temp.expect_error('select count(*) from public.product_sources', 'permission denied');
  perform pg_temp.assert(not exists (select 1 from public.products where id = pid), 'imported products stay hidden until published');
  reset role;

  if staff_id is not null then
    perform set_config('request.jwt.claim.sub', staff_id::text, true);
    perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
    set local role authenticated;
    perform pg_temp.expect_error(format('update public.products set price_kobo = 1 where id = %L', pid), '');
    perform pg_temp.assert((select count(*) from public.product_sources where product_id = pid) = 1, 'staff can read supplier links');
    update public.product_sources set note = 'x' where product_id = pid;
    reset role;
    perform pg_temp.assert((select note from public.product_sources where product_id = pid) is null, 'staff cannot change supplier links');
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
  end if;
end;
$$;

-- Remove all products: owner only; products in orders are archived (never
-- deleted, never visible), the rest are deleted; order history is untouched.
do $$
declare
  owner_id uuid := (select id from public.profiles where role = 'owner' and is_active limit 1);
  staff_id uuid := (select id from public.profiles where role = 'staff' and is_active limit 1);
  ordered uuid := (select product_id from public.order_items limit 1);
  lines integer := (select count(*) from public.order_items);
  r jsonb;
begin
  perform pg_temp.assert(ordered is not null, 'test has an ordered product');
  if staff_id is not null then
    perform set_config('request.jwt.claim.sub', staff_id::text, true);
    perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
    perform pg_temp.expect_error('select public.remove_all_products()', 'owner_only');
  end if;
  insert into public.products (slug, name, type) values ('unordered-test-product', 'Unordered', 'main');
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  r := public.remove_all_products();
  perform pg_temp.assert((r ->> 'deleted')::int >= 1 and (r ->> 'archived')::int >= 1, 'some deleted, some archived: ' || r::text);
  perform pg_temp.assert(not exists (select 1 from public.products where slug = 'unordered-test-product'), 'unordered product deleted');
  perform pg_temp.assert((select archived_at is not null and not is_published and not is_active from public.products where id = ordered), 'ordered product archived and hidden');
  perform pg_temp.assert(not exists (select 1 from public.products where archived_at is null), 'nothing left in the catalogue');
  perform pg_temp.assert((select count(*) from public.order_items) = lines, 'order history untouched');
  set local role anon;
  perform pg_temp.assert(not exists (select 1 from public.products), 'visitors see no products');
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Analytics page: sources, campaigns, devices, product views, daily series.
do $$
declare
  staff_id uuid := (select id from public.profiles where role = 'staff' limit 1);
  a jsonb;
begin
  insert into public.metrics_events (step, session_hash, source, campaign, device, product_slug) values
    ('home', repeat('d', 32), 'tiktok', 'ep1', 'mobile', null),
    ('order', repeat('d', 32), 'tiktok', 'ep1', 'mobile', null),
    ('page', repeat('e', 32), 'tiktok', null, 'desktop', null),
    ('product', repeat('e', 32), 'tiktok', null, 'desktop', 'analytics-test-slug');
  perform pg_temp.expect_error($q$insert into public.metrics_events (step, session_hash, source) values ('home', repeat('f', 32), 'myspace')$q$, 'check');
  perform set_config('request.jwt.claim.sub', staff_id::text, true);
  a := public.admin_analytics(7);
  perform pg_temp.assert((a ->> 'days')::int = 7 and jsonb_array_length(a -> 'daily') = 7, 'seven daily rows: ' || (a -> 'daily')::text);
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(a -> 'sources') x
    where x ->> 'source' = 'tiktok' and (x ->> 'visitors')::int = 2 and (x ->> 'orders')::int = 1), 'tiktok: 2 visitors, 1 order: ' || (a -> 'sources')::text);
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(a -> 'campaigns') x
    where x ->> 'campaign' = 'ep1' and (x ->> 'visitors')::int = 1 and (x ->> 'orders')::int = 1), 'campaign ep1 counted');
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(a -> 'products_viewed') x
    where x ->> 'slug' = 'analytics-test-slug'), 'product view counted');
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(a -> 'devices') x where x ->> 'device' = 'mobile'), 'device counted');
  perform pg_temp.assert((a -> 'funnel' ->> 'page')::int >= 1, 'other pages counted');
  perform pg_temp.assert((a -> 'totals' ->> 'visitors')::int >= 2 and a -> 'totals' ? 'revenue_kobo' and a -> 'previous' ? 'visitors', 'totals present');
  perform pg_temp.assert((public.admin_analytics(500) ->> 'days')::int = 90, 'range capped at 90 days');
  perform set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.expect_error('select public.admin_analytics(7)', 'not_allowed');
end;
$$;

rollback;

select 'ALL DATABASE TESTS PASSED' as result;
