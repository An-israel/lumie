# Engineering notes

The full 111-item production checklist (section 15 of the brief) is completed
in step 10. Decisions made so far:

| Topic | Decision | Where |
|---|---|---|
| Money | Integers in kobo; totals only in `create_order` | `supabase/migrations/20261222100200_orders.sql`, `src/lib/money.ts` |
| Idempotency | Unique `idempotency_key` plus an advisory lock per key | `create_order` |
| Overselling | Product rows locked `FOR UPDATE` in id order before reserving | `create_order`, `_apply_stock` |
| Optimistic locking | `version` column bumped by trigger; updates filter on it | core migration |
| Queue | `jobs` table, `SKIP LOCKED` claims, exponential backoff with jitter, dead-letter table | ops migration |
| Events | Domain events written in the same transaction as the change (outbox) and queued by trigger | orders and ops migrations |
| Rate limiting | Postgres fixed-window limiter (no extra service) | `rate_limit_hit` |
| Metrics growth | Daily rollup plus 90-day retention instead of partitioning (item 31) | `rollup_metrics` |
| Clock | All timestamps from `now()` in the database | every migration |
| Runtime | Node.js for every route: Next.js 16 with Cache Components does not support the edge runtime export for routes, so health checks run on Node (item 89 deviation) | `src/app/api/health` |
| Middleware | Next.js 16 renamed middleware to `proxy` | `src/proxy.ts` |
| Data model refinement | `awaiting_payment` added as an order status so unpaid Paystack orders never enter the WhatsApp confirmation queue | orders migration |
| Reference data | Zones, fees, settings, flags, FAQ and policy drafts live in an idempotent migration (not seed.sql, which hosted projects never run); it only inserts what is missing | `supabase/migrations/20261222130000_reference_data.sql` |
| Order privacy | Sequential order numbers plus a per-order `access_token` for the thank-you page; tracking needs number and phone and returns stages only | orders migration, `src/lib/orders/customer.ts`, `src/app/(site)/track` |
| Cache freshness | Server actions use `updateTag`; route handlers and jobs use `revalidateTag(tag, { expire: 0 })` via `POST /api/v1/revalidate` so prices, fees and stock are never served stale | `src/lib/checkout/actions.ts`, `src/app/api/v1/revalidate` |
| Rate limits | Orders 10 per 10 min, quotes and cart checks 120 per min, tracking 10 per min per visitor and 20 per hour per order, contact 5 per hour | `src/lib/rate-limit.ts` and callers |
