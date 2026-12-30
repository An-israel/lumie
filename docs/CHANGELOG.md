# Changelog

All notable changes to this project. Versions follow semantic versioning once
the store launches; until then entries are grouped by build step.

## Unreleased

### Analytics page (2026-12-30)

- Admin → **Analytics** (7, 30 or 90 days, compared with the period before):
  visitors, paid orders, revenue, conversion rate, average order, unpaid
  checkouts; visitors and revenue per day; where people drop off; traffic
  sources (TikTok, Instagram, Facebook, WhatsApp, Google, X, YouTube, email,
  other sites, direct) with orders and conversion per source; utm campaigns;
  most viewed products; best sellers; top delivery areas; devices.
- The funnel beacon now also sends the visit's source, utm_campaign, device
  type and the product viewed, and counts other pages as `page`. Still no
  personal data (no IP, user agent or cookies).

### Didn't pay (2026-12-28)

- Admin → **Didn't pay** lists everyone who filled in checkout and went to
  Paystack but didn't finish paying (last 30 days): name, phone, email,
  items, total, state, and a WhatsApp follow-up button with a ready message.
- Overview shows "Didn't pay (7 days)"; Orders says it shows paid orders.

### No pay on delivery (2026-12-26)

- Every order is paid online with Paystack when it is placed, then confirmed
  on WhatsApp and delivered. Pay on delivery is switched off everywhere:
  checkout, the feature flag (no longer in Admin), every zone, and all shop,
  FAQ, delivery, refund and privacy text (migration
  `20261226100000_no_pay_on_delivery.sql`; the old FAQ is hidden, not deleted).
- Areas not on the list can't be ordered online; buyers are pointed to WhatsApp.
- The buyer gets "payment received" and the owner gets the new-order alert as
  soon as Paystack confirms a payment (unchanged; now the only path).
- End-to-end tests pay through the stand-in Paystack.

### New catalogue (2026-12-23)

- **Publish rule** (owner's decision for the new 158-product catalogue): a
  product can be published with a price, at least one photo and no
  placeholder or internal-note text. Runtime per speed and what's in the box
  are optional and shown only when filled in. Migration
  `20261223170000_publish_rule` (rollback tested in CI).
- **Importer:** "Publish products that are ready" (on by default) publishes
  each imported product that passes the rule and lists the rest; "Hide every
  product that isn't in this file" unpublishes the old catalogue without
  deleting anything. Private sourcing notes go to `product_sources.note`
  (owner and staff only).
- **Pre-order until launch** (owner, 2026-12-23). Launch date in Admin ›
  Content (seeded: 3 January 2027, midnight Lagos). Until then every order is
  a pre-order: paid online only (no pay on delivery, no unlisted areas),
  stored with its delivery date, and the site says "Pre-order" everywhere
  (bar on every page, home, shop, product, delivery checker, checkout, FAQ,
  delivery and returns pages, order page and emails). Each product can have
  a "price from launch day" (Admin › Products › product › Price), shown
  crossed out with the saving; the importer reads `launch_price_naira`. At
  launch the database (pg_cron, every minute) makes the launch prices the
  prices and ends the pre-order, so the saving shown is real. Migration
  `20261223190000_preorder` (rollback tested in CI).
- Home: the three tags on the hero photo are gone (delivery from, WhatsApp,
  pay on delivery). The delivery fee for the buyer's area is still added
  automatically at checkout.
- **Remove all products** (Admin › Products, owner only, type REMOVE to
  confirm): deletes every product no order refers to; products in past
  orders are archived (hidden from buyers and the admin list, never
  orderable) so order history stays complete. Re-importing a product brings
  it back. Unused photos are removed by the daily media clean-up. Migration
  `20261223180000_remove_all` (rollback tested in CI).
- Home: the small line above the headline is gone.

### Buyer readiness (2026-12-23)

1. **Published flag.** Products have `is_published` (default off). Buyers only
   see products that are both available to order and published: home, shop,
   category pages, product pages, sitemap, cart and `create_order` all check
   it. Every existing product starts hidden; nothing is deleted. The owner
   publishes from Admin › Products (Publish / Hide). A product can't be
   published without a price, a photo, runtime per speed and what's in the
   box, or with placeholder text; the admin names what is missing and the
   database trigger `products_publish_guard` enforces the same rule.
   Migration `20261223140000_published` (rollback tested in CI).
2. **No placeholders for buyers.** Public pages never show `[NEED FACT…]`,
   `[model name]`, TBC, "supplier's figure", "to be checked", draft banners
   or lawyer notes. Owner-written text (policy pages, FAQs, descriptions)
   loses any paragraph, list item or table row that still holds one
   (`src/lib/placeholders.ts`); a FAQ with no answer left is hidden; spec,
   contact and footer rows with no value are left out instead of shown blank.
   The launch check now fails on any of these, before and after launch.
3. **Prices** unchanged (a price list was given to the owner).
4. **Returns and refunds** rewritten to the owner's rules: faulty or damaged
   on arrival → WhatsApp within 7 days with photos of the item and box, and
   we swap it; no change-of-mind returns; no warranty beyond the swap.
   Refunds match. Meta descriptions match the pages. Draft banners and
   lawyer notes are off every public page (the notes are kept as comments
   in `20261223150000_policies`).
5. **Link previews.** One site address (`publicEnv.siteUrl`) for canonical
   links, Open Graph and Twitter images, emails and Paystack's return link:
   `NEXT_PUBLIC_SITE_URL`, else Vercel's production address, never
   localhost on Vercel. (Paystack's return link and email links read the
   variable directly before and would have pointed at localhost.)
6. **Tracking** shows Received, Confirmed, Out for delivery, Delivered or
   Cancelled.
7. **Honest promises** (`20261223160000_promises`): hours "WhatsApp replies
   9 AM to 9 PM, every day"; delivery time per area (same day or next day
   for the Island, Yaba, Surulere, Ikeja, Maryland, Ajah, Sangotedo; 1 to 2
   days for Ikorodu and Alimosho; 2 days for Epe and Badagry); no
   "next-day for all of Lagos". Checkout says "Pay now online with
   Paystack" until the owner confirms which methods are on. Ogun and Ibadan
   are no longer promised while they are switched off.
8. **Empty cart** shows a message and a button to the shop.

### Fix: first deploy on a new Supabase project (2026-12-23)

- New Supabase projects no longer give the API roles access to new tables
  automatically, so the Vercel build failed with "permission denied for table
  pages / settings / delivery_areas". Migration `20261223130000_api_grants`
  grants it explicitly. Row-level security still decides which rows each role
  can see or change. Supplier links and the admin customer view stay closed to
  visitors.
- Deploy database: `db push --remote` for Supabase CLI 3.x. Backups use
  `--remote=<url>` in place of the deprecated `--db-url`.

### Multi-product shop (2026-12-23)

- New `/shop` and `/shop/<type>` pages for four product types; product cards with
  photo and price. The header link is now "Shop".
- Home: "Shop now · from ₦…" button, tiles for each type, and a grid of
  products.
- The product page works for any product. It has a photo carousel (swipe,
  arrows, thumbnails), breadcrumbs by type, and an "About this product"
  section. The table-fan details only show when they are filled in.
- Admin: products grouped by type, each with a photo, a **Save price** box
  (owner only, live at once) and the stock count. The editor adds type, order
  in the shop and photo permission, plus a link to the supplier listing.
- Admin: **Import products** loads the catalogue zip (photos to Storage,
  products in batches). Running it again is safe.
- Database: `products.category`, `sort_order`, `photo_rights`; a private
  `product_sources` table. The launch checklist adds photo permission and
  products without a price or photos. Rollback script included and tested
  in CI. See `docs/CATALOGUE.md`.

### Vercel guide and blue WhatsApp button (2026-12-23)

- `docs/VERCEL.md`: step-by-step setup (database, Vercel project, every
  environment variable, region, first owner, troubleshooting).
- The floating WhatsApp button uses brand blue with a white ring (owner's request).

### Home page redesign: "Blue stage" hero (2026-12-23)

- New hero chosen by the owner: rounded brand-blue block, "Light off. Breeze on."
  headline (white and yellow), a yellow "Order now · price" pill and a photo slideshow
  with floating cards that show only real data (cheapest delivery fee, pay on delivery,
  WhatsApp confirmation).
- Admin → Content → Home page: edit the small line, both headline parts, the sentence
  under them, and upload up to 6 slideshow photos (migration `20261223110000_hero`).
- Slideshow: first photo loads first; the rest fade in only after load, on a good
  connection and with motion allowed.
- White header with the blue logo; the cart badge is brand blue.
- The fan drawing uses the brand navy instead of an off-palette navy.

### Brand: owner's logo and colours (2026-12-23)

- Logo symbol (`docs/brand/`) in the header, footer, admin bar, admin
  sign-in, emails, share image, favicon and iPhone home-screen icon.
- Colours: night `#0A1628`, glow yellow `#FFF47D`, brand blue `#0066FF`
  ("Order now" button and links), cyan `#00E5FF` (air motif on navy).
  Mist lightened to `#F6F8FB` so blue links pass contrast there. Every pair
  is checked in `docs/DESIGN.md`.
- Brand kit in `docs/brand/`: SVG symbols in four colours, logo on navy, on
  white and transparent, profile photo 512 and 1024 px.

### Step 11: Launch preparation (2026-12-23)

- `docs/LAUNCH.md`: every launch step in order, who does it, and the
  go-ahead gate before Paystack live keys.
- Admin → **Launch checklist** (owner): contact details, email addresses,
  the table fan's facts and photos, the bundle, policy pages, FAQ, delivery
  zones, ads rule, owner accounts, site address, Paystack mode, email and
  server secrets.
- `scripts/launch/check.mjs`: checks every public page for placeholders,
  drafts, titles, descriptions, canonical links, share images, Product
  structured data (NGN price, no ratings), security headers and health. CI
  runs it on every push (placeholders allowed until launch).
- Share image for every page (the fan on the night background) and default
  Open Graph and Twitter card tags. Before this, links shared on WhatsApp
  had no preview image.
- **Deploy database** workflow: applies migrations to the production
  project on demand, with a dry run first.

### Step 10: Hardening (2026-12-23)

- `docs/ENGINEERING.md` covers all 111 checklist items, with SLOs, SLIs and
  the error budget, an observability summary, query plans, load
  measurements and costs. New `docs/RUNBOOK.md` and
  `docs/POSTMORTEM_TEMPLATE.md`.
- Security: full Content-Security-Policy (no nonces, so pages stay static);
  `Cross-Origin-Opener-Policy`; origin check on the funnel beacon. End-to-end
  tests now fail on any CSP violation.
- Reliability: 10-second timeouts on every database call; order creation
  retries on deadlock; scheduled tasks take a Postgres lease so they never
  run twice; daily cleanup of uploads nothing uses.
- Alerts to the owner email (once a day per kind): failed background jobs,
  stuck queue, failing emails, reconciliation not running.
- Admin: live notices for payments received or failed, payment problems and
  contact messages (as well as new orders); schema version in Settings.
- Observability: OpenTelemetry tracing (`@vercel/otel`) with a span per
  queue job; Vercel Analytics and Speed Insights (only on Vercel).
- Database: trigram indexes for admin order search (21 ms → 0.5 ms at
  20,000 orders).
- Recovery: weekly encrypted off-site backup with an automatic restore test
  (GitHub Actions); CI runs the same dump-and-restore on every push.
  Rollback scripts for the newest migrations, tested in CI.
- Docker: `Dockerfile` (standalone, non-root, health check) and
  `docker-compose.yml`; CI builds and runs the image.
- Load measurement script (`scripts/load/measure.mjs`).

### Step 9: Pixels (2026-12-22)

- Cookie banner (Accept / No thanks) shown only when a pixel ID is set;
  choice kept in a first-party cookie for 180 days and changeable from the
  footer. Turning ad cookies off removes the ad cookies and reloads.
- Meta Pixel and TikTok Pixel load only after Accept and after the page is
  idle, so they never slow the first paint. Events: PageView (once per page,
  Meta's automatic SPA page views off), ViewContent, AddToCart,
  InitiateCheckout, AddPaymentInfo, Purchase (TikTok: CompletePayment).
  Events from before the choice wait in memory and are sent only on Accept.
- Server-side Purchase through the Meta Conversions API and TikTok Events
  API, from the queue, once per order and platform (dedupe key), with the
  same event id as the browser (`purchase-<order number>`). Hashed email
  and phone; sent only for customers who accepted. Online orders count when
  Paystack confirms payment; pay on delivery when placed or when delivered,
  as the owner chooses in `/admin/settings` (nothing until chosen).
- Ad-matching data (`order_attribution`) is service-role only and deleted
  after 30 days.
- Funnel (home → product → cart → checkout → order) recorded per browser
  tab without personal data, rolled up nightly, shown on the admin overview.
- Admin settings: Ads tracking card (pixel IDs, the pay-on-delivery rule,
  Events Manager test codes, token status).
- Privacy policy describes the server-side Purchase.
- Fixed: clearing a setting in the admin (an empty field) failed with a
  database error; it is now stored as "not set".
- Security: new high-severity advisories in `domutils` (pulled in by the
  email renderer through `html-to-text`). `html-to-text` now uses the
  patched `htmlparser2` 12 (npm override); every email's plain-text
  version was checked.

### Step 8: Admin (2026-12-22)

- `/admin` with Supabase Auth: email and password, no public sign-up,
  invite-only staff, password reset, and two-factor (authenticator app)
  required for the owner. Sign-in is rate limited by visitor and by email.
- Roles enforced three times: on every page and server action, by row-level
  security on the signed-in user's session, and inside the database
  functions. Owner powers need a two-factor session (`aal2`); staff can only
  change stock counts on products.
- Sections: overview (today's orders and revenue, confirmations, dispatch,
  pay-on-delivery cash expected and collected, low stock, failed payments,
  flags); orders (filters, search, pages, a board view, detail with payment
  record and timeline; Confirm on WhatsApp with the brief's message, confirm,
  rider, dispatch, deliver, record cash, cancel with a reason, set the fee
  for an unlisted area, record a refund); products (stock for staff; text,
  structured specs, photos, prices, bundle price, alert level, on sale for
  the owner); delivery zones and areas (confirm dialog, Lagos-only pay on
  delivery); content (announcement, home line, hero video, policy pages,
  FAQ); payments (transactions, flags with resolve, refunds, CSV export);
  customers; messages; settings and switches; staff; audit log; system
  (health, queue, failed jobs with retry, email log, test-mode banner).
- Live "New order" notice through Supabase Realtime.
- Status changes made in the admin send the customer emails from the queue.
- Owner bootstrap function and setup steps in the README.
- Fixed: after a price change, the first visit to a product page could show
  the price from the day of the last deploy. Product pages now always show
  the current price, stock and fees.
- Fixed: on phones the admin page was wider than the screen.

### Step 7: Emails (2026-12-22)

- React Email templates in Lumie's colours, with plain-text versions and a
  WhatsApp link in every one: order received (with "We'll confirm your
  order on WhatsApp before dispatch."), payment received, confirmed,
  dispatched (rider name and phone), delivered, cancelled (refund note
  only when prepaid), payment not completed (order again), owner new
  order, low stock, contact message, payment problem, daily summary.
- Sent only from the queue: domain events become email jobs, sent at most
  once per event (email_log dedupe key plus Resend Idempotency-Key),
  retried with backoff, then dead letter. A failed email never affects an
  order.
- Worker runs right after the request that queued the work and every
  minute from the database (pg_cron + pg_net, secrets in Supabase Vault).
- Resend webhooks (Svix signature): delivered, bounced, complained,
  delayed; hard bounces and complaints are suppressed.
- Low-stock alert when available stock crosses the product's threshold.
- Owner alerts about a customer open a WhatsApp chat with that customer.
- Daily summary built but off (`daily_summary_email`) until the owner
  decides.
- Delivery time appears in emails only once the owner has set it.
- CI: stand-in Resend, email previews with screenshots, 6 new end-to-end
  tests.

### Step 6: Paystack (2026-12-22)

- "Place order and pay": stock reserved, attempt `LUM-000123-N`,
  Paystack checkout (card, bank transfer, USSD) initialised on the server
  with the amount from the database; redirect checkout, so no Paystack
  script loads on our pages.
- Webhook `/api/webhooks/paystack`: raw-body HMAC SHA-512 signature check,
  `charge.success` confirmed with Verify Transaction and recorded
  idempotently; a retry job is queued if Paystack can't be reached.
  Optional IP allow-list (off until the list is confirmed).
- Return page marks nothing paid; the thank-you page shows the status from
  the database, says "confirming" or "didn't go through" after asking
  Paystack (read-only), and re-checks by itself.
- Retry payment from the thank-you and track pages with a new reference;
  a failed attempt's link is never reused.
- Expiry every minute via pg_cron; late payments on expired orders and
  second payments on paid orders are flagged and the customer told.
- Daily reconciliation (Vercel Cron): open attempts and 48 hours of
  Paystack transactions; mismatches flagged.
- Circuit breaker around Paystack; 10 s timeouts; retries only for safe
  calls.
- Online payment needs the `paystack_enabled` flag and a key; test-mode
  note at checkout.
- CI: stand-in Paystack and 7 new end-to-end tests (paid via webhook,
  bad/missing signature, replay, failed then retried, lost webhook
  recovered, wrong amount, Paystack down, expiry and late payment).
- Fixed during testing: retry after a failed payment reused the failed
  link.

### Step 5: Checkout and pay on delivery (2026-12-22)

- Single-page checkout: contact (phone and WhatsApp normalised to +234,
  WhatsApp prefilled), searchable area list grouped by zone (with aliases)
  plus "My area isn't listed", address, landmark, note.
- Summary calculated on the server (items, fee, total, delivery time);
  pay on delivery offered only for Lagos zones, enforced by the server and
  the database; Paystack option hidden until step 6 (`paystack_enabled`).
- Idempotent order creation: a double tap or a retry on slow data returns
  the same order. Last unit cannot be sold twice. Product pages refreshed
  immediately after an order changes stock.
- Form saved in sessionStorage, so a dropped connection loses nothing.
- Thank-you page needs the order number and a secret per-order key
  (sequential order numbers are guessable).
- Track order by number and phone: rate limited per visitor and per order,
  the same reply for a wrong phone and an unknown order, stages only.
- Reference data (zones, fees, areas, products, settings, flags, FAQ,
  policy drafts) moved from seed.sql into an idempotent migration so
  production gets it; it never overwrites admin edits.
- `POST /api/v1/revalidate` (CRON_SECRET) to refresh cached pages after
  changes made outside page actions.
- Fixed during testing: WhatsApp number not normalised (every order was
  rejected); forms losing typed values after a validation error; contact
  form treating real visitors as spam.
- End-to-end tests: every Lagos zone fee, Ibadan never pay on delivery,
  unlisted area pending fee, double tap, last-unit race, tracking with the
  right and wrong phone, thank-you key, contact form.

### Step 4: Cart and bundle (2026-12-22)

- Cart drawer (native dialog: focus trap, Escape, backdrop) and `/cart`
  page; header cart button with item count; Order now adds the fan.
- Cart kept in localStorage (product ids and quantities only; every access
  wrapped in try/catch; synced across tabs). Prices are never stored.
- Server re-validation of price, stock and active status on every view,
  straight from the database; rate limited.
- Bundle card: "Add a handheld fan for ₦…" in one tap when the table fan is
  in the cart; hidden once added; bundle price only if the owner sets one;
  `bundle_enabled` feature flag.
- Sold-out, unavailable or reduced items are flagged and block checkout
  until the customer updates the cart.
- End-to-end tests in CI (Playwright, real local Supabase): home to product
  to cart, bundle add and remove, persistence after reload, server
  re-validation of price and stock, corrupted saved cart.
- Lighthouse unchanged: Performance 100 on every page, 170 to 174 KB.

### Step 3: Public pages (2026-12-22)

- Home: hero with poster-first video (loaded after paint; play button on
  Save-Data or slow connections), large price, delivery line, one Order now
  button; quick facts, delivery fees by zone, how ordering works.
- Product page `/fan/[slug]`: swipeable gallery, price and stock status, pay
  on delivery badge, delivery checker, sticky Order now bar on mobile with
  the WhatsApp button lifted above it, runtime table, details, delivery and
  returns, three FAQ items; Product and BreadcrumbList structured data.
- FAQ (10 questions, FAQPage structured data, live fees), contact page and
  form (honeypot, timing check, rate limit; owner email queued for step 7),
  policy drafts marked "DRAFT: owner to approve", 404 and error pages.
- Media storage bucket; sitemap and robots; Organization structured data.
- Missing facts render as visible placeholders; nothing is invented.
- Lighthouse (mobile, simulated Slow 4G): Performance 100 on home, product,
  FAQ, contact and delivery; LCP 0.8 s; CLS 0; 166 to 170 KB of HTML, CSS
  and JavaScript per page (budget 300 KB).
- CI builds the site against local Supabase, screenshots every public page
  (desktop and mobile) and runs Lighthouse on each push.

### Step 2: Foundation (2026-12-22)

- Next.js 16.5 app (App Router, TypeScript strict, Tailwind 4) with Lumie
  design tokens; system fonts only.
- Supabase migrations with RLS on every table:
  - owner/staff profiles, settings, feature flags, audit log with triggers,
    last-owner protection, optimistic locking (`version` columns);
  - products with stock on hand/reserved and an owner-only price guard;
    delivery zones and areas (owner-only); FAQ and pages;
  - orders, items, events, payments, refunds, COD collections,
    reconciliation flags, contact messages;
  - `create_order` (idempotent, server-side pricing, Lagos-only pay on
    delivery, unlisted area pending fee, row-locked stock reservation),
    status flow with stock effects, Paystack attempts and idempotent success,
    expiry of unpaid orders, COD collection, order tracking;
  - job queue (SKIP LOCKED, backoff with jitter, dead letter), outbox from
    domain events, email log, Postgres rate limiter, funnel metrics.
- Seed: the exact delivery fees from the brief, areas and aliases, placeholder
  products (no price, so they cannot be ordered), settings and flags. Ogun and
  Ibadan stay inactive until their fees are supplied.
- Health checks: `/api/health`, `/api/health/live`, `/api/health/ready`.
- Security headers on every response; request id on every request.
- Structured JSON logging (pino) with secrets and personal data redacted.
- Tests: 29 unit tests; database tests for every Lagos fee, idempotency, the
  last unit, pay-on-delivery rules, unlisted areas, the status flow, Paystack
  paths, owner-only fees and prices, rate limiting and the dead-letter queue.
- CI: lint, typecheck, unit tests, build, `npm audit`, and a job that starts
  Supabase, applies every migration from scratch and runs the database tests.
- Not yet added: Sentry (needs an account, with your approval) and the full
  Content-Security-Policy (added with the pixels in step 10).
