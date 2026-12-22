import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, inputClass, PageTitle, smallButton } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";
import { createProduct, saveStock } from "./actions";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage() {
  const session = await requireStaff();
  const supabase = await supabaseServer();
  const { data: products } = await supabase
    .from("products")
    .select("id, name, slug, type, price_kobo, bundle_price_kobo, stock_on_hand, stock_reserved, low_stock_threshold, is_active, version")
    .order("type")
    .order("created_at");
  const isOwner = session.role === "owner";
  return (
    <div className="space-y-4">
      <PageTitle>Products</PageTitle>
      <ul className="space-y-3">
        {(products ?? []).map((p) => {
          const available = p.stock_on_hand - p.stock_reserved;
          const low = p.low_stock_threshold != null && available <= p.low_stock_threshold;
          return (
            <li key={p.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold">{isOwner ? <Link href={`/admin/products/${p.id}`}>{p.name}</Link> : p.name}</h2>
                    <p className="text-sm text-muted">
                      {p.type === "main" ? "Fan" : "Add-on"} · {p.is_active ? "On sale" : "Hidden"} · Price {p.price_kobo ? formatNaira(p.price_kobo) : "not set"}
                      {p.bundle_price_kobo ? ` · Bundle ${formatNaira(p.bundle_price_kobo)}` : ""}
                    </p>
                    <p className={low ? "font-semibold text-[#B42318]" : ""}>{available} available · {p.stock_reserved} held by open orders</p>
                  </div>
                  <ActionForm action={saveStock} submitLabel="Save count" submitClassName={smallButton} className="flex flex-wrap items-end gap-3">
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="version" value={p.version} />
                    <input type="hidden" name="stock_reserved" value={p.stock_reserved} />
                    <label className="font-semibold">In stock (on hand)
                      <input name="stock_on_hand" type="number" min={p.stock_reserved} max={100000} defaultValue={p.stock_on_hand} className={`${inputClass} w-28`} />
                    </label>
                  </ActionForm>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {isOwner && (
        <Card title="Add a product">
          <ActionForm action={createProduct} submitLabel="Add product" submitClassName={smallButton}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name" name="name" required />
              <Field label="Web address" name="slug" required hint="e.g. lumie-fan-12 → /fan/lumie-fan-12" pattern="[a-z0-9]+(-[a-z0-9]+)*" />
              <label className="font-semibold">Type
                <select name="type" className={inputClass}><option value="main">Fan</option><option value="addon">Add-on</option></select>
              </label>
            </div>
            <p className="text-sm text-muted">New products start hidden. Add details, photos and price, then switch “On sale”.</p>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
