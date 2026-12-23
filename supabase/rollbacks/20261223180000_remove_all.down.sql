-- Undo 20261223180000_remove_all. Deleted products can't be brought back by a
-- rollback (re-import them); archived ones become visible in the admin again.
drop function if exists public.remove_all_products();
drop policy if exists "Anyone reads published products" on public.products;
create policy "Anyone reads published products" on public.products
  for select using (is_active and is_published);
alter table public.products drop column archived_at;
