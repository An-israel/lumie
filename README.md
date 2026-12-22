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
