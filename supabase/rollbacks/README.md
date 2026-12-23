# Rolling back database migrations

Policy (item 55): **roll forward** is the default. A bad migration is fixed by
a new migration, because the hosted database may already hold data written
under the new schema. Use a rollback script only for a migration that was
just applied and is breaking the site.

| Migration | Reversal |
|---|---|
| `20261223100000_launch` | `20261223100000_launch.down.sql` (tested in CI's database job) |
| `20261223110000_hero` | `20261223110000_hero.down.sql` (tested in CI's database job) |
| `20261223130000_api_grants` | `20261223130000_api_grants.down.sql` (tested in CI). Stops automatic grants for future objects; existing table grants stay, because the site needs them. |
| `20261223140000_published` | `20261223140000_published.down.sql` (tested in CI). Drops the flag and the publish guard; products show again whenever available to order. |
| `20261223150000_policies` | `20261223150000_policies.down.sql` (tested in CI). Restores the first publish guard; page text is content and stays (edit in Admin › Content). |
| `20261223160000_promises` | `20261223160000_promises.down.sql` (tested in CI). Clears contact hours and zone delivery times; page text stays. |
| `20261223170000_publish_rule` | `20261223170000_publish_rule.down.sql` (tested in CI). Requires runtime per speed and what's in the box again before publishing. |
| `20261223180000_remove_all` | `20261223180000_remove_all.down.sql` (tested in CI). Drops the button's database function and the archived flag; deleted products are not restored (re-import them). |
| `20261223190000_preorder` | `20261223190000_preorder.down.sql` (tested in CI). Ends the pre-order: pay on delivery works again at once; launch prices are dropped and prices stay as they are. |
| `20261223120000_catalogue` | `20261223120000_catalogue.down.sql` (tested in CI's database job). Drops the supplier links table and the category, order and photo-permission columns: export products first if they matter. |
| `20261222180000_hardening` | `20261222180000_hardening.down.sql` (tested in CI's database job) |
| `20261222170000_pixels` | `20261222170000_pixels.down.sql` (tested in CI's database job) |
| `20261222160000_admin` and earlier | No down script: they create the core tables that hold orders and payments. Reverse with a forward migration, or restore the database (docs/RUNBOOK.md, "Restore the database"). Dropping them would delete business records. |

To roll back the newest migration on the hosted project:

1. Vercel → Deployments → promote the previous deployment (Instant Rollback),
   so no running code depends on the new schema.
2. Supabase → SQL editor: run the `.down.sql` file.
3. Same place: `delete from supabase_migrations.schema_migrations where version = '<timestamp>';`
4. Revert the migration's commit in git, so the next deploy doesn't re-apply it.
