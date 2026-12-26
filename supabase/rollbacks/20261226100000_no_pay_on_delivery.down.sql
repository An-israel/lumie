-- Reverses 20261226100000_no_pay_on_delivery.sql: pay on delivery back on
-- for Lagos zones, and the old FAQ shown again. The rewritten page text
-- (delivery, refunds, privacy) and the home delivery line are not restored;
-- edit them in Admin if pay on delivery ever returns.
update public.feature_flags set enabled = true, description = 'Pay on delivery for Lagos zones' where key = 'cod_enabled';
update public.delivery_zones set cod_allowed = true where state = 'Lagos';
update public.settings
   set description = 'Pay on delivery counts as a Purchase for ads: "created" (when placed) or "delivered" [owner to choose]'
 where key = 'cod_purchase_event';
update public.faqs set is_published = true, updated_at = now() where question ilike '%pay on delivery%';
delete from public.faqs where question = 'How do I pay?';
