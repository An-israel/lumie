import { afterEach, describe, expect, it } from "vitest";
import { hasCronSecret } from "@/lib/server-auth";

const request = (authorization?: string) =>
  new Request("http://localhost/api", { headers: authorization ? { authorization } : {} });

describe("hasCronSecret", () => {
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("accepts the right bearer secret only", () => {
    process.env.CRON_SECRET = "a-long-enough-secret-123";
    expect(hasCronSecret(request("Bearer a-long-enough-secret-123"))).toBe(true);
    expect(hasCronSecret(request("Bearer a-long-enough-secret-124"))).toBe(false);
    expect(hasCronSecret(request("Bearer short"))).toBe(false);
    expect(hasCronSecret(request())).toBe(false);
  });

  it("refuses everything when no secret is configured", () => {
    expect(hasCronSecret(request("Bearer "))).toBe(false);
    expect(hasCronSecret(request("Bearer undefined"))).toBe(false);
  });
});
