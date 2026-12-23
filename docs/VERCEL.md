# Putting Lumie on Vercel: step by step

This guide takes the site from GitHub to a working address on Vercel
(`https://<project>.vercel.app`). Your own domain, emails and live payments come
after; they are in `docs/LAUNCH.md` steps 4 to 6.

**Do the parts in this order.** Vercel's build reads the database (it builds the
pages from your prices, delivery fees and settings). If the database isn't set up
first, the Vercel build fails.

```
Part A  Supabase: the database           (about 20 minutes)
Part B  Vercel: the website               (about 15 minutes)
Part C  After the first deploy            (about 10 minutes)
```

What you need open: your GitHub account (owner of `An-israel/lumie`), your
Supabase account and a Vercel account. Keep a private note (a password manager is
best) for the passwords and keys you copy. **Never paste keys into chat, email or
GitHub files.**

---

## Part A: Supabase (the database)

### A1. The project

If you already made the Lumie project in Supabase (you connected it to GitHub
earlier), use that one. Otherwise:

1. supabase.com → **New project**.
2. Name: `lumie`. Database password: click **Generate a password** and save it in
   your note. Region: the one closest to Lagos (usually **West EU (Ireland)** or
   **Central EU (Frankfurt)**). Write down which one; Vercel should use the same
   area (step B6).
3. Plan: Pro is recommended for a real shop (free projects pause after a week
   without visits and have no daily backups).

### A2. Create the tables (one button in GitHub)

1. Supabase → your account picture (top right) → **Account preferences** →
   **Access Tokens** → **Generate new token**, name `github-deploy`. Copy it.
2. Supabase → the Lumie project → **Project Settings → General**: copy the
   **Project ID** (a short code like `abcd1234efgh5678`), also called the project ref.
3. GitHub → `An-israel/lumie` → **Settings → Secrets and variables → Actions →
   New repository secret**, add three secrets:

   | Name | Value |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | the token from step 1 |
   | `SUPABASE_PROJECT_REF` | the Project ID from step 2 |
   | `SUPABASE_DB_PASSWORD` | the database password from A1 |

4. GitHub → **Actions** → **Deploy database** (left list) → **Run workflow**.
   Leave **Dry run** ticked → **Run workflow**. Wait for the green tick and open
   it: it lists the changes it would make.
5. Run it again with **Dry run unticked**. When it's green, the database has all
   its tables, security rules, the `media` photo bucket and the background jobs.
6. Check: Supabase → **Table Editor** shows tables such as `orders`, `products`
   and `settings`, and **Storage** shows a bucket called `media`.

> The Supabase GitHub integration has a **Deploy to production** switch. Leave it
> **off** and use the **Deploy database** button above instead, so a database change
> only goes live when you choose.

### A3. Copy the three keys for Vercel

Supabase → **Project Settings → API Keys** (older dashboards: **Settings → API**).

| You copy | Where it is | Goes into Vercel as |
|---|---|---|
| Project URL, `https://<ref>.supabase.co` | **Project Settings → Data API**, or at the top of the API page | `NEXT_PUBLIC_SUPABASE_URL` |
| **anon / public** key (or the newer **Publishable** key, `sb_publishable_…`) | API Keys | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| **service_role** key (or the newer **Secret** key, `sb_secret_…`) | API Keys (click Reveal) | `SUPABASE_SERVICE_ROLE_KEY` |

Use the two keys from the same tab: both legacy (`anon` + `service_role`) or
both new (Publishable + Secret).

The service_role / secret key can read and change everything. It only ever goes
into Vercel, never anywhere else.

### A4. Sign-in settings (Supabase → Authentication)

1. **Sign In / Providers → Email**: turn **off** "Allow new users to sign up".
   Set the minimum password length to **10**.
2. **Multi-Factor**: turn on **TOTP (authenticator app)**.
3. **URL Configuration**: you'll fill this in at step C3, once Vercel gives you
   the address.
4. **Emails → Templates**: replace **Invite user** with the contents of
   `supabase/templates/invite.html` and **Reset password** with
   `supabase/templates/recovery.html` (open them on GitHub, then copy and paste).

---

## Part B: Vercel (the website)

### B1. Account

1. vercel.com → **Sign Up** → **Continue with GitHub**, with the GitHub account
   that owns `An-israel/lumie`.
2. Plan: Vercel's **Hobby** plan is free but only for non-commercial sites.
   A shop needs **Pro** (paid monthly). You can start on Hobby to test, then
   upgrade before you take real orders.

### B2. Import the repository

1. Vercel dashboard → **Add New… → Project**.
2. Under **Import Git Repository**, find `lumie`. If it isn't listed, click
   **Adjust GitHub App Permissions** and allow Vercel to see `An-israel/lumie`.
3. Click **Import**.

### B3. The "Configure Project" screen

| Setting | What to choose |
|---|---|
| Project Name | `lumie` |
| Framework Preset | **Next.js** (picked automatically) |
| Root Directory | `./` (leave as is) |
| Build Command | leave the default (`next build`) |
| Output Directory | leave the default |
| Install Command | leave the default (`npm install`) |

Don't click Deploy yet: first open **Environment Variables** on the same screen.

### B4. Environment variables

Add each line below: type the **Key**, paste the **Value**, then **Add**. On this
screen they apply to every environment; later you can edit them in
**Project → Settings → Environment Variables**.

**Needed now (the site won't build without the first three):**

| Key | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL (A3) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon / publishable key (A3) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role / secret key (A3) |
| `NEXT_PUBLIC_SITE_URL` | `https://lumie-six.vercel.app` for now (you'll correct it in B7 if Vercel gives a different address, and change it to your domain later) |
| `CRON_SECRET` | a random password of 64 letters and numbers (see "Making random secrets" below) |
| `SESSION_HASH_SALT` | another random password, different from `CRON_SECRET` |
| `PAYSTACK_WEBHOOK_IP_ALLOWLIST` | `off` |
| `LOG_LEVEL` | `info` |

**Add later, when you have them (leave them out for now):**

| Key | Value | From |
|---|---|---|
| `PAYSTACK_SECRET_KEY` | `sk_test_…` first; `sk_live_…` only after your written go-ahead | Paystack → Settings → API Keys & Webhooks |
| `RESEND_API_KEY` | `re_…` | Resend → API Keys |
| `RESEND_WEBHOOK_SECRET` | `whsec_…` | Resend → Webhooks |
| `META_CAPI_ACCESS_TOKEN` | the token | Meta Events Manager (only if you run Meta ads) |
| `TIKTOK_EVENTS_ACCESS_TOKEN` | the token | TikTok Events Manager (only if you run TikTok ads) |

**Never add** `PAYSTACK_API_BASE_URL`, `RESEND_API_BASE_URL`, `META_API_BASE_URL` or
`TIKTOK_API_BASE_URL`: they are only for the automatic tests.

The Paystack **public** key (`pk_test_…`) doesn't go in Vercel. It goes in the
admin: **Settings → paystack_public_key**.

#### Making random secrets

Any one of these works:
- On a Mac or Linux terminal: `openssl rand -hex 32` (run it twice, once for each secret).
- A password manager's generator: 64 characters, letters and numbers only.

### B5. Deploy

Click **Deploy**. The build takes about 2 to 4 minutes. When it finishes, Vercel
shows your address, for example `https://lumie.vercel.app` or
`https://lumie-xyz.vercel.app`.

### B6. Put the website next to the database

The site is faster when Vercel runs it near your Supabase database.

1. Vercel → Project → **Settings → Functions → Function Region**.
2. Pick the region nearest to your Supabase region:

   | Supabase region | Vercel region |
   |---|---|
   | West EU (Ireland) | Dublin, Ireland (`dub1`) |
   | West EU (London) | London, England (`lhr1`) |
   | Central EU (Frankfurt) | Frankfurt, Germany (`fra1`) |

3. **Save**. It applies from the next deploy (B7 makes one).

### B7. Check the address and redeploy

1. If Vercel's address isn't exactly what you put in `NEXT_PUBLIC_SITE_URL`,
   correct it: **Settings → Environment Variables** → `NEXT_PUBLIC_SITE_URL` →
   Edit, with no slash at the end.
2. **Deployments** → the newest one → **⋯ → Redeploy**. Any change to a variable
   needs a redeploy to take effect.
3. Open `https://<your-address>/api/health`. It should show `"status":"ok"`.
4. Open `https://<your-address>`: you should see the home page.

From now on, every push to `main` on GitHub deploys the site by itself.

---

## Part C: After the first deploy

### C1. Background jobs (Supabase → SQL Editor → New query)

Paste this, with your Vercel address and the same `CRON_SECRET` value as in
Vercel, then **Run**:

```sql
select vault.create_secret('https://<your-address>', 'lumie_site_url');
select vault.create_secret('<the CRON_SECRET value>', 'lumie_cron_secret');
```

This lets the database start the email and payment-check jobs every minute.
Vercel's own scheduled jobs (in `vercel.json`, daily) start by themselves.

### C2. Supabase sign-in addresses

Supabase → **Authentication → URL Configuration**:
- **Site URL**: `https://<your-address>`
- **Redirect URLs** → **Add URL**: `https://<your-address>/admin/**`

### C3. Create your owner account

1. Supabase → **Authentication → Users → Add user → Create new user**: your email
   and a strong password, with **Auto Confirm User** ticked.
2. Supabase → **SQL Editor**, then run:
   ```sql
   select public.bootstrap_owner('<your email>', '<your name>');
   ```
3. Go to `https://<your-address>/admin/login` and sign in. Scan the QR code with
   an authenticator app (Google Authenticator, Microsoft Authenticator or
   1Password) and type the 6-digit code.

### C4. Fill in the shop

In the admin:
- **Products**: price, photos, specs and stock.
- **Delivery zones**: check the fees.
- **Content → Home page**: the headline words and slideshow photos.
- **Settings**: WhatsApp number, business email and opening hours.
- **Launch checklist**: shows what's still missing before you can open the shop.

---

## When something goes wrong

| What you see | What it means and what to do |
|---|---|
| Build log says `Invalid or missing environment variables: …` | A variable from B4 is missing or misspelt. The names after the colon are the ones to fix. Then redeploy. |
| Build log says `Could not query the database` or `relation "…" does not exist` | The tables aren't there yet (redo A2) or the Supabase URL or keys are wrong (A3). |
| Build log says `permission denied for table …` | The database is missing the newest update. Run A2 again (Deploy database, with "Only list" unticked), then redeploy. |
| Deploy database fails at "Migrations that would be applied" | Check the three secrets from A2. Open the failed step and read its last red line. |
| `/api/health` shows `"database"` failing | Wrong `SUPABASE_SERVICE_ROLE_KEY`, or the key comes from a different project than the URL. |
| Photos don't show | `NEXT_PUBLIC_SUPABASE_URL` must be exactly `https://<ref>.supabase.co`, then redeploy. |
| Can't sign in to `/admin` | Check C2 (Site URL and redirect URL) and that you ran `bootstrap_owner` in C3. |
| A change to a variable didn't take effect | Redeploy (B7 step 2). |

## Next

- Your domain: `docs/LAUNCH.md` step 4. Afterwards, change `NEXT_PUBLIC_SITE_URL`
  and the `lumie_site_url` secret to `https://<domain>`, and update C2.
- Emails (Resend): README "Resend setup".
- Payments (Paystack): README "Paystack setup", test keys first.
