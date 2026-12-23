-- Honest promises (owner, 2026-12-23).
--   * Hours: "WhatsApp replies 9 AM to 9 PM, every day" (replaces "Open 24/7").
--   * Delivery time per area, as given by the owner:
--       Island (VI, Ikoyi, Lekki Phase 1), Yaba, Surulere, Ikeja, Maryland,
--       Ajah, Sangotedo: same day or next day
--       Ikorodu, Alimosho: 1 to 2 days
--       Epe, Badagry: 2 days
--   * No "next-day" claim for all of Lagos.
-- Ogun State and Ibadan stay switched off and are no longer mentioned on the
-- delivery page until the owner gives the towns and fees.

update public.settings set value = to_jsonb('WhatsApp replies 9 AM to 9 PM, every day'::text),
  description = 'Hours shown in the footer and on the contact page'
where key = 'contact_hours';

update public.settings set value = to_jsonb('Delivery across Lagos in 2 days or less, same day or next day in many areas. Pay when it arrives.'::text),
  description = 'Home page delivery line. Keep it true for every Lagos area (see the delivery times per zone).'
where key = 'home_delivery_line';

update public.delivery_zones set delivery_time_text = 'Same day or next day'
where name in ('Island', 'Mainland central', 'Ikeja', 'Ajah');
update public.delivery_zones set delivery_time_text = '1 to 2 days' where name = 'Outer mainland';
update public.delivery_zones set delivery_time_text = '2 days' where name = 'Far Lagos';

update public.pages set updated_at = now(), body = $md$
## Where we deliver

We deliver across Lagos. Choose your area at checkout to see the fee before you order.

| Area | Fee | Delivery time | Pay on delivery |
|---|---|---|---|
| Victoria Island, Ikoyi, Lekki Phase 1 | {{fee:Victoria Island}} | Same day or next day | Yes |
| Yaba, Surulere | {{fee:Yaba}} | Same day or next day | Yes |
| Ikeja, Maryland | {{fee:Ikeja}} | Same day or next day | Yes |
| Ajah, Sangotedo | {{fee:Ajah}} | Same day or next day | Yes |
| Ikorodu, Alimosho | {{fee:Ikorodu}} | 1 to 2 days | Yes |
| Epe, Badagry | {{fee:Epe}} | 2 days | Yes |

**Area not listed?** You can still order with pay on delivery. We will confirm the delivery fee with you on WhatsApp before we dispatch. We never charge a fee you have not agreed to.

## Before we dispatch

We confirm every order with you on WhatsApp before it leaves us.

## Pay on delivery

Available only in Lagos. Pay the rider in cash or by bank transfer when your order arrives.
$md$ where slug = 'delivery';
