import "server-only";
import { CircuitBreaker } from "@/lib/circuit-breaker";
import { logger } from "@/lib/logger";

/** Paystack's server-side Transaction API. Amounts are in kobo. */

export class PaystackError extends Error {
  constructor(message: string, public readonly status: number | null, public readonly retryable: boolean) {
    super(message);
    this.name = "PaystackError";
  }
}

export type PaystackTransaction = {
  id: number;
  status: string; // success | failed | abandoned | ongoing | pending | reversed ...
  reference: string;
  amount: number; // kobo
  currency: string;
  channel: string | null;
  paid_at: string | null;
  customer?: { email?: string };
  metadata?: unknown;
};

const breaker = new CircuitBreaker("Paystack", 5, 30_000);

function config() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey?.startsWith("sk_")) throw new PaystackError("Paystack is not configured", null, false);
  const override = process.env.PAYSTACK_API_BASE_URL;
  // A stand-in API (used in CI) is only ever accepted with test keys, so a
  // misconfigured production deployment can't send payments elsewhere.
  const baseUrl = override && secretKey.startsWith("sk_test_") ? override.replace(/\/$/, "") : "https://api.paystack.co";
  return { secretKey, baseUrl };
}

export function paystackConfigured(): boolean {
  return Boolean(process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_"));
}

async function request<T>(method: "GET" | "POST", path: string, body?: unknown, attempts = 1): Promise<T> {
  const { secretKey, baseUrl } = config();
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await breaker.run(
        async () => {
          let response: Response;
          try {
            response = await fetch(`${baseUrl}${path}`, {
              method,
              headers: { authorization: `Bearer ${secretKey}`, "content-type": "application/json" },
              body: body ? JSON.stringify(body) : undefined,
              signal: AbortSignal.timeout(10_000),
              cache: "no-store",
            });
          } catch (error) {
            throw new PaystackError(`Paystack unreachable: ${(error as Error).name}`, null, true);
          }
          const json = (await response.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
          if (!response.ok || !json?.status) {
            throw new PaystackError(json?.message ?? `Paystack HTTP ${response.status}`, response.status, response.status >= 500 || response.status === 429);
          }
          return json.data as T;
        },
        // Only outages count towards opening the circuit, not "bad request".
        (error) => error instanceof PaystackError && error.retryable,
      );
    } catch (error) {
      lastError = error;
      const retryable = error instanceof PaystackError && error.retryable;
      if (!retryable || attempt === attempts) break;
      await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt * (0.5 + Math.random())));
    }
  }
  logger.warn({ path: path.replace(/\/verify\/.*/, "/verify/:reference"), err: (lastError as Error)?.message }, "paystack call failed");
  throw lastError;
}

export const PAYSTACK_CHANNELS = ["card", "bank_transfer", "ussd"] as const;

/**
 * Initialize Transaction. Not retried automatically: Paystack rejects a
 * second initialise with the same reference, so a failed attempt is retried
 * by the customer with a new reference (…-2).
 */
export function initializeTransaction(input: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
}) {
  return request<{ authorization_url: string; access_code: string; reference: string }>("POST", "/transaction/initialize", {
    email: input.email,
    amount: input.amountKobo,
    currency: "NGN",
    reference: input.reference,
    callback_url: input.callbackUrl,
    channels: PAYSTACK_CHANNELS,
    metadata: input.metadata,
  });
}

/** Verify Transaction: safe to retry. */
export function verifyTransaction(reference: string) {
  return request<PaystackTransaction>("GET", `/transaction/verify/${encodeURIComponent(reference)}`, undefined, 3);
}

/** List Transactions for a time window (daily reconciliation). */
export function listTransactions(input: { from: string; to: string; page: number; perPage?: number }) {
  const query = new URLSearchParams({ from: input.from, to: input.to, page: String(input.page), perPage: String(input.perPage ?? 100) });
  return request<PaystackTransaction[]>("GET", `/transaction?${query}`, undefined, 3);
}
