import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against a built app (`next start`) backed by local
// Supabase. CI sets E2E_BASE_URL and the Supabase env vars.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
});
