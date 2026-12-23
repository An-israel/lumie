-- Publish rule, as the owner set it on 2026-12-23 for the new catalogue:
-- a product can be published once it has a price, at least one photo and no
-- placeholder or internal-note text. Runtime per speed and what's in the box
-- are no longer required; the product page shows those rows only when they
-- are filled in.
create or replace function public.product_publish_missing(p public.products)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array_remove(array[
    case when p.price_kobo is null then 'price' end,
    case when coalesce(array_length(p.images, 1), 0) = 0 then 'photo' end,
    case when p.name ~ '\[' or p.description ~ '\[[^]]*\]([^(]|$)'
           or p.name || ' ' || p.description ~ 'TO CONFIRM'
           or p.name || ' ' || p.description ~* '(need fact|\mtbc\M|supplier.s figure|to be checked|owner to approve|lawyer to check)'
         then 'remove placeholder text from the name or description' end
  ], null);
$$;
