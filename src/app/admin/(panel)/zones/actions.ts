"use server";

import { adminAction, AdminInputError, check, intField, nairaField, text, type ActionResult } from "@/lib/admin/action";
import { supabaseServer } from "@/lib/supabase/server";

// Owner only (RLS "Owner manages zones/areas" needs the owner with two-factor);
// every change is written to the audit log by the table triggers.

export async function saveZone(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const supabase = await supabaseServer();
    const id = text(form, "id");
    const version = intField(form, "version", { min: 1 });
    const fee = nairaField(form, "fee", { required: false });
    const active = form.get("is_active") === "on";
    if (active && fee == null) throw new AdminInputError("Set a fee before switching the zone on.");
    const { data: zone } = await supabase.from("delivery_zones").select("state").eq("id", id).single();
    const cod = form.get("cod_allowed") === "on";
    if (cod && zone?.state !== "Lagos") throw new AdminInputError("Pay on delivery is only for Lagos zones.");
    const rows = check(
      await supabase.from("delivery_zones").update({
        fee_kobo: fee, delivery_time_text: text(form, "delivery_time_text", 80) || null, cod_allowed: cod, is_active: active,
      }).eq("id", id).eq("version", version ?? -1).select("id"),
    );
    if (!rows?.length) throw new AdminInputError("Someone else edited this zone. Reload to see the latest version.");
    ctx.expire("zones");
    return "Zone saved.";
  });
}

export async function addArea(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const name = text(form, "name", 80);
    if (name.length < 2) throw new AdminInputError("Enter the area name.");
    const aliases = text(form, "aliases", 400).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
    const supabase = await supabaseServer();
    const { error } = await supabase.from("delivery_areas").insert({ zone_id: text(form, "zone_id"), name, aliases, sort_order: 100 });
    if (error?.code === "23505") throw new AdminInputError("That area is already listed.");
    check({ data: null, error });
    ctx.expire("zones");
    return `${name} added.`;
  });
}

export async function toggleArea(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const supabase = await supabaseServer();
    check(await supabase.from("delivery_areas").update({ is_active: form.get("is_active") === "true" }).eq("id", text(form, "id")));
    ctx.expire("zones");
    return "Area updated.";
  });
}
