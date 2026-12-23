import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/admin/action-form";
import { ImageManager } from "@/components/admin/image-manager";
import { Card, Field, inputClass, OwnerOnly } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { CATEGORIES } from "@/lib/catalog/categories";
import type { ProductSpecs } from "@/lib/data/types";
import { formatNaira } from "@/lib/money";
import { koboToNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";
import { saveDetails, savePrices } from "../actions";

export const metadata: Metadata = { title: "Edit product" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Editor({ params }: { params: PageProps<"/admin/products/[id]">["params"] }) {
  const owner = await requireOwnerPage();
  if (!owner) return <OwnerOnly />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await supabaseServer();
  const [{ data: p }, { data: source }] = await Promise.all([
    supabase.from("products").select("*").eq("id", id).maybeSingle(),
    supabase.from("product_sources").select("supplier_url, supplier_price_kobo, note").eq("product_id", id).maybeSingle(),
  ]);
  if (!p) notFound();
  const specs = (p.specs ?? {}) as ProductSpecs;
  const runtimes = specs.runtimes ?? [];
  const hidden = (<><input type="hidden" name="id" value={p.id} /><input type="hidden" name="version" value={p.version} /></>);

  return (
    <div className="space-y-4">
      <p><Link href="/admin/products">← Products</Link></p>
      <h1 className="text-2xl font-extrabold">{p.name}</h1>
      <p className="text-muted">Fill in only facts you have checked. Blank fields show “to be confirmed” on the site — never guess.</p>

      <p>
        {p.is_active ? <Link href={`/fan/${p.slug}`}>View on the site ↗</Link> : <span className="text-muted">Hidden from the site</span>}
        {source && (
          <span className="text-muted">
            {" "}· Sourced from <a href={source.supplier_url} target="_blank" rel="noopener noreferrer">the supplier listing ↗</a>
            {source.supplier_price_kobo ? ` at ${formatNaira(source.supplier_price_kobo)}` : ""}
          </span>
        )}
      </p>

      <Card title="Price">
        <ActionForm action={savePrices} submitLabel="Save prices" confirm="Change this product's prices? New orders use the new price straight away.">
          {hidden}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Price (₦)" name="price" inputMode="decimal" defaultValue={p.price_kobo ? koboToNaira(p.price_kobo) : ""} hint="Blank = not for sale yet" />
            <Field
              label="Price from launch day (₦)"
              name="launch_price"
              inputMode="decimal"
              defaultValue={p.launch_price_kobo ? koboToNaira(p.launch_price_kobo) : ""}
              hint="Until launch, buyers see it crossed out next to the price above, with the saving. At launch it becomes the price. Blank = no pre-order saving."
            />
            {p.type === "addon" && (
              <Field label="Bundle price with a fan (₦)" name="bundle_price" inputMode="decimal" defaultValue={p.bundle_price_kobo ? koboToNaira(p.bundle_price_kobo) : ""} hint="Blank = no bundle offer" />
            )}
          </div>
        </ActionForm>
      </Card>

      <Card title="Details">
        <ActionForm action={saveDetails} submitLabel="Save product">
          {hidden}
          <input type="hidden" name="type" value={p.type} />
          <Field label="Name" name="name" defaultValue={p.name} required />
          <div>
            <label htmlFor="description" className="font-semibold">Description</label>
            <textarea id="description" name="description" defaultValue={p.description} rows={5} maxLength={4000} className={`${inputClass} py-2`} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="font-semibold">Type
              <select name="category" defaultValue={p.category} className={inputClass}>
                {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </label>
            <Field label="Order in the shop" name="sort_order" type="number" defaultValue={p.sort_order} hint="Lower numbers show first" />
          </div>
          <ImageManager name="images" initial={p.images ?? []} folder={`products/${p.slug}`} />
          <label className="font-semibold">Who owns these photos?
            <select name="photo_rights" defaultValue={p.photo_rights} className={inputClass}>
              <option value="own">My own photos</option>
              <option value="supplier_permission">Supplier&apos;s photos, and I have their permission</option>
              <option value="supplier_unconfirmed">Supplier&apos;s photos, permission not yet confirmed</option>
            </select>
          </label>

          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-lg font-bold">Runtime and what&apos;s in the box</legend>
            <p className="text-sm text-muted sm:col-span-2">Shown on the product page only when filled in. Leave a speed blank if the product doesn&apos;t have it. To publish, a product needs a price, at least one photo and no placeholder text.</p>
              <div className="sm:col-span-2">
                <p className="font-semibold">Runtime per speed (hours, full charge)</p>
                {[1, 2, 3].map((n) => (
                  <div key={n} className="mt-2 grid grid-cols-2 gap-3">
                    <input aria-label={`Speed ${n} label`} name={`runtime_${n}_label`} defaultValue={runtimes[n - 1]?.speed ?? `Speed ${n}`} className={inputClass} />
                    <input aria-label={`Speed ${n} hours`} name={`runtime_${n}`} inputMode="decimal" defaultValue={runtimes[n - 1]?.hours ?? ""} placeholder="hours" className={inputClass} />
                  </div>
                ))}
                <label className="mt-2 flex min-h-tap items-center gap-2">
                  <input type="checkbox" name="runtime_tested_by_lumie" defaultChecked={specs.runtime_tested_by_lumie} /> We tested these runtimes ourselves
                </label>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="in_the_box" className="font-semibold">In the box (one per line)</label>
                <textarea id="in_the_box" name="in_the_box" defaultValue={(specs.in_the_box ?? []).join("\n")} rows={3} className={`${inputClass} py-2`} />
              </div>
          </fieldset>

          {p.type === "main" ? (
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-2 text-lg font-bold">Specs</legend>
              <Field label="Size (inches)" name="size_inch" type="number" defaultValue={specs.size_inch} />
              <Field label="Battery (mAh)" name="battery_mah" type="number" defaultValue={specs.battery_mah} />
              <Field label="Light" name="light" defaultValue={specs.light} />
              <Field label="Charge time" name="charge_time" defaultValue={specs.charge_time} hint="e.g. 5–6 hours" />
              <Field label="Dimensions" name="dimensions" defaultValue={specs.dimensions} />
              <Field label="Weight" name="weight" defaultValue={specs.weight} />
              <div className="sm:col-span-2"><Field label="Warranty" name="warranty" defaultValue={specs.warranty} hint="Exact terms, or “No warranty”" /></div>
            </fieldset>
          ) : (
            <div>
              <label htmlFor="spec_lines" className="font-semibold">Specs (one per line, “Label: value”)</label>
              <textarea id="spec_lines" name="spec_lines" rows={4} className={`${inputClass} py-2`}
                defaultValue={(specs.specs ?? []).map((s) => `${s.label}: ${s.value}`).join("\n")} />
            </div>
          )}

          <Field label="Low-stock alert at" name="low_stock_threshold" type="number" defaultValue={p.low_stock_threshold} hint="Email the owner when available stock falls to this. Blank = no alert." />
          <label className="flex min-h-tap items-center gap-2 font-semibold">
            <input type="checkbox" name="is_active" defaultChecked={p.is_active} /> Available to order
          </label>
          <label className="flex min-h-tap items-center gap-2 font-semibold">
            <input type="checkbox" name="is_published" defaultChecked={p.is_published} /> Published (buyers can see it)
          </label>
        </ActionForm>
      </Card>
    </div>
  );
}

export default function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Editor params={params} />
    </Suspense>
  );
}
