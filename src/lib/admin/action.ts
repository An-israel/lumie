import "server-only";
import { refresh } from "next/cache";
import { expireNow } from "@/lib/cache";
import { parseDbError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getAdminState, type AdminSession } from "./session";

export type ActionResult = { ok: boolean; message: string };
export const idle: ActionResult = { ok: true, message: "" };

export class AdminInputError extends Error {}

export type ActionContext = {
  /** Expire shop cache tags (prices, fees, content…); the current page re-renders too. */
  expire: (...tags: string[]) => void;
};

/**
 * Every admin server action goes through this: the session and role are
 * checked on the server (never trusting the page), database errors become
 * plain messages, and the page re-renders with fresh data.
 */
export async function adminAction(
  role: "staff" | "owner",
  run: (session: AdminSession, ctx: ActionContext) => Promise<string | void>,
): Promise<ActionResult> {
  const state = await getAdminState();
  if (state.state !== "ok") return { ok: false, message: "Your session has ended. Please sign in again." };
  if (role === "owner" && state.session.role !== "owner") return { ok: false, message: "Only the owner can do this." };
  try {
    let expired = false;
    const message = await run(state.session, {
      expire: (...tags) => {
        expired = true;
        expireNow(...tags);
      },
    });
    // Expiring a tag already re-renders the current page; otherwise ask for it.
    if (!expired) refresh();
    return { ok: true, message: message || "Saved." };
  } catch (error) {
    if (error instanceof AdminInputError) return { ok: false, message: error.message };
    const mapped = parseDbError(error as { message?: string });
    if (mapped.code === "unknown") logger.error({ err: (error as Error).message, actor: state.session.userId }, "admin action failed");
    return { ok: false, message: mapped.code === "unknown" ? "That didn't work. Please try again." : mapped.message };
  }
}

/** Throw a Supabase error so adminAction can map it. */
export function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function text(form: FormData, key: string, max = 2000): string {
  return String(form.get(key) ?? "").trim().slice(0, max);
}

/** Naira typed by a person ("35,000" or "35000.50") to kobo. */
export function nairaField(form: FormData, key: string, { required = true } = {}): number | null {
  const raw = text(form, key).replace(/[₦,\s]/g, "");
  if (!raw) {
    if (required) throw new AdminInputError("Please enter an amount.");
    return null;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new AdminInputError("Amounts must be numbers, e.g. 35000.");
  return Math.round(Number(raw) * 100);
}

export function intField(form: FormData, key: string, { min = 0, max = 1_000_000 } = {}): number | null {
  const raw = text(form, key);
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new AdminInputError(`Please enter a whole number from ${min} to ${max}.`);
  return value;
}
