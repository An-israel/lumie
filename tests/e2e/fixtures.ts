import { test as base } from "@playwright/test";

// On failure, print what the page actually showed, so CI logs explain it
// without downloading traces. Any Content-Security-Policy violation fails
// the test, so a blocked script or request can't go unnoticed.
export const test = base.extend<{ pageTextOnFailure: void }>({
  pageTextOnFailure: [
    async ({ page }, use, testInfo) => {
      const consoleErrors: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text().slice(0, 300));
      });
      await use();
      const cspViolations = consoleErrors.filter((text) => /Content Security Policy/i.test(text));
      if (cspViolations.length) throw new Error(`CSP violation(s):\n${cspViolations.join("\n")}`);
      if (testInfo.status !== testInfo.expectedStatus) {
        const text = await page.locator("body").innerText().catch(() => "(page unavailable)");
        console.log(`\n--- page text at failure (${testInfo.title}) ---\n${text.slice(0, 4000)}\n--- end ---`);
        if (consoleErrors.length) console.log(`--- browser console errors ---\n${consoleErrors.slice(-15).join("\n")}\n--- end ---`);
      }
    },
    { auto: true },
  ],
});
export { expect } from "@playwright/test";
