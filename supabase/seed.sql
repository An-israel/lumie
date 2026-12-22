-- Seed data. Fees are the exact figures from the brief (section 4), stored in
-- kobo. Anything the owner has not supplied yet is NULL or a clearly marked
-- [placeholder]; NULL prices and fees block ordering until they are filled in.

-- ---------------------------------------------------------------------------
-- Delivery zones and areas
-- ---------------------------------------------------------------------------
insert into public.delivery_zones (name, state, fee_kobo, delivery_time_text, cod_allowed, is_active, sort_order) values
  ('Island',           'Lagos', 150000, null, true,  true,  10),
  ('Mainland central', 'Lagos', 180000, null, true,  true,  20),
  ('Ikeja',            'Lagos', 200000, null, true,  true,  30),
  ('Ajah',             'Lagos', 300000, null, true,  true,  40),
  ('Outer mainland',   'Lagos', 350000, null, true,  true,  50),
  ('Far Lagos',        'Lagos', 500000, null, true,  true,  60),
  -- Prepaid only. Fees and Ogun towns are still to come from the owner, so
  -- these zones stay inactive (and unselectable) until then.
  ('Ogun State',       'Ogun',  null,   null, false, false, 70),
  ('Ibadan',           'Oyo',   null,   null, false, false, 80);

insert into public.delivery_areas (zone_id, name, aliases, sort_order)
select z.id, a.name, a.aliases, a.sort_order
from (values
  ('Island',           'Victoria Island', array['VI', 'V.I', 'V/I'],                        1),
  ('Island',           'Ikoyi',           array[]::text[],                                   2),
  ('Island',           'Lekki Phase 1',   array['Lekki Ph 1', 'Lekki 1', 'Lekki Phase One'], 3),
  ('Mainland central', 'Yaba',            array[]::text[],                                   1),
  ('Mainland central', 'Surulere',        array[]::text[],                                   2),
  ('Ikeja',            'Ikeja',           array[]::text[],                                   1),
  ('Ikeja',            'Maryland',        array[]::text[],                                   2),
  ('Ajah',             'Ajah',            array[]::text[],                                   1),
  ('Ajah',             'Sangotedo',       array[]::text[],                                   2),
  ('Outer mainland',   'Ikorodu',         array[]::text[],                                   1),
  ('Outer mainland',   'Alimosho',        array[]::text[],                                   2),
  ('Far Lagos',        'Epe',             array[]::text[],                                   1),
  ('Far Lagos',        'Badagry',         array[]::text[],                                   2),
  ('Ibadan',           'Ibadan',          array[]::text[],                                   1)
) as a(zone, name, aliases, sort_order)
join public.delivery_zones z on z.name = a.zone;

-- ---------------------------------------------------------------------------
-- Products (placeholders until the owner supplies the facts)
-- ---------------------------------------------------------------------------
insert into public.products (slug, name, type, price_kobo, bundle_price_kobo, specs, description, stock_on_hand, low_stock_threshold) values
  ('rechargeable-table-fan', '[model name]', 'main', null, null,
   '{
      "size_inch": null,
      "battery_mah": null,
      "light": "Built-in LED light",
      "runtimes": [
        {"speed": "Speed 1", "hours": null},
        {"speed": "Speed 2", "hours": null},
        {"speed": "Speed 3", "hours": null}
      ],
      "runtime_tested_by_lumie": false,
      "charge_time": null,
      "in_the_box": [],
      "dimensions": null,
      "weight": null,
      "warranty": null
    }'::jsonb,
   '', 0, null),
  ('handheld-fan', '[handheld model name]', 'addon', null, null,
   '{"specs": []}'::jsonb,
   '', 0, null);

-- ---------------------------------------------------------------------------
-- Settings and feature flags
-- ---------------------------------------------------------------------------
insert into public.settings (key, value, description) values
  ('business_name',          '"Lumie"',  'Store name'),
  ('whatsapp_number',        'null',     'Business WhatsApp in +234 format [my business number]'),
  ('business_email',         'null',     'Business email [TO CONFIRM]'),
  ('contact_hours',          'null',     'Contact hours [TO CONFIRM]'),
  ('email_sender',           'null',     'Resend sender, e.g. orders@<domain> [TO CONFIRM]'),
  ('meta_pixel_id',          'null',     'Meta Pixel ID'),
  ('tiktok_pixel_id',        'null',     'TikTok Pixel ID'),
  ('paystack_public_key',    'null',     'Paystack public key (secret key stays in env vars)'),
  ('payment_expiry_minutes', '30',       'Minutes an unpaid Paystack order holds stock [30 minutes, confirm with owner]'),
  ('announcement',           'null',     'Announcement line shown above the header'),
  ('home_delivery_line',     '"Next-day delivery in Lagos, pay when it arrives."',
                                         'Home page delivery line [owner to confirm next-day is true for every Lagos zone]');

insert into public.feature_flags (key, enabled, description) values
  ('cod_enabled',          true,  'Pay on delivery for Lagos zones'),
  ('bundle_enabled',       true,  'Handheld fan bundle card in the cart'),
  ('ogun_ibadan_delivery', false, 'Prepaid delivery to Ogun and Ibadan (needs fees first)'),
  ('paystack_refund_api',  false, 'Trigger refunds through the Paystack API (needs owner approval)'),
  ('daily_summary_email',  false, 'Morning summary email to the owner (ask the owner)'),
  ('consent_banner',       true,  'Ask for consent before loading ad pixels (NDPA 2023)');

-- ---------------------------------------------------------------------------
-- Policy pages: drafts for the owner to review (content written in step 3).
-- ---------------------------------------------------------------------------
insert into public.pages (slug, title, body, is_draft) values
  ('delivery', 'Delivery',         '', true),
  ('returns',  'Returns',          '', true),
  ('refunds',  'Refunds',          '', true),
  ('privacy',  'Privacy policy',   '', true),
  ('terms',    'Terms of sale',    '', true);
