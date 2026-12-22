import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, OwnerOnly, PageTitle, smallButton } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { koboToNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";
import { addArea, saveZone, toggleArea } from "./actions";

export const metadata: Metadata = { title: "Delivery zones" };

export default async function ZonesPage() {
  if (!(await requireOwnerPage())) return <OwnerOnly />;
  const supabase = await supabaseServer();
  const [{ data: zones }, { data: areas }] = await Promise.all([
    supabase.from("delivery_zones").select("*").order("sort_order"),
    supabase.from("delivery_areas").select("id, zone_id, name, aliases, is_active").order("sort_order").order("name"),
  ]);
  return (
    <div className="space-y-4">
      <PageTitle>Delivery zones</PageTitle>
      <p className="text-muted">Fees apply to new orders straight away. Every change is recorded in the audit log. Pay on delivery is only possible in Lagos.</p>
      {(zones ?? []).map((z) => {
        const zoneAreas = (areas ?? []).filter((a) => a.zone_id === z.id);
        return (
          <Card key={z.id} title={`${z.name} (${z.state})`}>
            <ActionForm action={saveZone} submitLabel="Save zone" confirm={`Save changes to ${z.name}? New orders will use the new fee.`}>
              <input type="hidden" name="id" value={z.id} />
              <input type="hidden" name="version" value={z.version} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field scope={z.id} label="Delivery fee (₦)" name="fee" inputMode="decimal" defaultValue={z.fee_kobo == null ? "" : koboToNaira(z.fee_kobo)} hint="Blank = not offered yet" />
                <Field scope={z.id} label="Delivery time" name="delivery_time_text" defaultValue={z.delivery_time_text} hint="Shown at checkout, e.g. “1–2 working days”. Blank = not shown." />
              </div>
              <div className="flex flex-wrap gap-6">
                <label className="flex min-h-tap items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={z.is_active} /> Zone on</label>
                <label className="flex min-h-tap items-center gap-2">
                  <input type="checkbox" name="cod_allowed" defaultChecked={z.cod_allowed && z.state === "Lagos"} disabled={z.state !== "Lagos"} /> Pay on delivery
                  {z.state !== "Lagos" && <span className="text-sm text-muted">(Lagos only)</span>}
                </label>
              </div>
            </ActionForm>
            <h3 className="mt-5 font-bold">Areas</h3>
            <ul className="mt-2 divide-y divide-mist">
              {zoneAreas.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                  <span className={a.is_active ? "" : "text-muted line-through"}>
                    {a.name}{a.aliases.length ? <span className="text-sm text-muted"> · also {a.aliases.join(", ")}</span> : null}
                  </span>
                  <ActionForm action={toggleArea} submitLabel={a.is_active ? "Hide" : "Show"} submitClassName="min-h-tap px-2 underline" pendingLabel="…"
                    confirm={a.is_active ? `Stop offering ${a.name} at checkout?` : undefined} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="is_active" value={String(!a.is_active)} />
                  </ActionForm>
                </li>
              ))}
            </ul>
            <ActionForm action={addArea} submitLabel="Add area" submitClassName={smallButton} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <input type="hidden" name="zone_id" value={z.id} />
              <Field scope={z.id} label="New area" name="name" />
              <Field scope={z.id} label="Other spellings (comma separated)" name="aliases" />
            </ActionForm>
          </Card>
        );
      })}
    </div>
  );
}
