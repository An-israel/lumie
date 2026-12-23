# Lumie

Online store for rechargeable LED table fans in Lagos, Nigeria. Custom build:
Next.js (App Router, TypeScript strict) on Vercel, Supabase (Postgres, Auth,
Storage, RLS), Paystack, Resend.

> Status: built and tested (steps 1–10 of 12); launch steps are in
> `docs/LAUNCH.md`. See `docs/CHANGELOG.md`.

## Local development

Requirements: Node 22+, Docker (for the local Supabase stack).

```sh
npm install
cp .env.example .env.local        # then fill in the values printed by the next command
npx supabase start                # local Postgres, Auth, Storage; applies migrations and seed
npm run dev                       # http://localhost:3000
```

`npx supabase start` prints the local API URL, anon key and service role key
for `.env.local`.

## Checks

| Command | What it runs |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | Next route types + `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:db` | Database tests against the local Supabase database |
| `npm run build` | Production build |

CI runs all of these on every pull request and push to `main`
(`.github/workflows/ci.yml`).

## Project layout

```
src/app/            routes (pages, API route handlers)
src/lib/            money, phone, order status, env, logging, Supabase clients
src/proxy.ts        request ids (Next.js 16 "proxy", formerly middleware)
supabase/migrations schema, RLS policies and database functions
supabase/seed.sql   delivery zones and fees, placeholder products, settings
supabase/tests/     database tests (plain SQL)
tests/unit/         unit tests
docs/               changelog, design notes, engineering checklist
```

## Rules that the code enforces

- Every amount is an integer in **kobo**; totals are calculated only in the
  database (`create_order`), never from browser input.
- Delivery fees live in the database and only the owner can change them; every
  change is written to the audit log.
- Pay on delivery is offered only for Lagos zones, and the database rejects it
  anywhere else.
- Secret keys are server-only (`src/lib/env.ts`); only `NEXT_PUBLIC_*` values
  reach the browser.

## Paystack setup (test mode first)

You create the Paystack account; the code never does. Steps:

1. Sign up at paystack.com and stay in **Test Mode** (toggle in the
   dashboard).
2. Settings → API Keys & Webhooks:
   - copy the **test secret key** (`sk_test_…`) into Vercel → Project →
     Settings → Environment Variables as `PAYSTACK_SECRET_KEY`
     (Preview and Production). It is never shown in the browser.
   - set **Test Webhook URL** to
     `https://<your-domain>/api/webhooks/paystack`
   - set **Test Callback URL** to your site address (each payment also
     sends its own return address, so this is only a fallback).
3. Copy the **test public key** (`pk_test_…`) into the admin settings
   (`paystack_public_key`); it is not secret.
4. Set `CRON_SECRET` in Vercel (any random 32+ characters). Vercel Cron
   sends it to `/api/cron/reconcile-payments` daily at 00:10 UTC
   (01:10 Lagos).
5. Turn on the `paystack_enabled` feature flag. "Pay now" appears at
   checkout only when the flag is on **and** a key is set.
6. Pay with Paystack's test card or test transfer, then check the order
   shows **Paid** and the webhook shows 200 in Paystack → Settings →
   Webhooks logs.

Live keys go in only after the owner's written go-ahead (same steps with
`sk_live_…` and the **Live** webhook URL).

How payments are recorded:

- Only the signed webhook (`x-paystack-signature`, HMAC SHA-512 of the raw
  body) or reconciliation, each after **Verify Transaction** confirms the
  amount, currency (NGN), reference and status, can mark an order paid.
  The return page never does.
- Unpaid orders are released after `payment_expiry_minutes` by a pg_cron
  job inside the database (`lumie-expire-unpaid-orders`, every minute).
- Problems (unknown reference, wrong amount, paid after expiry, paid
  twice) become `reconciliation_flags` for the admin.
- CI runs the whole flow against a stand-in Paystack
  (`scripts/mock-paystack`); real test keys are the final check.

## Resend setup (emails)

You create the Resend account; the code never does.

1. Sign up at resend.com. **Domains → Add domain**: use a sending
   subdomain of the Lumie domain, for example `mail.<domain>` (keeps the
   main domain's reputation separate), region closest to you.
2. Add the DNS records Resend shows at your domain registrar. They look
   like this, but **copy the exact names and values from Resend**: the
   DKIM key is unique to your account and the region changes the host.

   | Type | Name (host) | Value | Purpose |
   |---|---|---|---|
   | TXT | `resend._domainkey.mail` | `p=MIGfMA0…` (from Resend) | DKIM: proves the email is yours |
   | MX | `send.mail` | `feedback-smtp.<region>.amazonses.com`, priority 10 | Bounce handling (Resend's SPF domain) |
   | TXT | `send.mail` | `v=spf1 include:amazonses.com ~all` | SPF: allows Resend to send |
   | TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:<your-email>` | DMARC: start with `p=none`, move to `p=quarantine` after two clean weeks |

   Wait for Resend to show the domain as **Verified** (minutes to a few
   hours).
3. **API Keys → Create**: permission "Sending access", restricted to that
   domain. Put it in Vercel as `RESEND_API_KEY` (server-only).
4. **Webhooks → Add endpoint**: `https://<domain>/api/webhooks/resend`,
   events `email.delivered`, `email.bounced`, `email.complained`,
   `email.delivery_delayed`. Copy the signing secret (`whsec_…`) into
   Vercel as `RESEND_WEBHOOK_SECRET`.
5. In the admin settings set `email_sender` (for example
   `orders@mail.<domain>`), `owner_alert_email` (where owner alerts go)
   and `business_email` (customers' replies go here).

Until the key and sender are set, emails are logged as **skipped** and
nothing else is affected.

## Background worker schedule

Emails and payment re-checks run from the `jobs` queue. The app runs the
queue straight after each request that adds to it; the safety net is a
database job (pg_cron + pg_net) that calls `/api/cron/jobs` every minute.
It needs two secrets in Supabase (SQL editor, once per project):

```sql
select vault.create_secret('https://<domain>', 'lumie_site_url');
select vault.create_secret('<the same value as CRON_SECRET in Vercel>', 'lumie_cron_secret');
```

Failed jobs retry with backoff and, after 8 attempts, move to
`dead_letter_jobs` for the admin to retry.

A nightly database job (00:15 UTC) rolls up the funnel counts and deletes
raw funnel events after 90 days and ad-matching data after 30 days.

## Admin setup (`/admin`)

Supabase settings to change in the dashboard of the Lumie project (the
local `supabase/config.jsonc` already has them):

1. **Authentication → Sign In / Providers → Email**: turn off
   **Allow new users to sign up**. Staff are invited from `/admin/staff`.
   Set **minimum password length** to 10.
2. **Authentication → Multi-Factor**: turn on **TOTP (authenticator app)**
   (free on every plan). The owner must use it; staff may.
3. **Authentication → URL Configuration**: Site URL `https://<domain>`;
   add `https://<domain>/admin/**` to the redirect URLs.
4. **Authentication → Emails → Templates**: replace the **Invite user** and
   **Reset password** templates with `supabase/templates/invite.html` and
   `supabase/templates/recovery.html` (their links go to
   `/admin/auth/confirm`, which checks the token on the server).
   Supabase's built-in mailer sends only a few emails an hour; that is
   enough for inviting a handful of staff. (Sending these through Resend
   is possible later, with your approval.)

Create the first owner, once:

1. **Authentication → Users → Add user**: your email and a strong password,
   with **Auto Confirm User** ticked.
2. In the **SQL editor**: `select public.bootstrap_owner('<your email>', '<your name>');`
   (it refuses if an owner already exists).
3. Sign in at `/admin/login`, scan the QR code with an authenticator app
   and enter the code.

Roles: the **owner** can do everything; **staff** handle orders,
confirmations, dispatch, cash collection and stock counts, and cannot change
prices, fees, content or settings. The database enforces this too (row-level
security, an owner check on every admin function, and two-factor required
for owner powers), and every change is written to the audit log.

## Ads tracking setup (Meta and TikTok)

Nothing is tracked until you add the IDs, and then only for visitors who tap
**Accept** on the cookie banner (Nigeria Data Protection Act 2023). With no
pixel ID set, the banner doesn't appear.

You create the accounts; nothing here signs you up for anything.

**Meta**
1. In [Events Manager](https://business.facebook.com/events_manager), create a
   **Web** data source (pixel) for the store. Copy its **Pixel ID** (digits).
2. In the pixel's **Settings → Conversions API → Generate access token**.
   This token is secret.
3. Vercel → Project → Settings → Environment Variables:
   `META_CAPI_ACCESS_TOKEN` = the token (Production only). Redeploy.
4. `/admin/settings` → **Ads tracking**: paste the Pixel ID.

**TikTok**
1. In TikTok Ads Manager → **Tools → Events → Web events**, create a pixel
   with **Events API** (manual setup). Copy the **Pixel ID** (letters and digits).
2. In the pixel's **Settings → Events API → Generate access token**. Secret.
3. Vercel: `TIKTOK_EVENTS_ACCESS_TOKEN` = the token. Redeploy.
4. `/admin/settings` → **Ads tracking**: paste the Pixel ID.

**Choose when pay on delivery counts as a Purchase** (same page): when the
order is placed, or when it's delivered. Until you choose, pay-on-delivery
orders send no Purchase. Online payments always count when Paystack confirms
them.

**Check it works** (and screenshot it for the handover):
1. Meta: Events Manager → your pixel → **Test events**. Copy the test code
   into **Meta test event code** in `/admin/settings`, open the store in the
   browser Meta shows you, accept cookies, and go product → cart → checkout →
   order. You should see PageView, ViewContent, AddToCart, InitiateCheckout,
   AddPaymentInfo and Purchase, with the Purchase marked as received from
   both browser and server and **deduplicated**.
2. TikTok: Events Manager → your pixel → **Test events**, same steps with
   the **TikTok test event code**. The Pixel Helper extension shows the
   browser events. TikTok calls Purchase "CompletePayment".
3. Clear both test codes afterwards, or test events keep going to the test tab.

What is sent: browser events carry no personal data. The server-side
Purchase carries the order value, products, a hashed (SHA-256) email and
phone, IP address, browser type and the platforms' own cookies, only for
customers who accepted. That data is kept 30 days, then deleted. Both
copies of a Purchase share one event id (`purchase-<order number>`), so
each platform counts it once.

## Backups

Supabase keeps daily backups on paid plans; turn on **point-in-time
recovery** (Supabase → Database → Backups) if your plan allows. On top of
that, a weekly GitHub Action (`.github/workflows/backup.yml`) keeps a copy
outside Supabase:

1. GitHub → the repository → Settings → Secrets and variables → Actions → New secret:
   - `SUPABASE_DB_URL`: Supabase → Connect → **Direct connection** string
     (with the database password filled in).
   - `BACKUP_PASSPHRASE`: a long random passphrase. Save it in your password
     manager; without it a backup can't be opened.
2. Actions → "Weekly backup" → **Run workflow** once to check it.

Every Sunday it dumps the database and the list of stored files, restores
them into a fresh database to prove the backup works, encrypts it (the
repository is public, so it is never stored unencrypted) and keeps it for 90
days. Restoring is in `docs/RUNBOOK.md`.

## Docker

For local development or hosting outside Vercel (`Dockerfile`,
`docker-compose.yml`). The Supabase stack comes from the Supabase CLI:

```bash
npx supabase start              # local database, auth, storage
cp .env.example .env.local      # fill in the keys `supabase start` printed
set -a; . ./.env.local; set +a
docker compose up --build       # http://127.0.0.1:3000
```

CI builds the image and checks the container on every push.

## Production database

Migrations reach the hosted Supabase project through a manual GitHub Action,
**Deploy database** (`.github/workflows/deploy-database.yml`), never by hand:

1. Repository secrets: `SUPABASE_ACCESS_TOKEN` (supabase.com → Account →
   Access Tokens), `SUPABASE_PROJECT_REF` (Project Settings → General),
   `SUPABASE_DB_PASSWORD`.
2. Actions → Deploy database → Run workflow. "Dry run" (the default) lists
   what would be applied; untick it to apply.

Optional: GitHub → Settings → Environments → `production` → Required
reviewers, so every run waits for your approval.

## Operations

- `docs/LAUNCH.md`: going live, step by step.
- Admin → Launch checklist: what's still missing on the site.
- `node scripts/launch/check.mjs https://<domain>`: checks every public page
  for placeholders, SEO tags, structured data, security headers and health.

- `docs/ENGINEERING.md`: the 111-item production checklist, targets (SLOs),
  monitoring, measurements and costs.
- `docs/RUNBOOK.md`: monitoring setup, incidents, restoring, rotating keys, DNS.
- `docs/POSTMORTEM_TEMPLATE.md`: for writing up incidents.
- `supabase/rollbacks/`: how to reverse a migration.
- `node scripts/load/measure.mjs https://<domain>`: latency and throughput.
