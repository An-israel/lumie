#!/usr/bin/env node
// Pre-launch check of a running Lumie site. Read-only: it only fetches pages.
//   node scripts/launch/check.mjs https://<domain>
//   options: --allow-http (local), --allow-placeholders (CI before launch)
// Fails (exit 1) on: placeholders on any public page, pages that don't load,
// missing security headers, missing SEO basics or structured data, an
// unhealthy /api/health, or robots.txt blocking the site.
const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("Usage: node scripts/launch/check.mjs https://<domain>");
  process.exit(2);
}
const strict = !process.argv.includes("--allow-http"); // local runs pass --allow-http
// CI passes --allow-placeholders until the owner's facts are in: placeholders
// and drafts become warnings, everything else still fails.
const allowPlaceholders = process.argv.includes("--allow-placeholders");
const problems = [];
const warnings = [];
const fail = (msg) => problems.push(msg);

async function get(path) {
  const res = await fetch(base + path, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
  return { res, text: await res.text() };
}

// Notes buyers must never see (same list as src/lib/placeholders.ts). These
// always fail, before and after launch: pages hide anything unfinished.
const BUYER_FORBIDDEN = [
  /\[(?:NEED FACT|TO CONFIRM|ASK ME)[^\]]*\]/i, /\[model name\]/i, /\bTBC\b/i,
  /supplier.s figure/i, /to be checked/i, /owner to approve/i, /lawyer to check/i,
];
const visibleText = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

// 1. Health.
{
  const { res, text } = await get("/api/health");
  if (res.status !== 200) fail(`/api/health returned ${res.status}: ${text.slice(0, 200)}`);
}

// 2. robots.txt and sitemap.
const { res: robotsRes, text: robots } = await get("/robots.txt");
if (robotsRes.status !== 200) fail("robots.txt does not load");
if (/^Disallow:\s*\/\s*$/m.test(robots)) fail("robots.txt blocks the whole site");
if (!robots.includes(`${base}/sitemap.xml`)) fail(`robots.txt does not point at ${base}/sitemap.xml (check NEXT_PUBLIC_SITE_URL)`);
const { res: sitemapRes, text: sitemap } = await get("/sitemap.xml");
if (sitemapRes.status !== 200) fail("sitemap.xml does not load");
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (urls.length === 0) fail("sitemap.xml lists no pages");
for (const url of urls) if (!url.startsWith(base)) fail(`sitemap lists ${url}, which is not on ${base}`);

// 3. Every public page.
const paths = [...new Set(["/", "/cart", "/checkout", "/track", ...urls.map((u) => new URL(u).pathname)])];
for (const path of paths) {
  let res, text;
  try { ({ res, text } = await get(path)); } catch (error) { fail(`${path}: ${error.message}`); continue; }
  if (res.status !== 200) { fail(`${path}: status ${res.status}`); continue; }
  {
    const visible = visibleText(text);
    const found = BUYER_FORBIDDEN.map((pattern) => visible.match(pattern)?.[0]).filter(Boolean);
    if (found.length) fail(`${path}: shows notes buyers must never see: ${found.join(", ")}`);
  }
  const indexable = !["/cart", "/checkout", "/track"].includes(path);
  if (indexable) {
    if (!/<title>[^<]{10,}<\/title>/.test(text)) fail(`${path}: missing or short <title>`);
    if (!/<meta name="description" content="[^"]{30,}"/.test(text)) fail(`${path}: missing meta description`);
    if (!/<link rel="canonical" href="https?:\/\/[^"]+"/.test(text)) fail(`${path}: missing canonical link`);
    else if (!text.includes(`<link rel="canonical" href="${base}`)) fail(`${path}: canonical is not on ${base}`);
    if (!/<meta property="og:image" content="[^"]+"/.test(text)) fail(`${path}: missing Open Graph image`);
  }
  if (path.startsWith("/fan/")) {
    const blocks = [...text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const product = blocks.map((b) => { try { return JSON.parse(b); } catch { return null; } })
      .flat().find((d) => d && d["@type"] === "Product");
    if (!product) fail(`${path}: no Product structured data`);
    else {
      // No offer means no price yet (a placeholder); an offer must be in NGN.
      if (!product.offers) (allowPlaceholders ? warnings.push.bind(warnings) : fail)(`${path}: Product has no offer (price not set)`);
      else if (!product.offers.price || product.offers.priceCurrency !== "NGN") fail(`${path}: Product offer has no NGN price`);
      if (product.aggregateRating) fail(`${path}: AggregateRating present without real reviews`);
    }
  }
}

// 4. Security headers on the home page.
{
  const { res } = await get("/");
  const h = (name) => res.headers.get(name) ?? "";
  if (!h("content-security-policy").includes("default-src 'self'")) fail("home: Content-Security-Policy missing");
  if (!h("x-content-type-options")) fail("home: X-Content-Type-Options missing");
  if (!h("referrer-policy")) fail("home: Referrer-Policy missing");
  if (strict) {
    if (!base.startsWith("https://")) fail("site is not on https");
    if (!h("strict-transport-security")) fail("home: Strict-Transport-Security missing");
    if (/\.vercel\.app$/.test(new URL(base).hostname)) warnings.push("checking a vercel.app address; run again on the real domain");
  }
}

// 5. Test-mode Paystack key showing in the checkout page.
{
  const { text } = await get("/checkout");
  if (text.includes("pk_test_")) warnings.push("checkout page carries a Paystack TEST public key (fine before the live switch)");
}

for (const w of warnings) console.log(`warning: ${w}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s) on ${base}:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log(`Launch check passed: ${paths.length} pages on ${base}.`);
