import { createHash } from "node:crypto";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { SOURCES } from "@/lib/pixels/funnel";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/same-origin";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Funnel beacon (no personal data). Always answers 204 so a beacon never
// retries or shows an error; bad or excess requests are just dropped.
const schema = z.object({
  step: z.enum(["home", "page", "product", "cart", "checkout", "order"]),
  sid: z.string().regex(/^[a-zA-Z0-9-]{16,64}$/),
  source: z.enum(SOURCES).optional(),
  campaign: z.string().regex(/^[\w .-]{1,80}$/).optional(),
  device: z.enum(["mobile", "tablet", "desktop"]).optional(),
  slug: z.string().regex(/^[a-z0-9-]{1,200}$/).optional(),
});

export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const raw = await request.text().catch(() => "");
  if (raw.length > 600) return done;
  let parsed;
  try {
    parsed = schema.safeParse(JSON.parse(raw));
  } catch {
    return done;
  }
  if (!parsed.success) return done;
  const limit = await rateLimit(`metrics:${await callerFingerprint()}`, 60, 600);
  if (!limit.allowed) return done;
  const salt = process.env.SESSION_HASH_SALT ?? "lumie-dev-salt";
  const sessionHash = createHash("sha256").update(`${salt}:funnel:${parsed.data.sid}`).digest("hex").slice(0, 32);
  const { error } = await supabaseAdmin().from("metrics_events").insert({
    step: parsed.data.step,
    session_hash: sessionHash,
    source: parsed.data.source ?? null,
    campaign: parsed.data.campaign ?? null,
    device: parsed.data.device ?? null,
    product_slug: parsed.data.step === "product" ? (parsed.data.slug ?? null) : null,
  });
  if (error) logger.warn({ err: error.message }, "funnel event not recorded");
  return done;
}
