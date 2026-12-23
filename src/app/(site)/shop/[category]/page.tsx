import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CategoryNav } from "@/components/shop/category-nav";
import { ProductGrid } from "@/components/shop/product-card";
import { CATEGORIES, categoryBySlug } from "@/lib/catalog/categories";
import { getShopProducts } from "@/lib/data/catalog";

export function generateStaticParams() {
  return CATEGORIES.map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/shop/[category]">): Promise<Metadata> {
  const category = categoryBySlug((await params).category);
  if (!category) return {};
  return {
    title: `${category.name}: rechargeable, pay on delivery in Lagos`,
    description: `${category.blurb} Delivery across Lagos, pay when it arrives.`,
    alternates: { canonical: `/shop/${category.slug}` },
  };
}

export default async function CategoryPage({ params }: PageProps<"/shop/[category]">) {
  const category = categoryBySlug((await params).category);
  if (!category) notFound();
  const products = await getShopProducts(category.slug);
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{category.name}</h1>
      <p className="mt-2 text-muted">{category.blurb}</p>
      <div className="mt-6">
        <CategoryNav current={category.slug} />
      </div>
      <p className="mt-6 text-sm text-muted">{products.length} {products.length === 1 ? "product" : "products"}</p>
      <div className="mt-3">
        {products.length ? (
          <ProductGrid products={products} priorityCount={4} />
        ) : (
          <p>New products are on their way. Chat with us on WhatsApp in the meantime.</p>
        )}
      </div>
    </div>
  );
}
