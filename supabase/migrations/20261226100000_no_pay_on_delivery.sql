-- No pay on delivery (owner, 2026-12-26).
-- Every order is paid online with Paystack when it is placed; then it is
-- confirmed on WhatsApp, packed and delivered. Pay on delivery caused
-- confusion, so it is switched off everywhere:
--   * feature flag cod_enabled off and every zone's cod_allowed off, so
--     create_order refuses pay on delivery and unlisted-area orders;
--   * customer-facing text that promised it is rewritten. Past pay-on-delivery
--     orders keep their data and still show correctly in Admin.
-- Nothing is deleted: the old FAQ is hidden.

update public.feature_flags set enabled = false where key = 'cod_enabled';
update public.feature_flags set description = 'Pay on delivery (switched off for good: every order is paid online)'
 where key = 'cod_enabled';
update public.delivery_zones set cod_allowed = false where cod_allowed;

-- Home page line under the buttons: drop the pay-on-delivery promise.
update public.settings
   set value = to_jsonb(trim(regexp_replace(value #>> '{}', '\s*,?\s*(and )?(you )?pay when it arrives\.?', '', 'gi')))
 where key = 'home_delivery_line'
   and (value #>> '{}') ~* 'pay when it arrives';
update public.settings
   set value = to_jsonb(rtrim(value #>> '{}', ',') || '.')
 where key = 'home_delivery_line'
   and (value #>> '{}') !~ '\.$'
   and length(value #>> '{}') > 0;

update public.settings
   set value = 'null', description = 'Not used: pay on delivery is switched off'
 where key = 'cod_purchase_event';

-- FAQ: hide the pay-on-delivery answer, add how paying works.
update public.faqs set is_published = false, updated_at = now()
 where question ilike '%pay on delivery%';
insert into public.faqs (question, answer, sort_order, is_published)
select 'How do I pay?',
       $q$You pay online with Paystack when you place your order. Once it is paid, we confirm your order with you on WhatsApp, then we deliver it to your address.

We don't take pay on delivery. Your delivery fee depends on your area and is shown at checkout before you pay. If your area isn't on the list, chat with us on WhatsApp and we'll tell you the fee.$q$,
       40, true
 where not exists (select 1 from public.faqs where question = 'How do I pay?');

-- Delivery page: no pay-on-delivery column or section.
update public.pages set updated_at = now(), body = $md$
## Where we deliver

We deliver across Lagos. Choose your area at checkout to see the fee before you pay.

| Area | Fee | Delivery time |
|---|---|---|
| Victoria Island, Ikoyi, Lekki Phase 1 | {{fee:Victoria Island}} | Same day or next day |
| Yaba, Surulere | {{fee:Yaba}} | Same day or next day |
| Ikeja, Maryland | {{fee:Ikeja}} | Same day or next day |
| Ajah, Sangotedo | {{fee:Ajah}} | Same day or next day |
| Ikorodu, Alimosho | {{fee:Ikorodu}} | 1 to 2 days |
| Epe, Badagry | {{fee:Epe}} | 2 days |

**Area not listed?** Chat with us on WhatsApp and we'll tell you the delivery fee for your area.

## Paying

You pay online with Paystack when you place your order, with the delivery fee included. We don't take pay on delivery.

## Before we dispatch

Once your order is paid, we confirm it with you on WhatsApp before it leaves us.
$md$
 where slug = 'delivery' and body ilike '%pay on delivery%';

-- Refunds page: remove the pay-on-delivery section.
update public.pages set updated_at = now(),
       body = regexp_replace(body, E'## Pay on delivery orders\\n\\n[^\\n]*\\n\\n', '', 'g')
 where slug = 'refunds' and body like '%## Pay on delivery orders%';

-- Privacy page: email is no longer optional.
update public.pages set updated_at = now(),
       body = replace(body, 'Email address (optional for pay on delivery)', 'Email address')
 where slug = 'privacy' and body like '%optional for pay on delivery%';
