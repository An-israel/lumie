# Engineering notes

How Lumie meets the brief's 111-item production checklist (section 15), the
reliability targets, how the parts are observed, and what was measured.

- **BUILD**: implemented in this repository.
- **PLATFORM**: provided by Vercel or Supabase; configured and documented here.
- **NOT NEEDED**: doesn't apply to a one-shop site of this size; the note says
  what would make it worth adopting.
- **N/A**: the brief's template mentions a feature Lumie doesn't have
  (authors, reviewers, downloads, publishing); noted so nothing is silently skipped.

Operational procedures are in [RUNBOOK.md](RUNBOOK.md); incidents are written up with
[POSTMORTEM_TEMPLATE.md](POSTMORTEM_TEMPLATE.md).

## The 111 items

### Traffic, caching and delivery

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 1 | Rate limiting | BUILD | `src/lib/rate-limit.ts` (`rate_limit_hit` in Postgres) | Admin login (10/15 min per visitor, 5 per email), password reset, order creation (10/10 min), cart and quote checks, Paystack initialisation (10/10 min), tracking (10/min per visitor, 20/hour per order), contact form (5/hour), funnel beacon. These are server actions, so the visitor sees "please wait a few minutes" instead of a raw 429; no public mutating route handler exists to return one. Fails open (logged) if the limiter itself is down. No Upstash needed. |
| 2 | Caching | BUILD | `'use cache'` + `cacheTag` in `src/lib/data/catalog.ts`; `next.config.ts` | Public pages are static shells (Partial Prerendering) with cached data; every `/api/*` response is `Cache-Control: no-store`. `unstable_cache` is superseded by `'use cache'` in Next 16. |
| 3 | Load balancing | PLATFORM | Vercel | |
| 4 | Reverse proxies | PLATFORM | Vercel edge network | TLS termination, compression, HTTP/2-3 and caching happen at Vercel's edge before the app. |
| 5 | API gateway | BUILD | `src/proxy.ts`; `src/lib/server-auth.ts`, `src/lib/same-origin.ts`, `src/lib/admin/action.ts` | One entry layer gives every request an id and refreshes admin sessions; shared helpers do auth (cron secret, admin roles), rate limits, zod validation, logging and error shaping. No separate gateway product. |
| 6 | CI/CD | BUILD + PLATFORM | `.github/workflows/ci.yml`; Vercel Git integration | Every push and PR: install, lint, typecheck, unit tests, `npm audit`, migrations from scratch, database lint and tests, rollback round trip, build, Lighthouse, screenshots, Playwright end-to-end against local Supabase, backup/restore check, Docker build. Vercel builds a preview per PR and deploys `main` to production; database migrations go out through the manual **Deploy database** workflow (dry run first). CI also runs the launch check (`scripts/launch/check.mjs`). |
| 7 | Docker | BUILD | `Dockerfile`, `docker-compose.yml`, `.dockerignore` | Standalone Next.js server, non-root, health check, secrets only at run time (build secret for the prerender). CI builds the image and checks the container answers `/api/health/ready`. The Supabase stack runs through the Supabase CLI (it manages its own containers). |
| 8 | Kubernetes | NOT NEEDED | | One stateless web app on a serverless platform. Would only matter if Lumie left Vercel for its own servers at large scale. |
| 9 | Service discovery | NOT NEEDED | | A single app talking to fixed hosted services. |
| 10 | Circuit breakers | BUILD | `src/lib/circuit-breaker.ts` | Around Paystack, Resend, Meta and TikTok calls: after 5 failures the service is skipped for 60 s and the work stays in the queue for retry. |
| 11 | Timeouts | BUILD | `AbortSignal.timeout` in `src/lib/paystack/client.ts`, `src/lib/email/resend.ts`, `src/lib/pixels/server.ts`, both Supabase server clients; health checks 3 s | Every external call and database request gives up after 10 s (health checks 3 s). Postgres function bodies are short; job leases expire after 120 s. |
| 12 | Retries | BUILD | `jobs` queue (`fail_job`), `src/lib/db-retry.ts` | Emails, payment verification, ad events and domain events retry from the queue; order creation retries on deadlock or serialization failure (safe: idempotency key). Paystack and Resend retry their own webhooks. |
| 13 | Exponential backoff | BUILD | `fail_job` (ops migration), `withDbRetry` | Queue: exponential with jitter, up to 8 attempts. Database retry: 100–450 ms jittered. |
| 14 | Idempotency | BUILD | `create_order` (idempotency key + advisory lock), unique `payments.reference`, `record_payment`, job `dedupe_key`, `email_log.dedupe_key`, pixel dedupe keys | Double taps and network retries return the same order; a payment can't be applied twice; every job and email runs once per key. Download counting: N/A. |

### Asynchronous work and events

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 15 | Message queues | BUILD | `jobs` table, `claim_jobs` (`SKIP LOCKED`), `src/lib/jobs/worker.ts` | Emails, payment checks, ad events, domain events. Runs right after the request that queued work, and every minute from pg_cron. |
| 16 | Pub/Sub | BUILD | Supabase Realtime; `src/components/admin/realtime-orders.tsx` | Admin gets live notices for new orders, payments received or failed, reconciliation problems and contact messages (RLS applies to the feed). |
| 17 | Event-driven architecture | BUILD | `domain_events` (outbox written in the same transaction), `src/lib/email/events.ts`, `src/lib/pixels/server.ts` | `order.created`, `payment.succeeded`, `payment.failed`, `order.confirmed`, `order.dispatched`, `order.delivered`, `order.cancelled` (+ `order.awaiting_confirmation`) drive emails and server-side ad events. Stock moves and audit rows happen inside the same transaction as the change (stronger than via the queue). |
| 18 | Distributed transactions | BUILD | `orphaned_media` + `/api/cron/cleanup-media`; outbox pattern | Database and Storage can't share a transaction, so uploads go first and rows refer to them after; anything uploaded but never saved is deleted after two days. Side effects (email, ads) leave via the outbox, never mid-transaction. |
| 19 | Saga pattern | BUILD | `create_order` → `startPayment` → webhook `record_payment` → events; `expire_unpaid_orders` | Each step has its compensation: unpaid orders expire and release stock; a payment after expiry is flagged for refund; a failed Paystack start keeps the order with a retry button. |
| 20 | Dead-letter queue | BUILD | `dead_letter_jobs`; Admin → System (owner only) | After 8 attempts; the owner can retry or see the error. The owner gets an email while it isn't empty (item 62). |
| 21 | Cron jobs | BUILD | pg_cron (`lumie-run-jobs` every minute, `lumie-expire-unpaid-orders` every minute, `lumie-rollup-metrics` nightly); `vercel.json` (reconciliation, daily summary, media cleanup) | Queue, metrics roll-up and retention, abandoned-order expiry, orphaned uploads, Paystack reconciliation, owner summary. Weekly backup: GitHub Actions (`backup.yml`). Reviewer reminders: N/A. |
| 22 | WebSockets | PLATFORM | Supabase Realtime | Used by item 16. |
| 23 | Long polling | NOT NEEDED | | Realtime reconnects by itself; if the socket is blocked, admin pages still show current data on every load, and the Paystack "confirming" page refreshes itself. |
| 24 | Server-sent events | NOT NEEDED | | No bulk uploads to report progress on (photos upload one at a time with a busy state); Realtime covers live updates. |

### Database

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 25 | Indexing | BUILD | migrations | Every foreign key; `orders(number)` unique, `phone`, `status`, `created_at`, `expires_at` (partial); `payments(reference)` unique; `metrics_events(created_at)`; trigram indexes for admin search. |
| 26 | Query optimisation | BUILD | see [Measurements](#measurements) | Pages select named columns; aggregates are RPCs (`admin_overview`, `admin_funnel`, `admin_queue_stats`) and the `admin_customers` view. `EXPLAIN ANALYZE` on 20,000 orders: all hot queries use indexes. |
| 27 | N+1 queries | BUILD | admin orders list, order detail, cart pricing | Nested selects (`orders` → `delivery_areas` → `delivery_zones`) and `in (...)` lookups; no per-row queries. Checked in the plans below (one query per list). |
| 28 | Connection pooling | PLATFORM | Supabase | The app talks to Supabase over its HTTP API (PostgREST), which pools connections itself; no direct Postgres connections from serverless functions. The pooled string is only for tools. |
| 29 | Read replicas | NOT NEEDED | | Supabase offers them on paid plans if reads ever outgrow one database. |
| 30 | Sharding | NOT NEEDED | | Orders for one shop fit a single Postgres for many years. |
| 31 | Partitioning | BUILD (alternative) | `rollup_metrics` | Retention and roll-up instead: raw funnel events kept 90 days, daily totals forever. Partition `metrics_events` only if it passes tens of millions of rows. |
| 32 | Replication | PLATFORM | Supabase | |
| 33 | Leader election | NOT NEEDED | | Scheduled tasks take a Postgres lease instead (item 38). |
| 34 | CAP theorem | Documented | | One Postgres in one region, favouring consistency: stock, payments and order state are never eventually consistent. If the database is unreachable, writes fail clearly rather than diverge. |
| 35 | Eventual consistency | Documented | | Cached public pages after an admin change: expired immediately (`expire: 0`), so the next visit is fresh. Funnel numbers: today's are live, earlier days roll up at 00:15 UTC. Emails and ad events: seconds after the change (queue). Admin live notices: about a second. |
| 36 | Optimistic locking | BUILD | `version` columns + `bump_version`; admin actions | Products, zones, areas, settings, pages, FAQs, orders. A stale save shows "Someone else edited this. Reload." |
| 37 | Pessimistic locking | BUILD | `claim_jobs` (`FOR UPDATE SKIP LOCKED`); `create_order` locks product rows | |
| 38 | Distributed locks | BUILD | `pg_try_advisory_xact_lock` in `expire_unpaid_orders`; `claim_cron` leases (`src/lib/ops/cron.ts`) | Each scheduled task runs once even if fired twice; a crashed run's lease expires. |
| 39 | Race conditions | BUILD | unique constraints (order number, idempotency key, Paystack reference, product slug); atomic stock updates; e2e "last unit" test | Owner bootstrap refuses if an owner exists (the "last Super Admin" equivalent). |
| 40 | Deadlocks | BUILD | `create_order` locks products in id order; `withDbRetry` | Short transactions, consistent lock order, retry on `40P01`/`40001`. |

### Runtime health

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 41 | Memory leaks | BUILD | | Uploads go browser → Supabase Storage, never through the app; no file buffering; module state is limited to cached clients and circuit-breaker counters. |
| 42 | Garbage collection | Documented | | Covered by 41: no large in-memory objects; serverless instances are short-lived. |
| 43 | Thread safety | Documented | | One thread per instance, many instances at once: all shared state (stock, locks, queue, rate limits) lives in Postgres. Circuit-breaker counts are per instance on purpose. |
| 44 | Backpressure | BUILD | `claim_jobs` batches of 10 within a 45 s budget; `ImageManager` | The worker never takes more than it can finish; photos upload one at a time. Bulk uploads: N/A. |

### Scaling and delivery

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 45 | Autoscaling | PLATFORM | Vercel | |
| 46 | Horizontal scaling | PLATFORM | Vercel | The app is stateless (item 43). |
| 47 | Vertical scaling | PLATFORM | Supabase → Project Settings → Compute | Upgrade the compute size if database CPU stays high (Supabase → Reports). |
| 48 | CDN | PLATFORM | Vercel CDN; Supabase Storage CDN | |
| 49 | Edge caching | BUILD | Next.js headers (`s-maxage` + `stale-while-revalidate` on static shells), images `max-age=31536000` on upload, `/api/*` `no-store`, `/admin` `private, no-store` | Measured: home sends `Cache-Control: s-maxage=86400, stale-while-revalidate=518400`. |
| 50 | Cache invalidation | BUILD | `expireNow` tags: `products`, `zones`, `settings`, `faqs`, `pages` | Admin edits, orders (stock), cancellations and deliveries expire the affected tags; home, product, FAQ, delivery and sitemap read those tags. |

### Releases

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 51 | Feature flags | BUILD | `feature_flags`; Admin → Settings → Switches | Pay on delivery, bundle, Ogun/Ibadan, Paystack, daily summary, etc. Locked flags (Paystack refund API) need your go-ahead. |
| 52 | Blue-green | PLATFORM | Vercel immutable deployments | A new build only receives traffic once it is ready; the old one stays for rollback. |
| 53 | Canary releases | NOT NEEDED | | Preview deployments per PR are the staff test step; Vercel rolling releases are a paid feature. |
| 54 | Rolling deployments | PLATFORM | Vercel | |
| 55 | Rollbacks | BUILD | Vercel Instant Rollback; `supabase/rollbacks/` | Down scripts for the newest migrations, run and re-applied in CI; earlier ones roll forward (README there). Previous product photos stay in Storage until unused for two days. |
| 56 | Health checks | BUILD | `/api/health` | Database and Storage, 200 or 503 with per-dependency latency. |
| 57 | Liveness / readiness | BUILD | `/api/health/live`, `/api/health/ready`; Docker `HEALTHCHECK` | |

### Observability

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 58 | Monitoring | BUILD + your accounts | `@vercel/analytics`, `@vercel/speed-insights` (root layout, only on Vercel) | Turn both on in Vercel → Analytics / Speed Insights. External uptime monitor on `/` and `/api/health`: RUNBOOK "Monitoring setup" (needs your free account). |
| 59 | Logging | BUILD | `src/lib/logger.ts` (pino JSON) | Request id on every line (`x-request-id` from `src/proxy.ts`); phone, email, address, tokens and secrets redacted. |
| 60 | Distributed tracing | BUILD (OpenTelemetry) | `src/instrumentation.ts` (`@vercel/otel`); spans per queue job | Requests, rendering and every outgoing call (Supabase, Paystack, Resend, Meta, TikTok) are traced. Sentry: not added. It needs an account; I'll add it on your approval. |
| 61 | Metrics | BUILD + PLATFORM | Admin → System (queue depth, oldest wait, failed jobs, email log), Admin overview (business metrics, funnel); Vercel Observability (latency, error rate) | |
| 62 | Alerts | BUILD + your accounts | `src/lib/ops/alerts.ts` | Owner email (once a day per kind) when: dead-letter not empty, queue stuck >15 min, 3+ email failures in an hour, reconciliation not run for 2 days. Site down and certificate expiry: external uptime monitor (a down site can't email). Backup failure: GitHub emails the owner. Error-rate spikes: Vercel Observability alerts (Pro) or the uptime monitor. |
| 63 | SLOs | Documented | [below](#slos-slis-and-error-budget) | |
| 64 | SLIs | Documented | [below](#slos-slis-and-error-budget) | |
| 65 | Error budgets | Documented | [below](#slos-slis-and-error-budget) | |
| 66 | Observability | Documented | [below](#how-it-fits-together) | |

### Security

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 67 | Secrets management | BUILD + PLATFORM | Vercel env vars, GitHub secrets, `.env.example`; RUNBOOK "Rotate a key" | Server-only secrets are read via `serverEnv()` (`server-only` import); only `NEXT_PUBLIC_*` reach the browser. Rotation steps for every key in the runbook. |
| 68 | IAM | BUILD | RLS on every table; `is_staff()`/`is_owner()` (owner needs `aal2`); `admin_*` SECURITY DEFINER functions revoked from public | Service role only in server code (`src/lib/supabase/admin.ts`, `server-only`). Staff can't change prices, fees, content or settings (enforced in the database). |
| 69 | OAuth | NOT NEEDED | | Admin is invite-only with email, password and an authenticator app; "Sign in with Google" would add a second way in for no benefit. Customers don't have accounts. (Authors/reviewers: N/A.) |
| 70 | JWT rotation | PLATFORM | Supabase Auth with `@supabase/ssr` (session refreshed in `src/proxy.ts`) | Short-lived access tokens, rotating refresh tokens. Signing-key rotation: RUNBOOK "Rotate a key". |
| 71 | TLS | PLATFORM | Vercel; `Strict-Transport-Security` (2 years, preload) | `upgrade-insecure-requests` in the CSP on https. |
| 72 | Encryption at rest | PLATFORM | Supabase (AES-256 disks and backups) | Backups we make ourselves are AES-256 encrypted before storage (`backup.yml`). |
| 73 | Encryption in transit | PLATFORM | | HTTPS to Vercel, Supabase, Paystack, Resend, Meta, TikTok; Realtime over WSS. |
| 74 | WAF | PLATFORM | Vercel Firewall | RUNBOOK "Firewall": enable the managed rules, and add a rate rule for `/checkout` and `/api/*` if abused. |
| 75 | DDoS protection | PLATFORM | Vercel (automatic) | Plus item 1 rate limits. |
| 76 | CORS | BUILD | No CORS headers anywhere (browsers block cross-site reads); `isSameOrigin` on the funnel beacon | Webhooks are signed; cron and revalidate need the bearer secret. No public read API exists yet (item 102). |
| 77 | CSRF | BUILD | Server Actions' built-in origin check; SameSite=Lax cookies; `src/lib/same-origin.ts` | Every state change from pages is a Server Action; the one route handler pages POST to checks `Origin`. |
| 78 | SQL injection | BUILD | Supabase client and RPCs only; `set search_path = ''` on every function | No string-built SQL (the one dynamic `execute` in `admin_schema_version` has no input). |
| 79 | XSS | BUILD | `sanitize-html` on markdown (`src/lib/content.ts`); CSP in `next.config.ts` | CSP without nonces on purpose: nonces would make every page dynamic and lose Partial Prerendering (Next.js CSP guide). Scripts limited to our origin plus the two pixel hosts; no frames, objects or foreign form targets. e2e tests fail on any CSP violation. JSON-LD is serialised with `<` escaped. |
| 80 | SSRF | BUILD | Fixed hosts only: Paystack, Resend, Meta, TikTok, Supabase | The server never fetches a user-supplied URL; stand-in API URLs are accepted only on 127.0.0.1/localhost. |
| 81 | Database migrations | BUILD | `supabase/migrations/`; CI applies them from scratch; `.github/workflows/deploy-database.yml` | Production gets them only through the workflow (dry run, then apply). |
| 82 | Schema versioning | BUILD | Timestamped migrations; Admin → Settings → Version (`admin_schema_version`) | |

### Resilience and recovery

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 83 | Disaster recovery | BUILD | RUNBOOK "Restore the database" | RPO 24 h (PITR makes it minutes, if enabled), RTO 4 h. |
| 84 | Backups | PLATFORM + BUILD | Supabase daily backups (paid plans; PITR add-on); `.github/workflows/backup.yml`; `scripts/backup/` | Weekly encrypted dump of roles, schema, data and the file list, stored outside Supabase for 90 days, each one restore-tested into a fresh database. CI runs the same dump-and-restore on every push. Needs two secrets (README, Backups). |
| 85 | Failover | Documented | RUNBOOK "When a provider is down" | Vercel: multi-region edge, automatic. Supabase: single region; on an outage, static pages keep serving from cache, checkout and admin show an error. |
| 86 | Multi-region | NOT NEEDED | | All customers are in Lagos; one region (nearest to Lagos) keeps latency low and data consistent. |
| 87 | Chaos engineering | BUILD (failure tests) | e2e: Resend outage (`emails.spec.ts`), Paystack initialisation failure and retry (`paystack.spec.ts`); unit: circuit breaker, queue retry | Degrades gracefully: the order is kept, the email retries, the customer gets a retry button. |
| 88 | Cost optimisation | Documented | [Cost](#cost) | |

### Performance

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 89 | Cold starts | BUILD | | No heavy libraries on public pages; pixels load only after consent and idle; email rendering only in the worker. Edge runtime isn't available for routes with Cache Components in Next 16, so health checks run on Node (tiny bundles). |
| 90 | Serverless limits | BUILD | Browser → Storage uploads with the admin's session and Storage RLS; queue for slow work | Uploads never pass through a function (no body-size limit issue). Photos ≤5 MB, video ≤15 MB (bucket limit); standard upload is fine at that size, so TUS isn't needed. Long work goes to the queue (45 s budget). |
| 91 | Latency | Measured | [Measurements](#measurements) | |
| 92 | Throughput | Measured | [Measurements](#measurements) | |
| 93 | P99 latency | Measured | [Measurements](#measurements) | |
| 94 | Tail latency | Measured | [Measurements](#measurements) | Re-run `scripts/load/measure.mjs` against production after launch. |
| 95 | Network partitions | Documented | | If Supabase is unreachable: cached public pages keep serving; checkout shows "couldn't place your order, try again" and keeps the form; admin pages show "Couldn't load"; `/api/health` returns 503 and the uptime monitor alerts. |
| 96 | Clock skew | BUILD | `now()` defaults everywhere | Order times, payment times, expiries and leases come from the database clock, never the browser. |
| 97 | DNS | Documented | RUNBOOK "DNS records" | Vercel A/CNAME records, and SPF, DKIM, DMARC for the sending domain. |
| 98 | TCP vs UDP | NOT NEEDED | | Platform level; HTTP/3 (QUIC over UDP) is handled by Vercel. |
| 99 | HTTP/2 and HTTP/3 | PLATFORM | Vercel | |
| 100 | gRPC | NOT NEEDED | | No internal services. |
| 101 | Webhooks | BUILD | `src/app/api/webhooks/paystack` (HMAC SHA-512 on the raw body, optional IP allow-list), `src/app/api/webhooks/resend` (Svix signature) | Idempotent; return 200 fast and do the work in the queue. Supabase database webhooks: not used (pg_cron + queue instead). |

### APIs, infrastructure and operations

| # | Item | Status | Where | Notes |
|---|---|---|---|---|
| 102 | API versioning | BUILD | `/api/v1/payments/...`, `/api/v1/revalidate` | Internal routes are versioned; webhooks, health and cron keep fixed paths the providers call. A public read-only API can be added under `/api/v1` later. |
| 103 | Semantic versioning | BUILD | `docs/CHANGELOG.md`, `package.json` version | Launch is tagged `v1.0.0` (step 11); later releases bump minor for features, patch for fixes. |
| 104 | Infrastructure as code | BUILD | `supabase/config.jsonc`, migrations (tables, RLS, storage buckets and policies, cron jobs), `vercel.json`, `.github/workflows/`, `Dockerfile` | Hosted Supabase Auth settings can't be set from git; they are listed in the README. |
| 105 | Terraform | NOT NEEDED | | Item 104 covers it; Vercel and Supabase have Terraform providers if more environments are ever needed. |
| 106 | Helm charts | NOT NEEDED | | No Kubernetes. |
| 107 | Build caching | BUILD + PLATFORM | `actions/setup-node` npm cache and `.next/cache` in CI; Vercel build cache | |
| 108 | Dependency hell | BUILD | `package-lock.json`, `.github/dependabot.yml`, `npm audit --omit=dev --audit-level=high` in CI, `overrides` | Example: on 2026-12-22 new `domutils` advisories failed the audit; fixed the same day with an override. |
| 109 | Production incidents | BUILD | RUNBOOK "Incidents" | Site down, Paystack failing or webhooks missing, emails not sending, wrong fee, wrong stock, pixel not firing. |
| 110 | On-call | Documented | RUNBOOK "Who gets alerts" | Alerts go to the owner alert email; escalation contact to be named by you. |
| 111 | Postmortems | BUILD | `docs/POSTMORTEM_TEMPLATE.md` | |

## SLOs, SLIs and error budget

| SLO (monthly) | Target | SLI: how it's measured |
|---|---|---|
| Availability | 99.5% | Share of 1-minute uptime-monitor checks of `/` and `/api/health` that return 200 within 10 s. |
| Public page speed | p95 LCP < 2.5 s on mobile | Vercel Speed Insights, real visitors, LCP p75 and p95 for `/`, `/fan/*`, `/checkout`. Lab check: Lighthouse in CI. |
| Checkout works | 99% of order attempts succeed | `orders` created ÷ (orders + "order rejected" log lines that aren't the customer's mistake, such as validation or sold out), from logs and the funnel. |
| Emails sent | 99% within 5 minutes | `email_log` sent within 5 min of queued (Admin → System → Email log). |
| Downloads | N/A | Lumie has no downloads (template item). |

**Error budget.** 99.5% allows about 3 h 39 min of downtime a month (0.5% of
~730 hours). While budget remains, ship normally. When a month's budget is spent,
stop feature work: fix the cause, add a test or alert for it, and write a
postmortem. The freeze lifts when the next month starts with a fix in place.

## How it fits together

- **Logs** (pino JSON, Vercel → Logs): every line has `requestId`, also returned
  to the browser as `x-request-id`, so a customer's error can be found. Personal
  data and secrets are redacted.
- **Traces** (OpenTelemetry, Vercel → Observability): one trace per request,
  including the Supabase, Paystack, Resend and ad calls inside it; queue jobs
  are separate spans named `job <type>`.
- **Metrics**: platform metrics (latency, errors, function duration) in Vercel;
  real-visitor speed in Speed Insights; traffic in Analytics; queue depth,
  failures and emails on Admin → System; sales and the funnel on the Admin overview.
- **Alerts**: the uptime monitor (outside, for "site down" and certificates),
  the in-app system check (failed jobs, stuck queue, email failures,
  reconciliation), GitHub (backup failed). All go to the owner alert email.
- **Runbook**: each alert names the runbook section that says what to do.

## Measurements

### Query plans (item 26)

Local Postgres 16 with 20,000 orders, 20,000 items, 10,000 payments and
200,000 funnel events, `EXPLAIN ANALYZE`:

| Query | Plan | Time |
|---|---|---|
| Product by slug (product page) | Seq scan on 2 rows (correct for a tiny table) | 0.04 ms |
| Admin orders list, page 1, with area and zone | Index scan `orders_created_idx`, then primary-key lookups (one query, no N+1) | 0.17 ms |
| Admin orders filtered by status | Index scan on `created_at` with filter | 0.06 ms |
| Track my order (number + phone) | Index scan | 0.04 ms |
| Order items for an order | Index scan `order_items_order_idx` | 0.05 ms |
| Paystack webhook: payment by reference | Index scan `payments_reference_key` | 0.06 ms |
| Admin overview (`admin_overview`) | Aggregates on indexed columns | 12.8 ms |
| Funnel, 7 days (`admin_funnel`) | Range on `metrics_events_created_idx` + roll-up table | 4.6 ms |
| Admin search (number, name or phone contains) | Was a full scan (21 ms); now trigram indexes | 0.5 ms |

### Latency and throughput (items 91–94)

`node scripts/load/measure.mjs <url> 10 10`: 10 parallel clients for 10 s per
path, against a local production build (`next start`, 4 CPU sandbox, local
Postgres). These numbers are indicative only. Re-run against the Vercel
deployment after launch and replace this table.

| Path | Requests | Req/s | p50 ms | p95 ms | p99 ms | max ms | Errors |
|---|---|---|---|---|---|---|---|
| / | 3596 | 359.6 | 25.3 | 44.0 | 75.5 | 143.2 | 0 |
| /fan/rechargeable-table-fan | 607 | 60.7 | 160.6 | 220.7 | 282.6 | 339.3 | 0 |
| /faq | 4279 | 427.9 | 22.3 | 32.3 | 41.0 | 62.3 | 0 |
| /delivery | 4539 | 453.9 | 21.1 | 29.3 | 34.7 | 59.8 | 0 |
| /api/health/live | 4337 | 433.7 | 22.3 | 30.8 | 38.6 | 64.9 | 0 |
| /api/health | 2602 | 260.2 | 36.5 | 52.3 | 75.5 | 250.3 | 2602 |

- Static shells (home, FAQ, delivery) answer in ~20–25 ms at the median, ~40–75 ms at p99.
- The product page streams fresh price and stock on every visit (the
  price-freshness fix), so it costs more to serve: ~160 ms median here. On
  Vercel the static part comes from the edge immediately and the details stream in after.
- `/api/health` returned 503 locally only because the local stand-in has no
  Storage service; it returns 200 in CI's full Supabase.

Lighthouse (mobile, simulated Slow 4G) runs in CI on every push; results are in
each run's summary.

## Cost

Approximate. Confirm current prices on the providers' pricing pages; plan
choices are yours.

| Service | What Lumie needs | Notes |
|---|---|---|
| Vercel | Pro plan for a business site | Vercel's Hobby plan is for non-commercial use, so a shop should be on Pro. Analytics and Speed Insights have free allowances. |
| Supabase | Pro plan recommended | Free projects pause when idle and have no daily backups. PITR is an add-on. |
| Resend | Free tier at launch volume | Paid tier if emails pass the free daily or monthly limits. |
| Paystack | Per-transaction fees only | No monthly fee. |
| Uptime monitor | Free tier (UptimeRobot or Better Stack) | |
| GitHub Actions | Free for public repositories | Backups are artifacts (90 days). |

What keeps it cheap: static shells and edge caching (few function runs), images
in AVIF/WebP at the right size, no extra services (Postgres does the queue,
rate limiting, locks and metrics), metrics roll-up with 90-day raw retention,
ad-matching data deleted after 30 days.

## Decisions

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
| Runtime | Node.js for every route: Next.js 16 with Cache Components does not support the edge runtime export for routes, so health checks run on Node (item 89) | `src/app/api/health` |
| Middleware | Next.js 16 renamed middleware to `proxy` | `src/proxy.ts` |
| Data model refinement | `awaiting_payment` added as an order status so unpaid Paystack orders never enter the WhatsApp confirmation queue | orders migration |
| Reference data | Zones, fees, settings, flags, FAQ and policy drafts live in an idempotent migration (not seed.sql, which hosted projects never run); it only inserts what is missing | `supabase/migrations/20261222130000_reference_data.sql` |
| Order privacy | Sequential order numbers plus a per-order `access_token` for the thank-you page; tracking needs number and phone and returns stages only | orders migration, `src/lib/orders/customer.ts`, `src/app/(site)/track` |
| Cache freshness | Every change expires its cache tags at once with `revalidateTag(tag, { expire: 0 })` (`expireNow`), from server actions, route handlers and jobs (`POST /api/v1/revalidate`), so prices, fees and stock are never served stale | `src/lib/cache.ts`, `src/app/api/v1/revalidate` |
| Rate limits | Orders 10 per 10 min, quotes and cart checks 120 per min, tracking 10 per min per visitor and 20 per hour per order, contact 5 per hour | `src/lib/rate-limit.ts` and callers |
| Admin access | Page and action guard (`getAdminState`), RLS with the user's session, owner checks inside `admin_*` functions; owner powers need `aal2` in the JWT | `src/lib/admin/session.ts`, `src/lib/admin/action.ts`, `supabase/migrations/20261222160000_admin.sql` |
| Admin audit | Table triggers record every product, zone, area, setting, flag, page and FAQ change with the actor; order actions write order events and audit rows | admin migration, `/admin/audit` |
| Admin concurrency | Every admin edit checks the row `version`; a stale edit is refused with "Someone else edited this" | `src/app/admin/(panel)/**/actions.ts` |
| CSV safety | Exported cells that start with `= + - @` are prefixed so spreadsheets don't run them | `src/lib/admin/csv.ts` |
| Price freshness | Product pages are not prerendered per product (no `generateStaticParams`): after a tag expires, Next served the build-time copy once, showing the deploy-day price. The shell is static and details stream from `use cache` data, which expires correctly. Reproduced locally and covered by the admin price test | `src/app/(site)/fan/[slug]/page.tsx` |
| Ad consent | Pixels load only after Accept (cookie `lumie_consent`), after page load and idle; the server stores ad-matching data and sends server-side events only when that cookie says `ads` | `src/lib/pixels/consent.ts`, `src/lib/pixels/attribution.ts` |
| Pixel deduplication | One event id per order (`purchase-<number>`) in browser and server; the thank-you page fires Purchase once per browser; the queue sends once per order and platform (dedupe key) | `src/lib/pixels/shared.ts`, `src/lib/pixels/server.ts` |
| Ad data minimisation | Email and phone SHA-256 hashed in each platform's format; raw values never sent; attribution rows deleted after 30 days | `src/lib/pixels/hash.ts`, `rollup_metrics` |
| Funnel | Random per-tab id (sessionStorage), re-hashed with a salt on the server; beacon endpoint always answers 204 and is rate limited | `src/lib/pixels/funnel.ts`, `src/app/api/metrics/route.ts` |
