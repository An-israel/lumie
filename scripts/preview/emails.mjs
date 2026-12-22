// Screenshot every rendered email preview at phone width.
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const dir = resolve(process.argv[2] ?? "preview-output/emails");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
for (const file of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
  await page.goto(`file://${join(dir, file)}`);
  await page.screenshot({ path: join(dir, file.replace(/\.html$/, ".png")), fullPage: true });
  console.log(`email preview: ${file}`);
}
await browser.close();
