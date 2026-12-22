-- Reference data the store needs in every environment (production too):
-- delivery zones and fees, areas, placeholder products, settings, feature
-- flags, FAQ and policy drafts. Supabase does not run seed.sql against a
-- hosted project, so this lives in a migration. Every statement only adds
-- what is missing and never overwrites anything edited in the admin.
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
  ('Ibadan',           'Oyo',   null,   null, false, false, 80)
on conflict (name) do nothing;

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
join public.delivery_zones z on z.name = a.zone
on conflict (name) do nothing;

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
   '', 0, null)
on conflict (slug) do nothing;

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
                                         'Home page delivery line [owner to confirm next-day is true for every Lagos zone]')
on conflict (key) do nothing;

insert into public.feature_flags (key, enabled, description) values
  ('cod_enabled',          true,  'Pay on delivery for Lagos zones'),
  ('bundle_enabled',       true,  'Handheld fan bundle card in the cart'),
  ('ogun_ibadan_delivery', false, 'Prepaid delivery to Ogun and Ibadan (needs fees first)'),
  ('paystack_refund_api',  false, 'Trigger refunds through the Paystack API (needs owner approval)'),
  ('daily_summary_email',  false, 'Morning summary email to the owner (ask the owner)'),
  ('consent_banner',       true,  'Ask for consent before loading ad pixels (NDPA 2023)'),
  ('paystack_enabled',     false, 'Online payment with Paystack (switched on in step 6, once keys are set)')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Policy pages: drafts for the owner to review (content written in step 3).
-- ---------------------------------------------------------------------------
insert into public.pages (slug, title, body, is_draft) values
  ('delivery', 'Delivery',         '', true),
  ('returns',  'Returns',          '', true),
  ('refunds',  'Refunds',          '', true),
  ('privacy',  'Privacy policy',   '', true),
  ('terms',    'Terms of sale',    '', true)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- FAQ. Answers use only facts the owner has supplied; anything missing shows
-- as [NEED FACT: ...]. {{fee:<area>}} is replaced with the live delivery fee
-- for that area when the page renders, so fees in answers never go stale.
-- ---------------------------------------------------------------------------
insert into public.faqs (question, answer, sort_order, show_on_product)
select question, answer, sort_order, show_on_product from (values
  ('Which rechargeable fan lasts longest?',
   $q$How long a rechargeable fan lasts depends on the speed you use and the battery size. The Lumie [model name] has a [NEED FACT: battery capacity] mAh battery and runs for:

- Speed 1: [NEED FACT: hours]
- Speed 2: [NEED FACT: hours]
- Speed 3: [NEED FACT: hours]

Use a lower speed overnight to make the charge last longer.$q$, 10, false),

  ('Rechargeable fan for sleeping during power cuts',
   $q$The Lumie [model name] is made for nights when the light goes. On its lowest speed it runs for [NEED FACT: hours on Speed 1], and it has a built-in LED light so you are not left in the dark. Charge it while power is on, then switch it on when NEPA takes light.$q$, 20, false),

  ('How many hours does a rechargeable fan last?',
   $q$On a full charge the Lumie [model name] runs for [NEED FACT: Speed 1 hours] on Speed 1, [NEED FACT: Speed 2 hours] on Speed 2 and [NEED FACT: Speed 3 hours] on Speed 3. Higher speeds use more battery.$q$, 30, true),

  ('Can I pay on delivery in Lagos?',
   $q$Yes. Pay on delivery is available for every Lagos area on our delivery list. You pay the rider in cash or by transfer when your fan arrives. We confirm every order with you on WhatsApp before we send it out.

If your Lagos area is not on the list, you can still order with pay on delivery: we will confirm the delivery fee with you on WhatsApp before dispatch.

Pay on delivery is not available outside Lagos (Ogun and Ibadan are prepaid only).$q$, 40, true),

  ('How much is delivery to Lekki / Ikeja / Ikorodu?',
   $q$Delivery fees depend on your area:

- Lekki Phase 1, Victoria Island and Ikoyi: {{fee:Lekki Phase 1}}
- Ikeja and Maryland: {{fee:Ikeja}}
- Ikorodu and Alimosho: {{fee:Ikorodu}}

Pick your area at checkout or in the delivery checker on the product page to see your exact fee before you order.$q$, 50, false),

  ('How long does it take to charge?',
   $q$A full charge takes [NEED FACT: charge time].$q$, 60, true),

  ('Does it have a light?',
   $q$Yes. The Lumie [model name] has a built-in LED light.$q$, 70, false),

  ('Can it charge from a power bank or solar?',
   $q$[NEED FACT: whether it charges from a power bank or solar, and the charging port type]$q$, 80, false),

  ('What if it arrives damaged?',
   $q$Chat with us on WhatsApp as soon as you notice the problem, with a photo of the fan and the box. [NEED FACT: returns and replacement policy for damaged items]$q$, 90, false),

  ('Do you deliver to Ogun or Ibadan?',
   $q$We deliver to Ibadan and to [NEED FACT: Ogun towns covered]. Orders outside Lagos are prepaid only: pay online with card, bank transfer or USSD through Paystack. Delivery fee: [NEED FACT: Ogun and Ibadan delivery fees].$q$, 100, false)
) as v(question, answer, sort_order, show_on_product)
where not exists (select 1 from public.faqs);

-- ---------------------------------------------------------------------------
-- Policy drafts for the owner to review (shown with "DRAFT: owner to
-- approve" until is_draft is switched off in the admin). They promise nothing
-- the owner has not approved; open points are marked [NEED FACT: ...] and
-- points for a lawyer are marked "Lawyer to check".
-- ---------------------------------------------------------------------------
update public.pages set body = $p$
## Where we deliver

We deliver across Lagos, and prepaid to Ibadan and [NEED FACT: Ogun towns covered]. Choose your area at checkout to see the fee before you order.

| Area | Fee | Pay on delivery |
|---|---|---|
| Victoria Island, Ikoyi, Lekki Phase 1 | {{fee:Victoria Island}} | Yes |
| Yaba, Surulere | {{fee:Yaba}} | Yes |
| Ikeja, Maryland | {{fee:Ikeja}} | Yes |
| Ajah, Sangotedo | {{fee:Ajah}} | Yes |
| Ikorodu, Alimosho | {{fee:Ikorodu}} | Yes |
| Epe, Badagry | {{fee:Epe}} | Yes |
| Ogun State | [NEED FACT: fee] | No, prepaid only |
| Ibadan | [NEED FACT: fee] | No, prepaid only |

**Area not listed?** You can still order with pay on delivery. We will confirm the delivery fee with you on WhatsApp before we dispatch. We never charge a fee you have not agreed to.

## How long delivery takes

[NEED FACT: delivery time per zone]

## Before we dispatch

We confirm every order with you on WhatsApp before it leaves us. If we cannot reach you within [NEED FACT: confirmation time limit], the order may be cancelled.

## Pay on delivery

Available only in Lagos. Pay the rider in cash or by bank transfer when your order arrives.

> Lawyer to check: wording on failed deliveries and who bears the cost of a second delivery attempt.
$p$ where slug = 'delivery' and body = '';

update public.pages set body = $p$
## Returns

[NEED FACT: returns policy: how many days, condition of the item, who pays return delivery, and how to start a return]

## Damaged or faulty on arrival

Chat with us on WhatsApp as soon as you notice the problem and send a photo of the item and the box. [NEED FACT: what we do for damaged or faulty items: replacement, repair or refund, and the time limit]

## Warranty

[NEED FACT: warranty terms. If there is no warranty, this section will say so and make no warranty claims.]

> Lawyer to check: that this policy meets the Federal Competition and Consumer Protection Act 2018 (including the right to goods of satisfactory quality and fit for purpose), whatever the returns window is.
$p$ where slug = 'returns' and body = '';

update public.pages set body = $p$
## Prepaid orders (Paystack)

If a prepaid order is cancelled before dispatch, or a return is accepted under our returns policy, we refund the amount paid to the card or account you paid from through Paystack. [NEED FACT: refund time frame and whether the delivery fee is refunded]

## Pay on delivery orders

If you paid the rider and a return is accepted under our returns policy, we refund by bank transfer. [NEED FACT: refund time frame]

## Payments taken after an order expired

If a payment reaches us after your order has expired, we will contact you on WhatsApp to either complete the order or refund you in full.

> Lawyer to check: refund time frames against the Federal Competition and Consumer Protection Act 2018 and Paystack's merchant terms.
$p$ where slug = 'refunds' and body = '';

update public.pages set body = $p$
This policy explains what personal data Lumie collects, why, and your rights under the Nigeria Data Protection Act 2023 (NDPA).

## Who we are

Lumie ([NEED FACT: registered business name and address]) is the data controller. Contact: [NEED FACT: business email].

## What we collect and why

| Data | Why | Lawful basis |
|---|---|---|
| Name, phone and WhatsApp number, delivery address, landmark, delivery note | To deliver your order and confirm it with you on WhatsApp | Performance of a contract |
| Email address (optional for pay on delivery) | To send order and payment emails | Performance of a contract |
| Payment status and Paystack reference (never your card details) | To confirm payment and handle refunds | Performance of a contract; legal obligation |
| Messages you send through the contact form | To reply to you | Legitimate interest |
| Anonymous visit statistics (a hashed session code, no personal data) | To improve the store | Legitimate interest |
| Meta and TikTok pixels, only if you agree | To measure and improve our adverts | Consent |

We never store card details; Paystack handles all payment information.

## Who we share it with

Only the services that run the store: Supabase (database), Vercel (hosting), Paystack (payments), Resend (email), and Meta and TikTok (adverts, only with your consent). [NEED FACT: delivery partner, if customer details are shared with one]

> Lawyer to check: cross-border transfer wording (several of these services store data outside Nigeria) and whether a Data Protection Compliance Organisation audit or NDPC registration applies.

## Pixels and consent

Advertising pixels load only after you agree in the consent banner. You can change your choice at any time from the link in the footer.

## How long we keep it

[NEED FACT: retention period for order records, for example the period required for tax and accounting records]

## Your rights

You can ask to see, correct or delete your data, object to its use, or withdraw consent, by contacting [NEED FACT: business email]. You can also complain to the Nigeria Data Protection Commission.
$p$ where slug = 'privacy' and body = '';

update public.pages set body = $p$
These terms apply when you buy from Lumie ([NEED FACT: registered business name]).

## Prices and payment

Prices are in naira and include [NEED FACT: whether VAT is included]. The delivery fee for your area is shown before you place your order, and the total you see at checkout is the total you pay. You can pay online through Paystack (card, bank transfer or USSD), or on delivery in Lagos.

## Your order

Placing an order is an offer to buy. We confirm every order with you on WhatsApp before dispatch. We may cancel an order if an item is out of stock, if we cannot confirm it with you, or if a price was shown in error; if you paid, we refund you in full.

## Product information

We describe our products as accurately as we can, using only figures we have checked. [NEED FACT: whether runtime figures are tested by Lumie]

## Delivery, returns and refunds

See our Delivery, Returns and Refunds pages.

> Lawyer to check: these terms against the Federal Competition and Consumer Protection Act 2018, the limitation of liability wording (to be added), and governing law and dispute resolution.
$p$ where slug = 'terms' and body = '';

-- Home page media (uploaded in the admin; the poster shows until then).
insert into public.settings (key, value, description) values
  ('hero_video_mp4',  'null', 'Hero video, MP4 H.264, 720p or lower, under about 1.5 MB'),
  ('hero_video_webm', 'null', 'Hero video, WebM version'),
  ('hero_poster',     'null', 'Hero poster image (WebP), shown before the video loads')
on conflict (key) do nothing;
