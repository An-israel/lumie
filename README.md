# Lumie

Online store for rechargeable LED table fans in Lagos, Nigeria. Custom build:
Next.js (App Router, TypeScript strict) on Vercel, Supabase (Postgres, Auth,
Storage, RLS), Paystack, Resend.

> Status: foundation (step 2 of 12). Public pages, cart, checkout, payments,
> emails and the admin follow. See `docs/CHANGELOG.md`.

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
