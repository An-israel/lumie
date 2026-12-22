import "server-only";
import pino from "pino";

// Structured JSON logs. Secrets and personal data are redacted; never log
// passwords, tokens, card data or full request bodies.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "lumie-web" },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "authorization",
      "*.authorization",
      "headers.authorization",
      "headers.cookie",
      "*.password",
      "*.token",
      "*.secret",
      "*.apiKey",
      "*.phone",
      "*.whatsapp",
      "*.email",
      "*.address",
    ],
    censor: "[redacted]",
  },
});

/** Child logger carrying the request id, so every line can be traced. */
export function requestLogger(requestId: string | null | undefined, bindings: Record<string, unknown> = {}) {
  return logger.child({ requestId: requestId ?? "none", ...bindings });
}
