import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: vi.fn() }));
vi.mock("@/lib/email/send", () => ({ deliverEmail: vi.fn() }));
vi.mock("@/lib/email/data", () => ({ loadEmailSettings: vi.fn(), siteUrl: () => "https://example.test" }));

const { problemsFrom } = await import("@/lib/ops/alerts");
const { isSameOrigin } = await import("@/lib/same-origin");
const { withDbRetry } = await import("@/lib/db-retry");

const healthy = { dead_letter: 0, queue_stuck: 0, email_failures_1h: 0, open_flags: 0, last_reconcile: new Date().toISOString() };

describe("system alerts", () => {
  it("a healthy system sends nothing", () => {
    expect(problemsFrom(healthy)).toEqual([]);
  });
  it("flags failed jobs, a stuck queue, failing emails and a stale reconciliation", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const kinds = problemsFrom(
      { dead_letter: 2, queue_stuck: 1, email_failures_1h: 3, open_flags: 0, last_reconcile: "2026-12-20T09:00:00Z" },
      now,
    ).map((p) => p.kind);
    expect(kinds).toEqual(["dead_letter", "queue_stuck", "email_failures", "reconcile_stale"]);
  });
  it("one or two email failures are not an alert", () => {
    expect(problemsFrom({ ...healthy, email_failures_1h: 2 })).toEqual([]);
  });
  it("no reconciliation yet (before the first run) is not an alert", () => {
    expect(problemsFrom({ ...healthy, last_reconcile: null })).toEqual([]);
  });
});

describe("same-origin check", () => {
  const req = (origin?: string) =>
    new Request("https://lumie.example/api/metrics", { method: "POST", headers: origin ? { origin } : {} });
  it("allows our own origin and requests without one", () => {
    expect(isSameOrigin(req("https://lumie.example"))).toBe(true);
    expect(isSameOrigin(req())).toBe(true);
  });
  it("refuses another site", () => {
    expect(isSameOrigin(req("https://evil.example"))).toBe(false);
  });
});

describe("database retry", () => {
  it("retries a deadlock and returns the eventual result", async () => {
    let calls = 0;
    const result = await withDbRetry("t", async () => {
      calls++;
      return calls < 2 ? { data: null, error: { code: "40P01", message: "deadlock detected" } } : { data: 42, error: null };
    });
    expect(result.data).toBe(42);
    expect(calls).toBe(2);
  });
  it("does not retry other errors", async () => {
    let calls = 0;
    const result = await withDbRetry("t", async () => {
      calls++;
      return { data: null, error: { code: "P0001", message: "LUMIE:out_of_stock" } };
    });
    expect(result.error?.code).toBe("P0001");
    expect(calls).toBe(1);
  });
  it("gives up after three tries", async () => {
    let calls = 0;
    await withDbRetry("t", async () => {
      calls++;
      return { data: null, error: { code: "40001", message: "serialization failure" } };
    });
    expect(calls).toBe(3);
  });
});
