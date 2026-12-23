drop function if exists public.launch_readiness();
alter function public.launch_readiness_base() rename to launch_readiness;
revoke all on function public.launch_readiness() from public, anon;
grant execute on function public.launch_readiness() to authenticated;
drop table if exists public.product_sources;
drop index if exists public.products_shop_idx;
alter table public.products drop column if exists photo_rights,
  drop column if exists sort_order, drop column if exists category;
