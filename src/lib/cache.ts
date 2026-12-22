import "server-only";
import { revalidateTag } from "next/cache";

/**
 * Expire cached shop data now, so the next visitor (and the admin's next
 * page) sees the change. Works in server actions and route handlers alike.
 */
export function expireNow(...tags: string[]) {
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
}
