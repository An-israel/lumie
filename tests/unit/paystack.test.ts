import { describe, expect, it } from "vitest";
import { CircuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";
import { isValidPaystackSignature, signPaystackBody } from "@/lib/paystack/signature";

describe("Paystack webhook signature", () => {
  const secret = "sk_test_abc123";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "LUM-000001-1", amount: 1500000 } });

  it("accepts the HMAC SHA-512 of the raw body", () => {
    expect(isValidPaystackSignature(body, signPaystackBody(body, secret), secret)).toBe(true);
  });

  it("rejects a changed body, a wrong key, a missing or malformed signature", () => {
    const signature = signPaystackBody(body, secret);
    expect(isValidPaystackSignature(body.replace("1500000", "1"), signature, secret)).toBe(false);
    expect(isValidPaystackSignature(body, signPaystackBody(body, "sk_test_other"), secret)).toBe(false);
    expect(isValidPaystackSignature(body, null, secret)).toBe(false);
    expect(isValidPaystackSignature(body, "not-hex!", secret)).toBe(false);
    expect(isValidPaystackSignature(body, signature.slice(0, 64), secret)).toBe(false);
    expect(isValidPaystackSignature(body, signature, undefined)).toBe(false);
  });

  it("is sensitive to re-serialised JSON (must use the raw body)", () => {
    const pretty = JSON.stringify(JSON.parse(body), null, 2);
    expect(isValidPaystackSignature(pretty, signPaystackBody(body, secret), secret)).toBe(false);
  });
});

describe("CircuitBreaker", () => {
  it("opens after repeated failures, then lets one trial through after the cool-down", async () => {
    let now = 0;
    const breaker = new CircuitBreaker("Test", 3, 1000, () => now);
    const fail = () => Promise.reject(new Error("down"));
    for (let i = 0; i < 3; i++) await expect(breaker.run(fail)).rejects.toThrow("down");
    await expect(breaker.run(() => Promise.resolve(1))).rejects.toBeInstanceOf(CircuitOpenError);
    now = 1500;
    await expect(breaker.run(() => Promise.resolve("ok"))).resolves.toBe("ok");
    expect(breaker.isOpen).toBe(false);
  });

  it("re-opens at once if the trial call fails", async () => {
    let now = 0;
    const breaker = new CircuitBreaker("Test", 1, 1000, () => now);
    await expect(breaker.run(() => Promise.reject(new Error("down")))).rejects.toThrow();
    now = 1001;
    await expect(breaker.run(() => Promise.reject(new Error("still down")))).rejects.toThrow("still down");
    await expect(breaker.run(() => Promise.resolve(1))).rejects.toBeInstanceOf(CircuitOpenError);
  });

  it("ignores errors that are not outages", async () => {
    const breaker = new CircuitBreaker("Test", 1, 1000, () => 0);
    await expect(breaker.run(() => Promise.reject(new Error("bad request")), () => false)).rejects.toThrow();
    await expect(breaker.run(() => Promise.resolve("ok"))).resolves.toBe("ok");
  });
});
