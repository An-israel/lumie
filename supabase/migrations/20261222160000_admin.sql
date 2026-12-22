-- Step 8: admin.

-- ---------------------------------------------------------------------------
-- Owner powers need two-factor. When the check is about the signed-in user
-- (policies, triggers), the session must be at assurance level aal2 (TOTP
-- verified). When the server passes a verified actor id explicitly (service
-- role, no session), the server has already checked aal2 itself.
-- ---------------------------------------------------------------------------
create or replace function public.is_owner(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = 'owner' and p.is_active
  )
  and (uid is distinct from auth.uid() or coalesce(auth.jwt() ->> 'aal', '') = 'aal2');
$$;

-- Bootstrap the first owner. Run once in the Supabase SQL editor after
-- creating your user under Authentication → Users. Refuses if an owner exists.
create or replace function public.bootstrap_owner(p_email text, p_full_name text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.profiles where role = 'owner') then
    raise exception 'LUMIE:owner_exists';
  end if;
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then
    raise exception 'LUMIE:user_not_found';
  end if;
  insert into public.profiles (id, full_name, role, is_active) values (v_id, p_full_name, 'owner', true)
  on conflict (id) do update set role = 'owner', is_active = true;
  insert into public.audit_log (actor_id, action, entity, entity_id) values (v_id, 'bootstrap_owner', 'profiles', v_id::text);
  return v_id;
end;
$$;
revoke execute on function public.bootstrap_owner(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin actions. Called only by the server (service role) after it has
-- verified the session, with the acting user's id; each checks the role
-- again here, so a server bug can't widen access.
-- ---------------------------------------------------------------------------
create or replace function public._require_staff(p_actor uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_actor is null or not public.is_staff(p_actor) then
    raise exception 'LUMIE:not_allowed';
  end if;
  perform set_config('lumie.actor_id', p_actor::text, true);
end;
$$;
create or replace function public._require_owner(p_actor uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_actor is null or not public.is_owner(p_actor) then
    raise exception 'LUMIE:owner_only';
  end if;
  perform set_config('lumie.actor_id', p_actor::text, true);
end;
$$;

create or replace function public.admin_transition_order(
  p_actor uuid, p_order_id uuid, p_to public.order_status, p_expected_version integer, p_note text
)
returns public.orders language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_staff(p_actor);
  return public.transition_order(p_order_id, p_to, p_actor, p_expected_version, nullif(trim(p_note), ''));
end;
$$;

create or replace function public.admin_assign_rider(
  p_actor uuid, p_order_id uuid, p_rider_name text, p_rider_phone text, p_expected_version integer
)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  perform public._require_staff(p_actor);
  update public.orders
     set rider_name = nullif(trim(p_rider_name), ''), rider_phone = nullif(trim(p_rider_phone), '')
   where id = p_order_id and (p_expected_version is null or version = p_expected_version)
   returning * into v_order;
  if not found then
    raise exception 'LUMIE:stale_version';
  end if;
  insert into public.order_events (order_id, type, note, actor_id)
  values (p_order_id, 'rider_assigned', concat_ws(' ', v_order.rider_name, v_order.rider_phone), p_actor);
  insert into public.audit_log (actor_id, action, entity, entity_id, after)
  values (p_actor, 'assign_rider', 'orders', p_order_id::text,
          jsonb_build_object('rider_name', v_order.rider_name, 'rider_phone', v_order.rider_phone));
  return v_order;
end;
$$;

create or replace function public.admin_record_cod(p_actor uuid, p_order_id uuid, p_amount_kobo integer, p_method text)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  perform public._require_staff(p_actor);
  if p_method not in ('cash', 'transfer') or p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'LUMIE:bad_collection';
  end if;
  v_order := public.record_cod_collection(p_order_id, p_amount_kobo, p_method, p_actor);
  insert into public.audit_log (actor_id, action, entity, entity_id, after)
  values (p_actor, 'cod_collected', 'orders', p_order_id::text, jsonb_build_object('amount_kobo', p_amount_kobo, 'method', p_method));
  return v_order;
end;
$$;

create or replace function public.admin_set_unlisted_fee(p_actor uuid, p_order_id uuid, p_fee_kobo integer)
returns public.orders language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_owner(p_actor);
  return public.set_unlisted_area_fee(p_order_id, p_fee_kobo, p_actor);
end;
$$;

-- Refunds are recorded (money is returned in the Paystack dashboard, or by
-- the Refund API only once the owner approves that feature).
create or replace function public.admin_record_refund(
  p_actor uuid, p_order_id uuid, p_amount_kobo integer, p_reason text, p_reference text
)
returns public.refunds language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_paid integer;
  v_refunded integer;
  v_refund public.refunds;
  v_payment uuid;
begin
  perform public._require_owner(p_actor);
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'LUMIE:order_not_found'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'LUMIE:refund_reason_required'; end if;
  select coalesce(sum(amount_kobo), 0) + coalesce((select sum(amount_kobo) from public.cod_collections where order_id = p_order_id), 0)
    into v_paid from public.payments where order_id = p_order_id and status = 'success';
  select coalesce(sum(amount_kobo), 0) into v_refunded from public.refunds where order_id = p_order_id;
  if p_amount_kobo is null or p_amount_kobo <= 0 or v_refunded + p_amount_kobo > v_paid then
    raise exception 'LUMIE:refund_too_large';
  end if;
  select id into v_payment from public.payments where order_id = p_order_id and status = 'success' order by paid_at desc limit 1;
  insert into public.refunds (order_id, payment_id, amount_kobo, reason, paystack_refund_reference, created_by)
  values (p_order_id, v_payment, p_amount_kobo, trim(p_reason), nullif(trim(p_reference), ''), p_actor)
  returning * into v_refund;
  if v_refunded + p_amount_kobo = v_paid then
    update public.orders set payment_status = 'refunded' where id = p_order_id;
  end if;
  insert into public.order_events (order_id, type, note, actor_id)
  values (p_order_id, 'refund_recorded', p_amount_kobo::text || ' ' || trim(p_reason), p_actor);
  insert into public.audit_log (actor_id, action, entity, entity_id, after)
  values (p_actor, 'refund_recorded', 'orders', p_order_id::text,
          jsonb_build_object('amount_kobo', p_amount_kobo, 'reason', trim(p_reason), 'reference', p_reference));
  return v_refund;
end;
$$;

alter table public.reconciliation_flags add column resolution_note text;
create or replace function public.admin_resolve_flag(p_actor uuid, p_flag_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_owner(p_actor);
  update public.reconciliation_flags
     set resolved_at = now(), resolved_by = p_actor, resolution_note = nullif(trim(p_note), '')
   where id = p_flag_id and resolved_at is null;
  insert into public.audit_log (actor_id, action, entity, entity_id, after)
  values (p_actor, 'resolve_flag', 'reconciliation_flags', p_flag_id::text, jsonb_build_object('note', p_note));
end;
$$;

-- Staff accounts: the owner invites (the server creates the auth user),
-- sets the role and deactivates. The last active owner can't be removed
-- (protect_last_owner trigger).
create or replace function public.admin_upsert_profile(p_actor uuid, p_user_id uuid, p_full_name text, p_role public.app_role, p_active boolean)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.profiles;
begin
  perform public._require_owner(p_actor);
  insert into public.profiles (id, full_name, role, is_active)
  values (p_user_id, coalesce(trim(p_full_name), ''), p_role, p_active)
  on conflict (id) do update set full_name = excluded.full_name, role = excluded.role, is_active = excluded.is_active
  returning * into v_profile;
  return v_profile;
end;
$$;

create or replace function public.admin_retry_dead_letter(p_actor uuid, p_job_id bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_owner(p_actor);
  insert into public.audit_log (actor_id, action, entity, entity_id) values (p_actor, 'retry_job', 'dead_letter_jobs', p_job_id::text);
  return public.retry_dead_letter_job(p_job_id);
end;
$$;

revoke execute on function public._require_staff(uuid) from public, anon, authenticated;
revoke execute on function public._require_owner(uuid) from public, anon, authenticated;
revoke execute on function public.admin_transition_order(uuid, uuid, public.order_status, integer, text) from public, anon, authenticated;
revoke execute on function public.admin_assign_rider(uuid, uuid, text, text, integer) from public, anon, authenticated;
revoke execute on function public.admin_record_cod(uuid, uuid, integer, text) from public, anon, authenticated;
revoke execute on function public.admin_set_unlisted_fee(uuid, uuid, integer) from public, anon, authenticated;
revoke execute on function public.admin_record_refund(uuid, uuid, integer, text, text) from public, anon, authenticated;
revoke execute on function public.admin_resolve_flag(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.admin_upsert_profile(uuid, uuid, text, public.app_role, boolean) from public, anon, authenticated;
revoke execute on function public.admin_retry_dead_letter(uuid, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Overview numbers (Lagos day). Staff only; read with the user's session.
-- ---------------------------------------------------------------------------
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
begin
  if not public.is_staff() then
    raise exception 'LUMIE:not_allowed';
  end if;
  return jsonb_build_object(
    'orders_today', (select count(*) from public.orders where created_at >= v_start and status <> 'awaiting_payment'),
    'revenue_today_kobo',
      (select coalesce(sum(amount_kobo), 0) from public.payments where status = 'success' and paid_at >= v_start)
      + (select coalesce(sum(amount_kobo), 0) from public.cod_collections where collected_at >= v_start),
    'awaiting_confirmation', (select count(*) from public.orders where status = 'pending_confirmation'),
    'awaiting_fee', (select count(*) from public.orders where status = 'pending_fee'),
    'awaiting_dispatch', (select count(*) from public.orders where status = 'confirmed'),
    'out_for_delivery', (select count(*) from public.orders where status = 'dispatched'),
    'cod_expected_kobo', (select coalesce(sum(total_kobo), 0) from public.orders
                           where payment_method = 'cod' and payment_status = 'cod_pending'
                             and status in ('pending_confirmation', 'confirmed', 'dispatched', 'delivered')),
    'cod_collected_today_kobo', (select coalesce(sum(amount_kobo), 0) from public.cod_collections where collected_at >= v_start),
    'cod_delivered_uncollected', (select count(*) from public.orders where payment_method = 'cod' and status = 'delivered' and payment_status = 'cod_pending'),
    'failed_payments_7d', (select count(*) from public.payments where status in ('failed', 'abandoned') and created_at >= now() - interval '7 days'),
    'open_flags', (select count(*) from public.reconciliation_flags where resolved_at is null),
    'low_stock', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'available', stock_on_hand - stock_reserved, 'threshold', low_stock_threshold)), '[]'::jsonb)
                  from public.products where is_active and low_stock_threshold is not null and stock_on_hand - stock_reserved <= low_stock_threshold)
  );
end;
$$;
revoke execute on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- Customers: built from orders (there are no customer accounts).
create or replace view public.admin_customers with (security_invoker = true) as
  select
    o.phone,
    (array_agg(o.customer_name order by o.created_at desc))[1] as name,
    (array_agg(o.email order by o.created_at desc) filter (where o.email is not null))[1] as email,
    count(*) as order_count,
    count(*) filter (where o.status = 'delivered') as delivered_count,
    coalesce(sum(o.total_kobo) filter (where o.payment_status in ('paid', 'cod_collected')), 0) as paid_kobo,
    max(o.created_at) as last_order_at
  from public.orders o
  group by o.phone;
grant select on public.admin_customers to authenticated;

-- Queue and email health for the System page (owner only).
create or replace function public.admin_queue_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() then
    raise exception 'LUMIE:owner_only';
  end if;
  return jsonb_build_object(
    'queued', (select count(*) from public.jobs where status = 'queued'),
    'running', (select count(*) from public.jobs where status = 'running'),
    'oldest_queued', (select min(run_at) from public.jobs where status = 'queued'),
    'oldest_wait_seconds', (select coalesce(extract(epoch from now() - min(run_at))::integer, 0) from public.jobs where status = 'queued' and run_at <= now()),
    'dead_letter', (select count(*) from public.dead_letter_jobs),
    'emails_failed_24h', (select count(*) from public.email_log where status in ('failed', 'bounced', 'complained') and created_at >= now() - interval '1 day'),
    'emails_sent_24h', (select count(*) from public.email_log where status in ('sent', 'delivered') and created_at >= now() - interval '1 day')
  );
end;
$$;
revoke execute on function public.admin_queue_stats() from public, anon;
grant execute on function public.admin_queue_stats() to authenticated;

create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);
create index if not exists orders_phone_idx on public.orders (phone);

-- Staff may change stock counts only; everything else on a product is the
-- owner's (prices were already guarded). Server-side system updates (no
-- signed-in user) are unaffected.
create or replace function public.guard_product_prices()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_owner() then
    if new.price_kobo is distinct from old.price_kobo
       or new.bundle_price_kobo is distinct from old.bundle_price_kobo then
      raise exception 'LUMIE:owner_only_price' using hint = 'Only the owner can change prices.';
    end if;
    if new.name is distinct from old.name or new.slug is distinct from old.slug or new.type is distinct from old.type
       or new.description is distinct from old.description or new.specs is distinct from old.specs
       or new.images is distinct from old.images or new.is_active is distinct from old.is_active
       or new.low_stock_threshold is distinct from old.low_stock_threshold then
      raise exception 'LUMIE:owner_only';
    end if;
  end if;
  return new;
end;
$$;
