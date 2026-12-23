-- Undo 20261223130000_api_grants: stop granting future objects automatically.
-- The grants on existing tables stay: removing them would take the site
-- offline on projects that need them (see the migration's comment).
alter default privileges in schema public revoke select, insert, update, delete on tables from anon, authenticated;
alter default privileges in schema public revoke all on tables from service_role;
alter default privileges in schema public revoke usage, select on sequences from anon, authenticated;
alter default privileges in schema public revoke all on sequences from service_role;
alter default privileges in schema public revoke execute on functions from service_role;
