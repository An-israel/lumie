-- Undo 20261223150000_policies: the publish guard goes back to its first
-- version. Page and FAQ text is content, not structure, and is not reverted
-- (the owner edits it in Admin › Content; the old text is in
-- 20261222130000_reference_data.sql).
create or replace function public.product_publish_missing(p public.products)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array_remove(array[
    case when p.price_kobo is null then 'price' end,
    case when coalesce(array_length(p.images, 1), 0) = 0 then 'photo' end,
    case when jsonb_typeof(p.specs -> 'runtimes') is distinct from 'array'
           or jsonb_array_length(p.specs -> 'runtimes') = 0
           or exists (select 1 from jsonb_array_elements(p.specs -> 'runtimes') r
                      where jsonb_typeof(r -> 'hours') is distinct from 'number')
         then 'runtime per speed' end,
    case when jsonb_typeof(p.specs -> 'in_the_box') is distinct from 'array'
           or not exists (select 1 from jsonb_array_elements_text(p.specs -> 'in_the_box') b where btrim(b) <> '')
         then 'what''s in the box' end,
    case when p.name ~ '\[' or p.description ~ '\[[^]]*\]([^(]|$)'
           or p.name || ' ' || p.description ~* '(need fact|to confirm|\mtbc\M|supplier.s figure|to be checked)'
         then 'remove placeholder text from the name or description' end
  ], null);
$$;
