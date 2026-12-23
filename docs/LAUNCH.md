# Launching Lumie

The steps from "the code is ready" to "taking real orders", in order. Each
step says **who** does it. You create every account and enter every key: the
code never does, and nothing here changes payment settings without you.

Tick the boxes as you go. Admin → **Launch checklist** shows what's still
missing from the site itself, and `scripts/launch/check.mjs` checks every
public page.

## 0. Facts and decisions (you → me)

Nothing goes live with a placeholder on it. Send me these, or enter them
yourself in the admin (marked **admin**):

- [ ] Table fan: model name, size, battery, price, tested runtime per speed, charge time, what's in the box, dimensions, weight, warranty (or "none"). **admin → Products**
- [ ] Product photos and the blackout video. **admin → Products / Content**
- [ ] Handheld fan: name, specs, price and bundle price, or switch the bundle off. **admin**
- [ ] Returns, refunds, privacy and terms: the facts each page asks for (registered business name and address, refund time frame, VAT, delivery partner, record retention). I fill in the text; you approve each page (**admin → Content**, untick Draft).
- [ ] Delivery time per zone, and whether "next-day" is true for every Lagos zone (the home page says it). **admin → Delivery zones**
- [ ] Ogun towns and the Ogun and Ibadan fees, or leave that delivery switched off.
- [ ] WhatsApp number, business email, contact hours, the domain. **admin → Settings**
- [ ] How fast you confirm orders on WhatsApp, and when an unconfirmed order is cancelled.
- [ ] How long an unpaid Paystack order holds stock (30 minutes suggested). **admin → Settings**
- [ ] When a pay-on-delivery order counts as a Purchase for ads (placed or delivered). **admin → Settings → Ads tracking**

## 1. Accounts (you)

| Service | Plan | Why |
|---|---|---|
| Supabase | Pro recommended (free projects pause and have no daily backups) | Database, sign-in, file storage |
| Vercel | Pro (Hobby is for non-commercial use) | Hosting |
| Resend | Free to start | Order emails |
| Paystack | No monthly fee | Online payment |
| Domain registrar | Yearly fee | `<domain>` |
| UptimeRobot or Better Stack | Free | Tells you when the site is down |
| Google Search Console | Free | Submitting the sitemap (I'll ask before you create it) |
| Meta and TikTok Events Manager | Free | Only if you run ads |

## 2. Production database (you, then me)

1. Supabase → **New project**, region closest to Lagos (Europe West is
   usually nearest, or check Supabase's current list). Save the database password.
2. GitHub → repository → Settings → Secrets and variables → Actions, add:
   - `SUPABASE_ACCESS_TOKEN`: supabase.com → Account → Access Tokens → Generate.
   - `SUPABASE_PROJECT_REF`: the project's reference (Project Settings → General).
   - `SUPABASE_DB_PASSWORD`: the database password.
3. Actions → **Deploy database** → Run workflow with "Dry run" ticked. It
   lists every migration. Then run it again with "Dry run" unticked. This creates all
   tables, security rules, storage buckets and scheduled jobs.
4. Supabase → Authentication: the settings in README "Admin setup" (no
   public sign-ups, site URL, redirect URLs, the authenticator app).
5. Supabase → SQL editor: the two vault secrets in README "Background worker
   schedule" (site URL and `CRON_SECRET`).

## 3. Hosting (you)

Full click-by-click version: `docs/VERCEL.md`.

1. Vercel → **Add New → Project** → import `An-israel/lumie`. Framework: Next.js (detected).
2. Environment variables (Production and Preview), from `.env.example`:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL` (`https://<domain>`),
   `CRON_SECRET`, `SESSION_HASH_SALT`, then the Paystack, Resend and ad keys as
   you get them. Generate random secrets with `openssl rand -hex 32`.
3. Deploy. Open `https://<project>.vercel.app/api/health`: it should say `"status":"ok"`.
4. Create the owner account: README "Admin setup". Sign in, set up the
   authenticator app, then open **Launch checklist**.

## 4. Domain (you)

1. Vercel → Project → Settings → Domains → add `<domain>` and `www.<domain>`
   (redirect `www` to the main domain).
2. At the registrar, add the records Vercel shows (RUNBOOK, "DNS records").
3. Wait for Vercel to show **Valid Configuration** and issue the certificate.
4. Make sure `NEXT_PUBLIC_SITE_URL` is `https://<domain>`, and redeploy.
5. If the vault secret was set to the vercel.app address, update it (Supabase → SQL editor):
   `select vault.update_secret((select id from vault.secrets where name = 'lumie_site_url'), 'https://<domain>');`

## 5. Email (you, then me)

1. Resend: README "Resend setup", steps 1–4 (domain, DNS records, key, webhook).
2. Wait for **Verified** in Resend → Domains.
3. Admin → Settings: `email_sender`, `owner_alert_email`, `business_email`.
4. I send every template to you as a test, and check SPF, DKIM and DMARC pass
   in the message headers. Then set DMARC to `p=quarantine` after two clean weeks.

## 6. Payments: test first, then live (you; live only with your written go-ahead)

1. README "Paystack setup" with **test** keys. Pay with Paystack's test card;
   the order must show **Paid** and the webhook 200 in Paystack.
2. **Go-ahead gate:** I switch nothing to live. When you're ready, write
   "go live with Paystack" in our chat. Then you:
   - activate the Paystack business account (Paystack asks for business documents);
   - Paystack → **Live mode** → Settings → API Keys & Webhooks: copy `sk_live_…`
     into Vercel `PAYSTACK_SECRET_KEY`, set the **Live** webhook URL
     `https://<domain>/api/webhooks/paystack`;
   - admin → Settings: `paystack_public_key` = `pk_live_…`;
   - redeploy. Admin → System shows **Live keys**, and the TEST MODE banner is gone.

## 6b. Products (you)

- Import the catalogue (Admin → Products → Import products) and check the
  prices, stock and photo permission. See `docs/CATALOGUE.md`.

## 7. Final check (me, with you)

1. `node scripts/launch/check.mjs https://<domain>`: must print "Launch check passed".
   It fails on any placeholder, draft page, missing share image or structured
   data, missing security header, or unhealthy `/api/health`.
2. Admin → Launch checklist: everything ready.
3. Run the speed measurement against the real site and replace the table in
   `docs/ENGINEERING.md`: `node scripts/load/measure.mjs https://<domain> 5 10`
   (5 clients, gentle; Vercel's protection may slow a harder test).
4. Monitoring: RUNBOOK "Monitoring setup" (uptime monitor, Vercel Analytics
   and Speed Insights, Firewall).
5. Backups: README "Backups" (two secrets), then run the workflow once.

## 8. One real order (you)

1. On your phone, order the cheapest real item with **Pay now** (a real card,
   real money). Check:
   - the thank-you page, and the confirmation email arriving;
   - admin → Orders shows it as **Paid**, with a live notice;
   - Paystack → Transactions shows the same amount;
   - with ads: the Purchase appears once in Meta and TikTok Events Manager.
2. **Refund it in the Paystack dashboard** (Transactions → the payment →
   Refund). The Paystack refund API in the code stays switched off unless you
   approve turning it on. Then record the refund on the order in the admin.
3. Place one **pay on delivery** order to a Lagos address and cancel it in the
   admin with the reason "test order".

## 9. Go public (you)

1. Remove any announcement you don't want, and clear test orders from your mind:
   they stay in the records, marked cancelled or refunded.
2. Google Search Console (**ask me first**, then create it): add the domain
   property, verify it with the DNS TXT record it gives, then Sitemaps → submit
   `https://<domain>/sitemap.xml`.
3. Share the link.

## 10. First week (both)

- Every morning: admin → Overview (orders waiting, failed payments, flags)
  and System (failed jobs, email failures).
- After each of the first 10 orders: check the order, the customer email and
  the payment agree.
- End of week one: look at the funnel together; I tag the release `v1.0.0`.
