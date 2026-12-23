import { afterEach, describe, expect, it, vi } from "vitest";

async function load() {
  vi.resetModules();
  return import("@/lib/env.public");
}

describe("site address", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses NEXT_PUBLIC_SITE_URL, without a trailing slash", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://lumie-six.vercel.app/");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL", "other.vercel.app");
    expect((await load()).publicEnv.siteUrl).toBe("https://lumie-six.vercel.app");
  });

  it("falls back to Vercel's production address, never localhost on Vercel", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL", "lumie-six.vercel.app");
    const env = await load();
    expect(env.publicEnv.siteUrl).toBe("https://lumie-six.vercel.app");
    expect(env.siteUrlConfigured).toBe(true);
  });

  it("uses localhost only when nothing is set (local development)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL", "");
    const env = await load();
    expect(env.publicEnv.siteUrl).toBe("http://localhost:3000");
    expect(env.siteUrlConfigured).toBe(false);
  });
});
