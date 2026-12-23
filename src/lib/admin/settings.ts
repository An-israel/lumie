import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import { AdminInputError, check, type ActionContext } from "./action";

/** Update existing settings rows with the signed-in owner's session (RLS + audit trigger). */
export async function saveSettings(ctx: ActionContext, values: Record<string, string | number | boolean | string[] | null>) {
  const supabase = await supabaseServer();
  for (const [key, value] of Object.entries(values)) {
    const rows = check(await supabase.from("settings").update({ value }).eq("key", key).select("key"));
    if (!rows?.length) throw new AdminInputError(`Couldn't save “${key}”. Reload and try again.`);
  }
  ctx.expire("settings");
}

export async function readSettings(keys: string[]): Promise<Record<string, unknown>> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("settings").select("key, value").in("key", keys);
  return Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
}

export const settingText = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
