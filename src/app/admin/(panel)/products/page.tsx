import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, inputClass, PageTitle, smallButton } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { CATEGORIES } from "@/lib/catalog/categories";
import { formatNaira, koboToNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";
import { createProduct, removeAllProducts, saveQuickPrice, saveStock, setPublished } from "./actions";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage() {
  const session = await requireStaff();
  const supabase = await supabaseServer();
  const { data: products } = await supabase
    .from("products")
    .select("id, name, slug, type, category, sort_order, images, photo_rights, is_published, price_kobo, bundle_price_kobo, launch_price_kobo, stock_on_hand, stock_reserved, low_stock_threshold, is_active, version")
    .is("archived_at", null)
    .order("sort_order")
    .order("name");
  const isOwner = session.role === "owner";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Products</PageTitle>
        {isOwner && <Link href="/admin/products/import" className="font-semibold">Import products</Link>}
      </div>
      <p className="text-muted">
        {(products ?? []).length} products, {(products ?? []).filter((p) => p.is_published).length} published. Only published products are shown to buyers. {isOwner ? "Change a price and press Save price: the site updates straight away." : "You can update stock counts."}
      </p>
      {CATEGORIES.map((category) => {
        const items = (products ?? []).filter((p) => p.category === category.slug);
        if (!items.length) return null;
        return (
          <details key={category.slug} open className="rounded-2xl border border-mist bg-white p-3 sm:p-4">
            <summary className="min-h-tap cursor-pointer content-center text-lg font-bold">
              {category.name} <span className="font-normal text-muted">({items.length})</span>
            </summary>
            <ul className="mt-2 divide-y divide-mist">
              {items.map((p) => {
                const available = p.stock_on_hand - p.stock_reserved;
                const low = p.low_stock_threshold != null && available <= p.low_stock_threshold;
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                    {p.images?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.images[0]} alt="" width={56} height={56} loading="lazy" className="h-14 w-14 rounded-lg object-cover" />
                    ) : (
                      <span className="h-14 w-14 rounded-lg bg-mist" aria-hidden="true" />
                    )}
                    <div className="min-w-48 flex-1">
                      <h2 className="font-bold leading-snug">{isOwner ? <Link href={`/admin/products/${p.id}`}>{p.name}</Link> : p.name}</h2>
                      <p className="text-sm text-muted">
                        {p.type === "main" ? "" : "Bundle add-on · "}
                        <span className={p.is_published && p.is_active ? "font-semibold text-[#067647]" : "font-semibold"}>
                          {p.is_published ? (p.is_active ? "Published" : "Published, not available to order") : "Hidden"}
                        </span>{" "}
                        · Price {p.price_kobo ? formatNaira(p.price_kobo) : "not set"}
                        {p.bundle_price_kobo ? ` · Bundle ${formatNaira(p.bundle_price_kobo)}` : ""}
                        {p.launch_price_kobo ? ` · From launch ${formatNaira(p.launch_price_kobo)}` : ""}
                        {p.photo_rights === "supplier_unconfirmed" ? " · Photo permission needed" : ""}
                      </p>
                      <p className={`text-sm ${low ? "font-semibold text-[#B42318]" : ""}`}>{available} available · {p.stock_reserved} held by open orders</p>
                    </div>
                    {isOwner && (
                      <ActionForm action={setPublished} submitLabel={p.is_published ? "Hide" : "Publish"} submitClassName={smallButton} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="version" value={p.version} />
                        <input type="hidden" name="publish" value={p.is_published ? "no" : "yes"} />
                      </ActionForm>
                    )}
                    {isOwner && (
                      <ActionForm action={saveQuickPrice} submitLabel="Save price" submitClassName={smallButton} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="version" value={p.version} />
                        <label className="block text-sm font-semibold">Price (₦)
                          <input name="price" inputMode="decimal" required defaultValue={p.price_kobo ? koboToNaira(p.price_kobo) : ""} className={`${inputClass} w-32!`} />
                        </label>
                      </ActionForm>
                    )}
                    <ActionForm action={saveStock} submitLabel="Save count" submitClassName={smallButton} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="version" value={p.version} />
                      <input type="hidden" name="stock_reserved" value={p.stock_reserved} />
                      <label className="block text-sm font-semibold">In stock (on hand)
                        <input name="stock_on_hand" type="number" min={p.stock_reserved} max={100000} defaultValue={p.stock_on_hand} className={`${inputClass} w-24!`} />
                      </label>
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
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
            <p className="text-sm text-muted">New products start hidden. Add details, photos and price, then press Publish.</p>
          </ActionForm>
        </Card>
      )}
      {isOwner && (
        <Card title="Remove all products">
          <p className="text-sm">
            Clears the shop and this list so you can import a new catalogue. Products that appear in past orders are kept out of
            sight instead of deleted, so your order history stays complete. This can&apos;t be undone: you would import the
            products again.
          </p>
          <ActionForm action={removeAllProducts} submitLabel="Remove all products" submitClassName={`${smallButton} bg-[#B42318]! text-white!`}>
            <Field label="Type REMOVE to confirm" name="confirm" required autoComplete="off" />
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
