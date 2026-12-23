import type { Metadata } from "next";
import { PreorderNotice } from "@/components/site/preorder-notice";
import Link from "next/link";
import { CategoryNav } from "@/components/shop/category-nav";
import { ProductGrid } from "@/components/shop/product-card";
import { CATEGORIES } from "@/lib/catalog/categories";
import { getShopProducts } from "@/lib/data/catalog";

export const metadata: Metadata = {
  title: "Shop rechargeable fans, lamps and power banks",
  description: "Rechargeable table, handheld, standing and solar fans, lamps and power banks. Delivery across Lagos.",
  alternates: { canonical: "/shop" },
};

export default async function ShopPage() {
  const products = await getShopProducts();
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Shop</h1>
      <p className="mt-2 text-muted">Delivery across Lagos. We confirm every order on WhatsApp.</p>
      <PreorderNotice className="mt-4" />
      <div className="mt-6">
        <CategoryNav />
      </div>
      {CATEGORIES.map((category, sectionIndex) => {
        const items = products.filter((p) => p.category === category.slug);
        if (!items.length) return null;
        return (
          <section key={category.slug} className="mt-10" aria-labelledby={`h-${category.slug}`}>
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 id={`h-${category.slug}`} className="text-2xl font-bold">{category.name}</h2>
                <p className="text-muted">{category.blurb}</p>
              </div>
              {items.length > 8 && (
                <Link href={`/shop/${category.slug}`} className="whitespace-nowrap font-semibold">
                  See all {items.length}
                </Link>
              )}
            </div>
            <div className="mt-4">
              <ProductGrid products={items.slice(0, 8)} priorityCount={sectionIndex === 0 ? 4 : 0} />
            </div>
          </section>
        );
      })}
      {!products.length && <p className="mt-10">New products are on their way. Chat with us on WhatsApp in the meantime.</p>}
    </div>
  );
}
