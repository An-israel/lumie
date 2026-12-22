import "server-only";
import { CircuitBreaker } from "@/lib/circuit-breaker";

/** Resend's send-email API, called from the background queue only. */

export class ResendError extends Error {
  constructor(message: string, public readonly status: number | null, public readonly retryable: boolean) {
    super(message);
    this.name = "ResendError";
  }
}

const breaker = new CircuitBreaker("Resend", 5, 60_000);

function baseUrl() {
  // A stand-in API (CI) is only accepted on this machine, never a remote host.
  const override = process.env.RESEND_API_BASE_URL;
  return override && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(override) ? override.replace(/\/$/, "") : "https://api.resend.com";
}

export function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.startsWith("re_"));
}

export async function sendViaResend(input: {
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  tags: { name: string; value: string }[];
}): Promise<{ id: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key?.startsWith("re_")) throw new ResendError("Resend is not configured", null, false);
  return breaker.run(
    async () => {
      let response: Response;
      try {
        response = await fetch(`${baseUrl()}/emails`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${key}`,
            "content-type": "application/json",
            // Resend ignores a repeat with the same key (24 h), so a retried
            // job can never send the same email twice.
            "idempotency-key": input.idempotencyKey.slice(0, 256),
          },
          body: JSON.stringify({
            from: input.from,
            to: [input.to],
            reply_to: input.replyTo ? [input.replyTo] : undefined,
            subject: input.subject,
            html: input.html,
            text: input.text,
            tags: input.tags,
          }),
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        });
      } catch (error) {
        throw new ResendError(`Resend unreachable: ${(error as Error).name}`, null, true);
      }
      const json = (await response.json().catch(() => null)) as { id?: string; message?: string; name?: string } | null;
      if (!response.ok || !json?.id) {
        throw new ResendError(json?.message ?? `Resend HTTP ${response.status}`, response.status, response.status >= 500 || response.status === 429);
      }
      return { id: json.id };
    },
    (error) => error instanceof ResendError && error.retryable,
  );
}
