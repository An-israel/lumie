import type { Metadata } from "next";
import { inputClass, OwnerOnly, PageTitle, Pager, smallButton, formatWhen } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit log" };
const PAGE_SIZE = 40;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

// Show only fields that changed, so price and fee edits are easy to read.
function changes(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string {
  if (!before || !after) return JSON.stringify(after ?? before ?? {}).slice(0, 300);
  const skip = new Set(["updated_at", "version"]);
  return Object.keys(after)
    .filter((k) => !skip.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((k) => `${k}: ${JSON.stringify(before[k])} → ${JSON.stringify(after[k])}`)
    .join("; ")
    .slice(0, 600);
}

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  if (!(await requireOwnerPage())) return <OwnerOnly />;
  const q = await searchParams;
  const entity = one(q.entity).replace(/[^a-z_]/g, "");
  const page = Math.max(1, Number(one(q.page)) || 1);
  const supabase = await supabaseServer();
  let query = supabase.from("audit_log").select("*");
  if (entity) query = query.eq("entity", entity);
  const [{ data }, { data: profiles }] = await Promise.all([
    query.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    supabaseAdmin().from("profiles").select("id, full_name"),
  ]);
  const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name || "Admin"]));
  const rows = data ?? [];
  return (
    <div>
      <PageTitle>Audit log</PageTitle>
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="font-semibold">What
          <select name="entity" defaultValue={entity} className={inputClass}>
            <option value="">Everything</option>
            {["orders", "products", "delivery_zones", "delivery_areas", "settings", "feature_flags", "profiles", "pages", "faqs", "reconciliation_flags", "dead_letter_jobs"].map((e) => (
              <option key={e} value={e}>{e.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <button type="submit" className={smallButton}>Filter</button>
      </form>
      <ol className="space-y-2">
        {rows.slice(0, PAGE_SIZE).map((r) => (
          <li key={r.id} className="rounded-xl bg-white p-3">
            <p><span className="font-semibold">{r.action}</span> · {r.entity}{r.entity_id ? ` ${String(r.entity_id).slice(0, 36)}` : ""}</p>
            <p className="text-sm text-muted">{formatWhen(r.created_at)} · {r.actor_id ? names.get(r.actor_id) ?? r.actor_id : "system"}</p>
            <p className="break-words font-mono text-xs">{changes(r.before, r.after)}</p>
          </li>
        ))}
      </ol>
      <Pager page={page} hasMore={rows.length > PAGE_SIZE} makeHref={(n) => `/admin/audit?${new URLSearchParams({ ...(entity ? { entity } : {}), page: String(n) })}`} />
    </div>
  );
}
