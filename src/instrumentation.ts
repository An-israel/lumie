import { registerOTel } from "@vercel/otel";

// OpenTelemetry tracing (item 60): Next.js traces requests, rendering and
// fetches (including every Supabase, Paystack, Resend and ad API call);
// queue jobs add their own spans (src/lib/jobs/worker.ts). On Vercel the
// traces show in Observability; elsewhere set OTEL_EXPORTER_OTLP_ENDPOINT.
export function register() {
  registerOTel({ serviceName: "lumie-web" });
}
