-- "Remove all products" (owner, 2026-12-23): clear the catalogue before
-- importing a new one.
--   * Products no order refers to are deleted, with their supplier details.
--     Their photos are no longer referenced, so the daily media clean-up
--     removes them from Storage.
--   * Products that appear in an order can't be deleted (order history must
--     keep its products), so they are archived: hidden from buyers and from
--     the admin products list, never orderable. Re-importing a product with
--     the same web address brings it back.

alter table public.products add column archived_at timestamptz;

drop policy "Anyone reads published products" on public.products;
create policy "Anyone reads published products" on public.products
  for select using (is_active and is_published and archived_at is null);

create or replace function public.remove_all_products()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
  v_archived integer;
begin
  if not public.is_owner() then
    raise exception 'LUMIE:owner_only';
  end if;
  delete from public.products p
   where not exists (select 1 from public.order_items oi where oi.product_id = p.id);
  get diagnostics v_deleted = row_count;
  update public.products
     set archived_at = now(), is_published = false, is_active = false
   where archived_at is null;
  get diagnostics v_archived = row_count;
  return jsonb_build_object('deleted', v_deleted, 'archived', v_archived);
end;
$$;
revoke execute on function public.remove_all_products() from public, anon;
grant execute on function public.remove_all_products() to authenticated;
