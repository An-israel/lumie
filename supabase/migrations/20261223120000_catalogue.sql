-- Catalogue: many products in four types, a display order, and a record of
-- whether each product's photos may be used (own photos, or the supplier's
-- permission). The launch checklist lists products still waiting on that.

alter table public.products
  add column category text not null default 'table-fan'
    check (category in ('table-fan', 'handheld-fan', 'standing-fan', 'lamp-power-bank')),
  add column sort_order integer not null default 1000 check (sort_order between 0 and 100000),
  add column photo_rights text not null default 'own'
    check (photo_rights in ('own', 'supplier_permission', 'supplier_unconfirmed'));

comment on column public.products.photo_rights is
  'own = the owner''s photos; supplier_permission = the supplier allowed use; supplier_unconfirmed = not yet allowed';

update public.products set category = 'handheld-fan' where type = 'addon';

create index products_shop_idx on public.products (category, sort_order) where is_active;

-- Where each product was sourced (supplier listing). Staff only, never public.
create table public.product_sources (
  product_id uuid primary key references public.products (id) on delete cascade,
  supplier_url text not null check (supplier_url ~ '^https://' and char_length(supplier_url) <= 300),
  supplier_price_kobo integer check (supplier_price_kobo > 0),
  note text check (char_length(note) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.product_sources enable row level security;
create policy "Staff read sources" on public.product_sources for select to authenticated using (public.is_staff());
create policy "Owner writes sources" on public.product_sources for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
revoke all on public.product_sources from anon;
-- Row-level security above decides which rows; these say which actions.
grant select, insert, update, delete on public.product_sources to authenticated;

-- Extend the launch checklist: keep the step 11 items, add catalogue items.
alter function public.launch_readiness() rename to launch_readiness_base;
revoke all on function public.launch_readiness_base() from public, anon, authenticated;

create function public.launch_readiness()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_unconfirmed integer;
  v_no_photo integer;
  v_no_price integer;
begin
  v_items := public.launch_readiness_base(); -- raises LUMIE:not_allowed for non-owners

  select count(*) filter (where photo_rights = 'supplier_unconfirmed'),
         count(*) filter (where cardinality(images) = 0),
         count(*) filter (where price_kobo is null)
    into v_unconfirmed, v_no_photo, v_no_price
    from public.products where is_active;

  v_items := v_items || jsonb_build_object('key', 'photo_rights', 'label', 'Photo permission', 'ok', v_unconfirmed = 0,
    'detail', case when v_unconfirmed = 0 then 'Every product on sale uses your own photos or has the supplier''s permission'
              else v_unconfirmed || ' products on sale use supplier photos without recorded permission (Products → each product → Photos)' end);
  v_items := v_items || jsonb_build_object('key', 'catalogue', 'label', 'Products on sale', 'ok', v_no_photo = 0 and v_no_price = 0,
    'detail', case when v_no_photo = 0 and v_no_price = 0 then 'Every product on sale has a price and photos'
              else concat_ws(', ', nullif(v_no_price || ' without a price', '0 without a price'),
                                   nullif(v_no_photo || ' without photos', '0 without photos')) end);
  return v_items;
end;
$$;

revoke all on function public.launch_readiness() from public, anon;
grant execute on function public.launch_readiness() to authenticated;
