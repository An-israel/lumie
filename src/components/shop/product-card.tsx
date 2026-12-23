import Image from "next/image";
import Link from "next/link";
import { getPublicSettings } from "@/lib/data/catalog";
import type { Product } from "@/lib/data/types";
import { formatNaira } from "@/lib/money";
import { launchDateLabel, preorderSavingPercent } from "@/lib/preorder";

/**
 * Price with the pre-order saving: today's price, then the price from launch
 * day crossed out. The database makes the launch price the real price at
 * launch, so the saving is true. `launchLabel` is null once launched.
 */
export function PreorderPrice({ product, launchLabel, size = "card" }: { product: Product; launchLabel: string | null; size?: "card" | "page" }) {
  const saving = launchLabel ? preorderSavingPercent(product.price_kobo, product.launch_price_kobo) : null;
  if (!product.price_kobo) return <p className="mt-auto text-lg font-extrabold text-night">Price coming soon</p>;
  return (
    <div className={size === "card" ? "mt-auto" : "mt-3"}>
      <p className={size === "card" ? "text-lg font-extrabold text-night" : "text-4xl font-extrabold"}>
        {formatNaira(product.price_kobo)}
        {saving != null && <span className={`ml-2 align-middle rounded-full bg-glow px-2 py-0.5 font-bold text-night ${size === "card" ? "text-xs" : "text-sm"}`}>Save {saving}%</span>}
      </p>
      {saving != null && product.launch_price_kobo && (
        <p className={size === "card" ? "text-xs text-muted" : "mt-1 text-sm text-muted"}>
          Pre-order price. <s>{formatNaira(product.launch_price_kobo)}</s> from {launchLabel}
        </p>
      )}
    </div>
  );
}

/** One product in a grid: photo, name, price. Server-rendered, no JavaScript. */
export function ProductCard({ product, priority = false, launchLabel = null }: { product: Product; priority?: boolean; launchLabel?: string | null }) {
  const image = product.images[0];
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-2xl border border-mist bg-white shadow-sm transition hover:shadow-md">
      <div className="relative aspect-square bg-mist">
        {image ? (
          <Image
            src={image}
            alt={product.name}
            fill
            sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw"
            priority={priority}
            className="object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : null}
        {launchLabel && product.available > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-action px-3 py-1 text-xs font-semibold text-white">Pre-order</span>
        )}
        {product.available <= 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-night px-3 py-1 text-xs font-semibold text-white">Out of stock</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
        <h3 className="text-sm font-semibold leading-snug sm:text-base">
          <Link href={`/fan/${product.slug}`} className="text-ink no-underline after:absolute after:inset-0">
            {product.name}
          </Link>
        </h3>
        <PreorderPrice product={product} launchLabel={launchLabel} />
      </div>
    </li>
  );
}

export async function ProductGrid({ products, priorityCount = 0 }: { products: Product[]; priorityCount?: number }) {
  const launchLabel = launchDateLabel((await getPublicSettings()).launchAt);
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} priority={index < priorityCount} launchLabel={launchLabel} />
      ))}
    </ul>
  );
}
