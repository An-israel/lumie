-- Step 11: launch readiness. One owner-only function lists what still blocks
-- launch, so the owner sees it in the admin instead of reading code.

-- Same pattern as src/lib/content.ts: [NEED FACT: …], [TO CONFIRM …],
-- [ASK ME …] or a short lower-case [placeholder], but not a Markdown link.
create or replace function public.has_placeholder(p_text text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_text, '') ~ '\[((NEED FACT|TO CONFIRM|ASK ME)[^]]*|[a-z][a-z0-9 /,''-]{1,60})\](?!\()';
$$;

create or replace function public.launch_readiness()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_items jsonb := '[]'::jsonb;
  v_fan public.products;
  v_specs jsonb;
  v_missing text[];
  v_text text;
  v_bundle boolean;
  v_count integer;

begin
  if not public.is_owner() then
    raise exception 'LUMIE:not_allowed';
  end if;

  -- Contact details shown on every page.
  select array_agg(label order by ord) into v_missing
  from (values (1, 'whatsapp_number', 'WhatsApp number'), (2, 'business_email', 'business email'),
               (3, 'contact_hours', 'contact hours'), (4, 'home_delivery_line', 'home delivery line')) as r(ord, key, label)
  left join public.settings s on s.key = r.key
  where s.value is null or s.value = 'null'::jsonb or s.value = '""'::jsonb;
  v_items := v_items || jsonb_build_object('key', 'contact', 'label', 'Contact details', 'ok', v_missing is null,
    'detail', coalesce('Missing: ' || array_to_string(v_missing, ', ') || ' (Settings)', 'Set'));

  -- Email sender and where owner alerts go.
  select array_agg(label order by ord) into v_missing
  from (values (1, 'email_sender', 'sender address'), (2, 'owner_alert_email', 'owner alert email')) as r(ord, key, label)
  left join public.settings s on s.key = r.key
  where s.value is null or s.value = 'null'::jsonb or s.value = '""'::jsonb;
  v_items := v_items || jsonb_build_object('key', 'email', 'label', 'Email addresses', 'ok', v_missing is null,
    'detail', coalesce('Missing: ' || array_to_string(v_missing, ', ') || ' (Settings)', 'Set'));

  -- The table fan: price, photos, every fact on its page.
  select * into v_fan from public.products where type = 'main' and is_active order by created_at limit 1;
  if v_fan.id is null then
    v_items := v_items || jsonb_build_object('key', 'fan', 'label', 'Table fan', 'ok', false, 'detail', 'No active table fan (Products)');
  else
    v_specs := v_fan.specs;
    v_missing := array_remove(array[
      case when v_fan.name like '[%' or public.has_placeholder(v_fan.name) then 'model name' end,
      case when v_fan.price_kobo is null then 'price' end,
      case when cardinality(v_fan.images) = 0 then 'photos' end,
      case when coalesce(v_specs->>'size_inch', '') = '' then 'size' end,
      case when coalesce(v_specs->>'battery_mah', '') = '' then 'battery' end,
      case when coalesce(v_specs->>'charge_time', '') = '' then 'charge time' end,
      case when coalesce(jsonb_array_length(case when jsonb_typeof(v_specs->'in_the_box') = 'array' then v_specs->'in_the_box' end), 0) = 0 then 'what''s in the box' end,
      case when coalesce(v_specs->>'dimensions', '') = '' or coalesce(v_specs->>'weight', '') = '' then 'dimensions and weight' end,
      case when coalesce(v_specs->>'warranty', '') = '' then 'warranty (or "none")' end,
      case when jsonb_typeof(v_specs->'runtimes') is distinct from 'array'
             or jsonb_array_length(v_specs->'runtimes') = 0
             or exists (select 1 from jsonb_array_elements(v_specs->'runtimes') r where r->'hours' is null or r->'hours' = 'null'::jsonb)
           then 'runtime per speed' end,
      case when public.has_placeholder(v_fan.description) then 'description placeholders' end,
      case when v_fan.stock_on_hand = 0 then 'stock count' end
    ], null);
    v_items := v_items || jsonb_build_object('key', 'fan', 'label', 'Table fan', 'ok', cardinality(v_missing) = 0,
      'detail', case when cardinality(v_missing) = 0 then 'Complete' else 'Missing: ' || array_to_string(v_missing, ', ') || ' (Products)' end);
  end if;

  -- The handheld fan, only if the bundle is switched on.
  select enabled into v_bundle from public.feature_flags where key = 'bundle_enabled';
  if coalesce(v_bundle, false) then
    select count(*) into v_count from public.products
    where type = 'addon' and is_active and price_kobo is not null and bundle_price_kobo is not null
      and cardinality(images) > 0 and not public.has_placeholder(name) and not public.has_placeholder(description);
    v_items := v_items || jsonb_build_object('key', 'handheld', 'label', 'Handheld fan (bundle)', 'ok', v_count > 0,
      'detail', case when v_count > 0 then 'Complete' else 'Needs name, prices and a photo, or switch the bundle off (Products, Settings)' end);
  end if;

  -- Policies and other pages: written, approved, no placeholders.
  select string_agg(title, ', ' order by title) into v_text from public.pages
  where is_published and (btrim(body) = '' or is_draft or public.has_placeholder(body));
  v_items := v_items || jsonb_build_object('key', 'pages', 'label', 'Policy pages', 'ok', v_text is null,
    'detail', coalesce('Not ready (empty, draft or placeholders): ' || v_text || ' (Content)', 'All approved'));

  select count(*) into v_count from public.faqs
  where is_published and (public.has_placeholder(question) or public.has_placeholder(answer));
  v_items := v_items || jsonb_build_object('key', 'faqs', 'label', 'FAQ answers', 'ok', v_count = 0,
    'detail', case when v_count = 0 then 'No placeholders' else v_count || ' answer(s) still have placeholders (Content)' end);

  -- Delivery: every active zone needs a fee and a delivery time.
  select string_agg(name, ', ' order by sort_order) into v_text from public.delivery_zones
  where is_active and (fee_kobo is null or coalesce(btrim(delivery_time_text), '') = '');
  v_items := v_items || jsonb_build_object('key', 'zones', 'label', 'Delivery zones', 'ok', v_text is null,
    'detail', coalesce('Fee or delivery time missing: ' || v_text || ' (Delivery zones)', 'All active zones complete'));

  -- Ads: once a pixel is set, the pay-on-delivery Purchase rule must be chosen.
  if exists (select 1 from public.settings where key in ('meta_pixel_id', 'tiktok_pixel_id') and value is not null and value <> 'null'::jsonb and value <> '""'::jsonb) then
    v_items := v_items || jsonb_build_object('key', 'ads', 'label', 'Ads tracking', 'ok',
      exists (select 1 from public.settings where key = 'cod_purchase_event' and value is not null and value <> 'null'::jsonb),
      'detail', 'Choose when a pay-on-delivery order counts as a Purchase (Settings, Ads tracking)');
  end if;

  -- Owner sign-in is protected by an authenticator app (checked by is_owner's aal2 rule).
  select count(*) into v_count from public.profiles where role = 'owner' and is_active;
  v_items := v_items || jsonb_build_object('key', 'owners', 'label', 'Owner accounts', 'ok', v_count >= 1,
    'detail', v_count || ' active owner(s)');

  return v_items;
end;
$$;

revoke all on function public.launch_readiness() from public, anon;
grant execute on function public.launch_readiness() to authenticated;
revoke all on function public.has_placeholder(text) from public, anon, authenticated;
