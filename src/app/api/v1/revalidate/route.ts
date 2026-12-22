import { revalidateTag } from "next/cache";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { hasCronSecret } from "@/lib/server-auth";

// Refreshes cached public pages after data changes made outside a page
// action (background jobs, webhooks, direct database fixes). Protected by
// CRON_SECRET. Only known cache tags are accepted. Cached data is expired at
// once ({ expire: 0 }), so the next visitor never sees a stale price,
// fee or stock level.
const TAG = /^(products|zones|faqs|settings|product:[a-z0-9-]{1,80}|page:[a-z0-9-]{1,40})$/;
const body = z.object({ tags: z.array(z.string().regex(TAG)).min(1).max(20) });

export async function POST(request: Request) {
  if (!hasCronSecret(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid tags" }, { status: 400 });
  for (const tag of parsed.data.tags) revalidateTag(tag, { expire: 0 });
  logger.info({ tags: parsed.data.tags }, "cache tags expired");
  return Response.json({ ok: true, tags: parsed.data.tags });
}
