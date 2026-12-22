// Lighthouse on a throttled mobile profile (Lighthouse's default "Slow 4G"
// simulation on a mid-range phone) for the key public pages, plus the
// HTML + CSS + JavaScript transfer size each page needs before any video.
// Usage: node scripts/preview/lighthouse.mjs <baseUrl> <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lighthouse from "lighthouse";
import { chromium } from "playwright";

const [baseUrl = "http://127.0.0.1:3000", outDir = "preview-output/lighthouse"] = process.argv.slice(2);
const PAGES = [
  ["home", "/"],
  ["product", "/fan/rechargeable-table-fan"],
  ["faq", "/faq"],
  ["contact", "/contact"],
  ["delivery", "/delivery"],
];

mkdirSync(outDir, { recursive: true });
const port = 9333;
const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });

// Warm the server first (a freshly started server compiles and caches on the
// first request), so the first page measured is not penalised for it.
for (const [, path] of PAGES) {
  await fetch(baseUrl + path).catch(() => {});
}

const rows = [];
for (const [name, path] of PAGES) {
  const result = await lighthouse(baseUrl + path, {
    port,
    output: "html",
    logLevel: "error",
    onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
    formFactor: "mobile",
    throttlingMethod: "simulate",
  });
  const lhr = result.lhr;
  writeFileSync(join(outDir, `${name}.html`), result.report);
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify(lhr));

  const items = lhr.audits["resource-summary"]?.details?.items ?? [];
  const bytes = (type) => items.find((item) => item.resourceType === type)?.transferSize ?? 0;
  const htmlCssJs = bytes("document") + bytes("stylesheet") + bytes("script");
  const score = (category) => Math.round((lhr.categories[category]?.score ?? 0) * 100);
  rows.push({
    page: name,
    performance: score("performance"),
    accessibility: score("accessibility"),
    bestPractices: score("best-practices"),
    seo: score("seo"),
    lcp: lhr.audits["largest-contentful-paint"].displayValue,
    cls: lhr.audits["cumulative-layout-shift"].displayValue,
    tbt: lhr.audits["total-blocking-time"].displayValue,
    htmlCssJsKb: Math.round(htmlCssJs / 1024),
    jsKb: Math.round(bytes("script") / 1024),
  });
  console.log(`ok   ${name}: performance ${score("performance")}`);
  // List every accessibility audit that did not pass, so issues are visible in the CI log.
  for (const ref of lhr.categories.accessibility?.auditRefs ?? []) {
    const audit = lhr.audits[ref.id];
    if (audit && audit.score !== null && audit.score < 1) {
      const nodes = (audit.details?.items ?? []).slice(0, 3).map((item) => item.node?.snippet ?? "").join(" | ");
      console.log(`a11y ${name}: ${ref.id}: ${audit.title} :: ${nodes}`);
    }
  }
}
await browser.close();

const header =
  "| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT | HTML+CSS+JS | of which JS |\n" +
  "|---|---|---|---|---|---|---|---|---|---|\n";
const table =
  header +
  rows
    .map((r) =>
      `| ${r.page} | ${r.performance} | ${r.accessibility} | ${r.bestPractices} | ${r.seo} | ${r.lcp} | ${r.cls} | ${r.tbt} | ${r.htmlCssJsKb} KB | ${r.jsKb} KB |`,
    )
    .join("\n");
writeFileSync(join(outDir, "summary.md"), `# Lighthouse (mobile, simulated Slow 4G)\n\n${table}\n`);
writeFileSync(join(outDir, "summary.json"), JSON.stringify(rows, null, 2));
console.log(table);
