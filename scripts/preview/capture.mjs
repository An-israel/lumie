// Screenshots of every public page for review checkpoints.
// Usage: node scripts/preview/capture.mjs <baseUrl> <outDir>
// Four shots per page: desktop full and top (1440x900 @2x), mobile full and
// top (390x844 @3x, iPhone user agent). Each page is scrolled to the bottom
// and back first so lazy content and animations have appeared.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const [baseUrl = "http://127.0.0.1:3000", outDir = "preview-output/screenshots"] = process.argv.slice(2);

const PAGES = [
  ["home", "/"],
  ["shop", "/shop"],
  ["product", "/fan/rechargeable-table-fan"],
  ["faq", "/faq"],
  ["contact", "/contact"],
  ["delivery", "/delivery"],
  ["returns", "/returns"],
  ["refunds", "/refunds"],
  ["privacy", "/privacy"],
  ["terms", "/terms"],
  ["404", "/this-page-does-not-exist"],
];

const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
};

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1000);
}

const browser = await chromium.launch();
const failures = [];
for (const [viewName, view] of Object.entries(VIEWS)) {
  mkdirSync(join(outDir, viewName), { recursive: true });
  const context = await browser.newContext(view);
  for (const [name, path] of PAGES) {
    const page = await context.newPage();
    try {
      const response = await page.goto(baseUrl + path, { waitUntil: "load", timeout: 60000 });
      if (!response || (response.status() >= 400 && name !== "404")) throw new Error(`HTTP ${response?.status()}`);
      await settle(page);
      await page.screenshot({ path: join(outDir, viewName, `${name}-full.png`), fullPage: true });
      await page.screenshot({ path: join(outDir, viewName, `${name}-top.png`) });
      console.log(`ok   ${viewName}/${name}`);
    } catch (error) {
      failures.push(`${viewName}/${name}: ${error.message}`);
      console.log(`FAIL ${viewName}/${name}: ${error.message}`);
    }
    await page.close();
  }
  await context.close();
}
await browser.close();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
