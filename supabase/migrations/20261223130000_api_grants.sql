-- Explicit table access for the API roles.
--
-- Supabase projects created from late 2026 no longer give the API roles
-- (anon, authenticated, service_role) access to new tables in the public
-- schema automatically. Every migration before this one relied on that, so
-- the site got "permission denied for table ..." on a new project.
--
-- Safe to grant: every table here has row-level security, and its policies
-- (not these grants) decide which rows each role can see or change. Both views
-- use security_invoker, so they apply the caller's policies too. TRUNCATE is
-- not granted to the public roles because row-level security does not cover it.
-- Functions keep their own grants: the sensitive ones are revoked from the
-- public roles and run only by the server's service_role.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to anon, authenticated;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Keep the deliberate exceptions.
revoke all on public.product_sources from anon;
revoke all on public.admin_customers from anon;

-- Tables, sequences and functions added by later migrations get the same.
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
