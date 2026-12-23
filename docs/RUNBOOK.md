# Lumie runbook

What to do when something goes wrong, and how to set up the pieces that watch
for it. Keep this file current; link it from every alert.

- **Admin:** `https://<domain>/admin` (System page: queue, failed jobs, email log)
- **Hosting:** Vercel → Project → Deployments, Logs, Observability, Cron Jobs
- **Database:** Supabase → the Lumie project → Logs, Reports, Database → Backups
- **Payments:** Paystack dashboard → Transactions, Settings → Webhooks (logs)
- **Email:** Resend → Emails, Logs, Webhooks

## Who gets alerts (on-call)

| Alert | Goes to | From |
|---|---|---|
| Site down, SSL certificate expiring | Owner alert email | Uptime monitor (below) |
| Failed jobs, stuck queue, emails failing, reconciliation not running | Owner alert email (`owner_alert_email` setting) | The app, at most once a day per kind |
| Weekly backup failed | The GitHub account that owns the repository | GitHub Actions |
| Deploy failed | The Vercel account owner | Vercel |

**Escalation contact:** `[NEED FACT: name and phone of the developer to call if the owner can't fix it]`.
For a payment problem, Paystack support is in their dashboard (Support).

## Monitoring setup (one-time, needs your accounts)

1. **Vercel Analytics and Speed Insights:** Vercel → Project → Analytics →
   Enable, and Speed Insights → Enable. The code is already in place and
   only runs on Vercel.
2. **Uptime monitor:** create a free account at UptimeRobot or Better Stack.
   Add two HTTPS monitors, checked every 1–5 minutes, alerting the owner
   alert email:
   - `https://<domain>/`, expecting status 200;
   - `https://<domain>/api/health`, expecting status 200 (this one also
     checks the database and Storage).

   Turn on the SSL-expiry alert (14 days). Vercel renews certificates by
   itself, so this alert means something is wrong with the domain's DNS.
3. **Vercel Firewall:** Project → Firewall: keep the managed protection on.
   If checkout is ever flooded, add a rate-limit rule for `/checkout` and
   `/api/*` (per IP, e.g. 60 requests a minute).

## Incidents

First steps for any incident:

1. Note the time and what you saw. Screenshots help.
2. If customers are affected for more than a few minutes, put a short line
   in the **announcement** (Admin → Content), e.g. "Online payment is down,
   pay on delivery still works", and post the same on WhatsApp Status.
3. Work through the matching section below.
4. Afterwards, write a postmortem ([POSTMORTEM_TEMPLATE.md](POSTMORTEM_TEMPLATE.md)) for anything
   customers noticed.

### Site down

- Check the [Vercel status](https://www.vercel-status.com) and
  [Supabase status](https://status.supabase.com) pages.
- `https://<domain>/api/health/live` fails → the app itself is down: Vercel →
  Deployments. If the last deploy broke it, **Instant Rollback** to the one
  before (three dots → Promote).
- `/api/health/live` works but `/api/health` is 503 → a dependency is down;
  the JSON says which (database or storage). See "When a provider is down".
- The domain doesn't resolve → DNS (below), or the domain registration expired.

### Paystack failing, or webhooks not arriving

- Paystack dashboard → Settings → Webhooks → logs: are deliveries failing?
  - 401 means the secret key in Vercel doesn't match the dashboard mode (test or live).
  - 403 means the IP allow-list is on (`PAYSTACK_WEBHOOK_IP_ALLOWLIST=on`) and Paystack
    sent from a new IP. Turn it off until the list is updated.
  - Timeouts or 5xx: check Vercel → Logs for `paystack webhook` lines.
- Missed webhooks are recovered: reconciliation runs nightly (00:10 UTC), and
  the payment check job re-verifies each new payment. To recover sooner,
  run reconciliation now:
  `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/reconcile-payments`.
- Paystack itself down: turn off the `paystack_enabled` switch (Admin →
  Settings) so checkout offers pay on delivery only (Lagos). Turn it back on
  when Paystack recovers.
- Customers charged but showing unpaid: Admin → Payments → flags. Never mark
  paid by hand without checking the transaction in Paystack.

### Emails not sending

- Admin → System → Email log: look at the status and error.
  - "skipped: Resend is not configured" → `RESEND_API_KEY` is missing in Vercel.
  - "skipped: No sender address" → set `email_sender` in Admin → Settings.
  - "failed" with 401/403 → the API key was revoked; make a new one (Rotate a key).
  - "failed" with 422 about the domain → the sending domain lost verification;
    Resend → Domains shows which DNS record is wrong.
  - "bounced" or "complained" → that address is suppressed on purpose.
- Failed sends retry automatically; ones that give up are in Admin → System →
  Failed jobs. Fix the cause, then **Retry**.

### Wrong delivery fee showing

- Admin → Delivery zones: check the zone's fee and that the area is in the
  right zone. Every change is in Admin → Audit log (who and when).
- Saving a zone refreshes the cached pages at once. If a page still shows the
  old fee, force a refresh:
  `curl -X POST -H "Authorization: Bearer $CRON_SECRET" -H "content-type: application/json" -d '{"tags":["zones","settings"]}' https://<domain>/api/v1/revalidate`.
- Orders already placed keep the fee they were placed with. Correct an
  affected order by contacting the customer; never edit totals in the database.

### Stock wrong

- Admin → Products shows on hand, reserved and available. Reserved is held by
  unpaid online orders (released after the payment time limit) and by open orders.
- Count the shelf, then set the count in Admin → Products (staff can do this).
  The change is audited.
- If reserved never goes down: check the expiry job runs (Supabase → Database →
  Cron Jobs → `lumie-expire-unpaid-orders`, last run).

### Pixel not firing

- With no pixel ID in Admin → Settings → Ads tracking, nothing loads, by design.
- Pixels load only for visitors who tapped **Accept**. Clear the site's cookies,
  reload, accept, and check with Meta Pixel Helper / TikTok Pixel Helper.
- Server-side Purchase missing: Vercel → Logs, search `server-side purchase`.
  Check `META_CAPI_ACCESS_TOKEN` / `TIKTOK_EVENTS_ACCESS_TOKEN` are set (Admin →
  Settings shows "access token set") and the pay-on-delivery rule is chosen.
  Failed sends are in Admin → System → Failed jobs (`pixels.purchase`).
- A browser ad blocker hides the browser events; the server-side Purchase still arrives.

### Background jobs not running (queue stuck alert)

- Supabase → Database → Cron Jobs: `lumie-run-jobs` should run every minute.
  If it fails with an auth error, the vault secrets are wrong: see README
  "Background worker schedule".
- Run the worker by hand:
  `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/jobs`.

## When a provider is down

| Down | What still works | What to do |
|---|---|---|
| Supabase | Cached public pages (home, product shell, FAQ, policies) keep serving | Announce it; checkout and admin show an error until it's back. Nothing to restore: Supabase recovers the database. |
| Vercel | Nothing (the site is on Vercel) | Wait for Vercel status. For a long outage, the Docker image can run elsewhere (README, Docker). |
| Paystack | Pay on delivery (Lagos) | Turn off `paystack_enabled`. |
| Resend | Everything; emails wait in the queue | Nothing; they send when Resend is back. |
| Meta or TikTok | Everything | Nothing; Purchase events retry from the queue. |

## Restore the database

Targets: **RPO 24 hours** (at most a day of data lost), **RTO 4 hours** (back
within four hours). With Supabase point-in-time recovery enabled, RPO is minutes.

**A. From Supabase's own backups (first choice).**
1. Supabase → Database → Backups. Pick the latest good backup (or a point in
   time, with PITR) and **Restore**. The project is unavailable for a while.
2. Afterwards, check Admin → Orders shows the latest orders, and run
   reconciliation (Paystack section) to recover payments made after the backup.

**B. From the weekly off-site backup (if the Supabase project is lost).**
1. GitHub → the repository → Actions → "Weekly backup" → the latest run →
   download the artifact `lumie-backup-<run>`.
2. Decrypt: `gpg --decrypt lumie-backup-<date>.tar.gz.gpg > backup.tar.gz && tar xzf backup.tar.gz`
   (the passphrase is the `BACKUP_PASSPHRASE` you saved).
3. Create a new Supabase project in the same region. In its SQL editor, or with psql and
   the new project's direct connection string:
   ```
   psql "$NEW_DB_URL" --single-transaction -v ON_ERROR_STOP=1 \
     -f backup/roles.sql -f backup/schema.sql \
     -c "set session_replication_role = replica" -f backup/data.sql
   ```
4. Recreate the Storage bucket files: `backup/storage-files.csv` lists every
   file. Product photos and the hero video must be uploaded again from your
   originals (the list shows what's needed).
5. Point Vercel at the new project (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`), redo the Supabase settings in the README
   (Admin setup, Background worker schedule), redeploy, and run reconciliation.

Every weekly backup is restore-tested automatically, and CI tests the same
scripts on every push. A full drill (step B into a throwaway project) once a
quarter is worth the hour.

## Rotate a key

Rotate a key at once if it may have leaked, and otherwise yearly. After changing
any Vercel variable, **redeploy** (Deployments → Redeploy) for it to take effect.

| Key | Where to make a new one | Where it goes | Notes |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY`, anon key | Supabase → Project Settings → API Keys (create new secret / publishable keys, or rotate the JWT secret) | Vercel | Rotating the JWT signing key signs everyone out of the admin. Update the vault secret too if it holds a key. |
| `PAYSTACK_SECRET_KEY` | Paystack → Settings → API Keys → Generate new | Vercel | The webhook signature uses this key, so webhooks fail until Vercel has the new one. Do it at a quiet time. |
| `RESEND_API_KEY` | Resend → API Keys → Create, then delete the old one | Vercel | |
| `RESEND_WEBHOOK_SECRET` | Resend → Webhooks → the endpoint → rotate secret | Vercel | |
| `META_CAPI_ACCESS_TOKEN` | Events Manager → pixel → Settings → Generate access token | Vercel | |
| `TIKTOK_EVENTS_ACCESS_TOKEN` | TikTok Events Manager → pixel → Settings → Generate access token | Vercel | |
| `CRON_SECRET` | Any new random 32+ characters | Vercel **and** the Supabase vault secret `lumie_cron_secret` | `select vault.update_secret((select id from vault.secrets where name = 'lumie_cron_secret'), '<new>');` |
| `SESSION_HASH_SALT` | Any new random 32+ characters | Vercel | Only resets funnel visitor grouping for the day. |
| `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` | Supabase database password reset; a new passphrase | GitHub → Settings → Secrets | Keep old passphrases: older backups still need them. |
| Admin passwords | `/admin/forgot` | | Owner: also re-enrol the authenticator app if the phone is lost (another owner, or Supabase → Auth → user → remove factor). |

## DNS records

At the domain registrar (names are relative to the Lumie domain):

| Type | Name | Value | For |
|---|---|---|---|
| A | `@` | `76.76.21.21` (check Vercel → Domains, which shows the exact value) | Website |
| CNAME | `www` | `cname.vercel-dns.com` (as Vercel shows) | Website |
| TXT, MX | `resend._domainkey.mail`, `send.mail`, `_dmarc` | As in the README "Resend setup" (copy exact values from Resend) | Email: DKIM, SPF, DMARC |

Add the domain in Vercel → Project → Domains first; it tells you the records and
issues the certificate. Keep `www` redirecting to the main domain (Vercel option).
