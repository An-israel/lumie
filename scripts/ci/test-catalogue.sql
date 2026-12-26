-- CI only: turn the two starter products into clearly artificial test
-- products with complete facts, so they can be published (see
-- 20261223140000_published.sql) and the previews and end-to-end tests have
-- something to show and buy. Never run against production.
update public.products set
  name = 'Test table fan',
  description = 'A test product for automated checks.',
  price_kobo = 1234500,
  images = array['/opengraph-image'],
  specs = specs || '{"runtimes":[{"speed":"Speed 1","hours":9},{"speed":"Speed 2","hours":6},{"speed":"Speed 3","hours":4}],"in_the_box":["Test fan","USB cable"]}'::jsonb,
  stock_on_hand = 25,
  is_published = true
where slug = 'rechargeable-table-fan';

update public.products set
  name = 'Test handheld fan',
  description = 'A test add-on for automated checks.',
  price_kobo = 600000,
  bundle_price_kobo = 500000,
  images = array['/opengraph-image'],
  specs = specs || '{"runtimes":[{"speed":"Speed 1","hours":5}],"in_the_box":["Test handheld fan"]}'::jsonb,
  stock_on_hand = 25,
  is_published = true
where slug = 'handheld-fan';

-- The end-to-end tests cover the shop after launch (every order paid online).
update public.settings set value = 'null'::jsonb where key = 'launch_at';
