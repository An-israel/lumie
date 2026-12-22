-- Catalog: products and stock, delivery zones and areas, FAQ and content pages.

create type public.product_type as enum ('main', 'addon');

-- ---------------------------------------------------------------------------
-- Products
-- price_kobo is NULL until the owner supplies the real price; such a product
-- can be viewed but never ordered (create_order rejects it).
-- ---------------------------------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  type public.product_type not null,
  price_kobo integer check (price_kobo > 0),
  bundle_price_kobo integer check (bundle_price_kobo > 0),
  specs jsonb not null default '{}'::jsonb,
  description text not null default '',
  images text[] not null default '{}',
  stock_on_hand integer not null default 0 check (stock_on_hand >= 0),
  stock_reserved integer not null default 0 check (stock_reserved >= 0),
  low_stock_threshold integer check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_reserved_within_stock check (stock_reserved <= stock_on_hand)
);
create index products_active_idx on public.products (is_active) where is_active;

create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();
create trigger products_version before update on public.products
  for each row execute function public.bump_version();
create trigger products_audit after insert or update or delete on public.products
  for each row execute function public.audit_row();

-- Staff may edit text and stock counts; only the owner may change prices.
-- Service-role calls (auth.uid() is null) are checked in server code instead.
create or replace function public.guard_product_prices()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_owner()
     and (new.price_kobo is distinct from old.price_kobo
          or new.bundle_price_kobo is distinct from old.bundle_price_kobo) then
    raise exception 'LUMIE:owner_only_price' using hint = 'Only the owner can change prices.';
  end if;
  return new;
end;
$$;
create trigger products_price_guard before update on public.products
  for each row execute function public.guard_product_prices();

-- ---------------------------------------------------------------------------
-- Delivery zones and areas (owner-only edits, audited)
-- fee_kobo is NULL while the owner has not supplied a fee; a zone without a
-- fee cannot be chosen at checkout.
-- ---------------------------------------------------------------------------
create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  state text not null,
  fee_kobo integer check (fee_kobo >= 0),
  delivery_time_text text,
  cod_allowed boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger delivery_zones_touch before update on public.delivery_zones
  for each row execute function public.touch_updated_at();
create trigger delivery_zones_version before update on public.delivery_zones
  for each row execute function public.bump_version();
create trigger delivery_zones_audit after insert or update or delete on public.delivery_zones
  for each row execute function public.audit_row();

create table public.delivery_areas (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.delivery_zones (id) on delete restrict,
  name text not null unique,
  aliases text[] not null default '{}',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index delivery_areas_zone_idx on public.delivery_areas (zone_id);

create trigger delivery_areas_audit after insert or update or delete on public.delivery_areas
  for each row execute function public.audit_row();

-- Public, read-only view of what checkout may offer: active areas in active
-- zones that have a fee. Pay on delivery is only ever true for Lagos zones.
create view public.delivery_options
with (security_invoker = true) as
select
  a.id as area_id,
  a.name as area_name,
  a.aliases,
  z.id as zone_id,
  z.name as zone_name,
  z.state,
  z.fee_kobo,
  z.delivery_time_text,
  (z.cod_allowed and z.state = 'Lagos') as cod_allowed,
  z.sort_order as zone_sort,
  a.sort_order as area_sort
from public.delivery_areas a
join public.delivery_zones z on z.id = a.zone_id
where a.is_active and z.is_active and z.fee_kobo is not null;

-- ---------------------------------------------------------------------------
-- FAQ and content pages (home text, policies, announcement line)
-- ---------------------------------------------------------------------------
create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  show_on_product boolean not null default false,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create trigger faqs_touch before update on public.faqs
  for each row execute function public.touch_updated_at();
create trigger faqs_version before update on public.faqs
  for each row execute function public.bump_version();
create trigger faqs_audit after insert or update or delete on public.faqs
  for each row execute function public.audit_row();

create table public.pages (
  slug text primary key,
  title text not null,
  body text not null default '',          -- Markdown; sanitised on render
  is_draft boolean not null default true, -- shows "DRAFT: owner to approve"
  is_published boolean not null default true,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create trigger pages_touch before update on public.pages
  for each row execute function public.touch_updated_at();
create trigger pages_version before update on public.pages
  for each row execute function public.bump_version();
create trigger pages_audit after insert or update or delete on public.pages
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.products enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.delivery_areas enable row level security;
alter table public.faqs enable row level security;
alter table public.pages enable row level security;

create policy "Anyone reads active products" on public.products
  for select using (is_active);
create policy "Admins read all products" on public.products
  for select to authenticated using (public.is_staff());
create policy "Admins update products" on public.products
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Owner adds products" on public.products
  for insert to authenticated with check (public.is_owner());
create policy "Owner deletes products" on public.products
  for delete to authenticated using (public.is_owner());

create policy "Anyone reads active zones" on public.delivery_zones
  for select using (is_active);
create policy "Admins read all zones" on public.delivery_zones
  for select to authenticated using (public.is_staff());
create policy "Owner manages zones" on public.delivery_zones
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy "Anyone reads active areas" on public.delivery_areas
  for select using (is_active);
create policy "Admins read all areas" on public.delivery_areas
  for select to authenticated using (public.is_staff());
create policy "Owner manages areas" on public.delivery_areas
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy "Anyone reads published FAQs" on public.faqs
  for select using (is_published);
create policy "Admins read all FAQs" on public.faqs
  for select to authenticated using (public.is_staff());
create policy "Owner manages FAQs" on public.faqs
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy "Anyone reads published pages" on public.pages
  for select using (is_published);
create policy "Admins read all pages" on public.pages
  for select to authenticated using (public.is_staff());
create policy "Owner manages pages" on public.pages
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

grant select on public.delivery_options to anon, authenticated;
