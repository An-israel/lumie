-- Keep the Paystack checkout link for each payment attempt, so a double tap
-- or a retry on slow data reuses the same attempt instead of starting a
-- second payment.
alter table public.payments
  add column authorization_url text,
  add column access_code text;

-- Reconciliation and webhooks must never create duplicate open flags for the
-- same problem.
create unique index reconciliation_flags_open_unique
  on public.reconciliation_flags (kind, reference)
  where resolved_at is null and reference is not null;

-- mark_payment_success inserts flags; make those inserts tolerate the unique
-- index above (a webhook retried by Paystack must not error).
create or replace function public.flag_reconciliation(
  p_kind text, p_reference text, p_order_id uuid, p_details jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.reconciliation_flags (kind, reference, order_id, details)
  values (p_kind, p_reference, p_order_id, coalesce(p_details, '{}'::jsonb))
  on conflict (kind, reference) where resolved_at is null and reference is not null do nothing;
$$;
revoke execute on function public.flag_reconciliation(text, text, uuid, jsonb) from public, anon, authenticated;

-- Re-create mark_payment_success using flag_reconciliation (same logic as
-- before, but retried webhooks no longer hit the unique index).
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
    perform public.flag_reconciliation('unknown_reference', p_reference, null, jsonb_build_object('amount_kobo', p_amount_kobo));
    return jsonb_build_object('result', 'unknown_reference');
  end if;
  if v_payment.status = 'success' then
    return jsonb_build_object('result', 'already_recorded', 'order_id', v_payment.order_id);
  end if;

  select * into v_order from public.orders where id = v_payment.order_id for update;

  if p_currency <> 'NGN' or p_amount_kobo <> v_payment.amount_kobo then
    perform public.flag_reconciliation('amount_mismatch', p_reference, v_order.id,
      jsonb_build_object('expected_kobo', v_payment.amount_kobo, 'paid_kobo', p_amount_kobo, 'currency', p_currency));
    update public.payments set status = 'failed', raw = p_raw where id = v_payment.id;
    return jsonb_build_object('result', 'amount_mismatch', 'order_id', v_order.id);
  end if;

  update public.payments
    set status = 'success', paystack_id = p_paystack_id, channel = p_channel,
        paid_at = coalesce(p_paid_at, now()), raw = p_raw
    where id = v_payment.id;

  if v_order.status <> 'awaiting_payment' then
    -- Money taken for an order that is no longer waiting for it: either it
    -- expired or was cancelled (stock already released), or it was already
    -- paid by an earlier attempt (paid twice). Both need the owner.
    declare
      v_kind text := case when v_order.payment_status = 'paid' then 'duplicate_payment' else 'paid_after_expiry' end;
    begin
      perform public.flag_reconciliation(v_kind, p_reference, v_order.id,
        jsonb_build_object('order_status', v_order.status, 'amount_kobo', p_amount_kobo));
      insert into public.domain_events (type, order_id, payload)
      values ('payment.problem', v_order.id, jsonb_build_object('reference', p_reference, 'kind', v_kind));
      return jsonb_build_object('result', v_kind, 'order_id', v_order.id);
    end;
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
revoke execute on function public.mark_payment_success(text, integer, text, bigint, text, timestamptz, jsonb) from public, anon, authenticated;

-- Record a failed or abandoned attempt (from Verify Transaction); the order
-- stays awaiting payment so the customer can retry until it expires.
create or replace function public.mark_payment_attempt_status(p_reference text, p_status text, p_raw jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.payments
     set status = p_status, raw = coalesce(p_raw, raw)
   where reference = p_reference and status = 'initialized' and p_status in ('failed', 'abandoned');
$$;
revoke execute on function public.mark_payment_attempt_status(text, text, jsonb) from public, anon, authenticated;

-- Store the checkout link Paystack returned for an attempt.
create or replace function public.set_payment_checkout(p_reference text, p_authorization_url text, p_access_code text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.payments set authorization_url = p_authorization_url, access_code = p_access_code
   where reference = p_reference and status = 'initialized';
$$;
revoke execute on function public.set_payment_checkout(text, text, text) from public, anon, authenticated;

-- Workers only claim the job types they can handle, so a job type whose
-- handler ships in a later release waits instead of failing into the dead
-- letter table.
drop function public.claim_jobs(integer, integer);
create function public.claim_jobs(p_batch integer default 10, p_lease_seconds integer default 120, p_types text[] default null)
returns setof public.jobs
language sql
security definer
set search_path = ''
as $$
  update public.jobs j
     set status = 'running',
         attempts = j.attempts + 1,
         locked_until = now() + make_interval(secs => p_lease_seconds)
   where j.id in (
     select id from public.jobs
      where ((status = 'queued' and run_at <= now())
         or (status = 'running' and locked_until < now()))
        and (p_types is null or type = any (p_types))
      order by run_at
      limit least(greatest(p_batch, 1), 50)
      for update skip locked
   )
  returning j.*;
$$;
revoke execute on function public.claim_jobs(integer, integer, text[]) from public, anon, authenticated;

-- Paystack orders still waiting for payment, for reconciliation: their open
-- attempts are checked with Verify Transaction in case a webhook was missed.
create or replace function public.open_payment_attempts(p_older_than_seconds integer default 120, p_limit integer default 50)
returns table (reference text, order_id uuid, amount_kobo integer, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.reference, p.order_id, p.amount_kobo, p.created_at
    from public.payments p
    join public.orders o on o.id = p.order_id
   where p.status = 'initialized'
     and p.created_at < now() - make_interval(secs => p_older_than_seconds)
     and p.created_at > now() - interval '2 days'
   order by p.created_at
   limit least(greatest(p_limit, 1), 200);
$$;
revoke execute on function public.open_payment_attempts(integer, integer) from public, anon, authenticated;

-- Expire unpaid Paystack orders every minute inside the database (no HTTP
-- call, no secret needed). pg_cron is available on every Supabase project;
-- skipped where it is not installed (local test databases).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('lumie-expire-unpaid-orders', '* * * * *', 'select public.expire_unpaid_orders(200)');
  end if;
end;
$$;
