-- Undo 20261223160000_promises. Content only: hours and the home line go
-- back to unset (the owner sets them in Admin › Settings), zone delivery
-- times are cleared. The delivery page text is not reverted (edit it in
-- Admin › Content; the original is in 20261222130000_reference_data.sql).
update public.settings set value = 'null'::jsonb where key = 'contact_hours';
update public.delivery_zones set delivery_time_text = null;
