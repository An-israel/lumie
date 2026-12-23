-- Returns and refunds: the owner's rules (2026-12-23), and internal notes
-- moved off the public pages.
--
-- Owner's rules, as given:
--   * If a fan arrives faulty or damaged, WhatsApp us within 7 days with a
--     photo of the item and the box, and we swap it.
--   * No returns for a change of mind.
--   * No warranty beyond this swap.
-- The refunds page matches: no refunds for a change of mind or for faulty
-- items (those are swapped); refunds only where the business already
-- promised them (an order we cancel after payment, a payment that arrives
-- after the order expired). No refund time frame is stated: the owner has
-- not given one.
--
-- Internal notes removed from the public pages, kept here for the owner and
-- their lawyer:
--   returns:  Lawyer to check: that this policy meets the Federal Competition
--             and Consumer Protection Act 2018 (including the right to goods
--             of satisfactory quality and fit for purpose), whatever the
--             returns window is.
--   refunds:  Lawyer to check: refund time frames against the Federal
--             Competition and Consumer Protection Act 2018 and Paystack's
--             merchant terms.
--   delivery: Lawyer to check: wording on failed deliveries and who bears the
--             cost of a second delivery attempt.
--   privacy:  Lawyer to check: cross-border transfer wording (several of
--             these services store data outside Nigeria) and whether a Data
--             Protection Compliance Organisation audit or NDPC registration
--             applies.
--   terms:    Lawyer to check: these terms against the Federal Competition
--             and Consumer Protection Act 2018, the limitation of liability
--             wording (to be added), and governing law and dispute resolution.

update public.pages set is_draft = false, updated_at = now(), body = $md$
## Faulty or damaged on arrival

If your fan arrives faulty or damaged, chat with us on WhatsApp within 7 days of delivery. Send a photo of the item and a photo of the box. We will swap it for the same item.

## Change of mind

We don't accept returns for a change of mind. Please check the product details, or ask us on WhatsApp, before you order.

## Warranty

There is no warranty beyond this swap.
$md$ where slug = 'returns';

update public.pages set is_draft = false, updated_at = now(), body = $md$
## Faulty or damaged items

A fan that arrives faulty or damaged is swapped, not refunded. Chat with us on WhatsApp within 7 days of delivery with a photo of the item and the box. See our [Returns](/returns) page.

## Change of mind

We don't give refunds for a change of mind.

## If we cancel your order

If we cancel an order after you have paid online, for example because the item is out of stock, we refund the full amount to the card or account you paid from, through Paystack.

## Payments taken after an order expired

If a payment reaches us after your order has expired, we will contact you on WhatsApp to either complete the order or refund you in full.
$md$ where slug = 'refunds';

-- Lawyer notes off every public page (recorded above).
update public.pages
set body = regexp_replace(body, E'\\n*> *Lawyer to check:[^\\n]*(\\n>[^\\n]*)*', '', 'g'), updated_at = now()
where body ~* 'lawyer to check';

-- The FAQ about damaged items matches the returns page.
update public.faqs
set answer = 'Chat with us on WhatsApp within 7 days of delivery, with a photo of the item and the box, and we will swap it. See our [Returns](/returns) page.'
where question = 'What if it arrives damaged?';

-- Publish guard: same placeholder list as the site (src/lib/placeholders.ts).
-- "to confirm" only in capitals, so ordinary text like "we call you to
-- confirm your order" can be published.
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
           or p.name || ' ' || p.description ~ 'TO CONFIRM'
           or p.name || ' ' || p.description ~* '(need fact|\mtbc\M|supplier.s figure|to be checked|owner to approve|lawyer to check)'
         then 'remove placeholder text from the name or description' end
  ], null);
$$;
