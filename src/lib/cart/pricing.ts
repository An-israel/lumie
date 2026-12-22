// Cart pricing, shared by the cart drawer, the cart page and (later) the
// checkout summary. It mirrors the rules in create_order (the database stays
// the final authority when an order is placed):
//   * only active products with a price can be bought
//   * the handheld fan uses its bundle price when a table fan is in the same
//     order and a bundle price has been set
//   * quantities are 1 to 20 and never more than the units available

export const MAX_QUANTITY = 20;

export type CartLine = { productId: string; quantity: number };

export type PricingProduct = {
  id: string;
  slug: string;
  name: string;
  type: "main" | "addon";
  price_kobo: number | null;
  bundle_price_kobo: number | null;
  is_active: boolean;
  available: number;
  image: string | null;
};

export type PricedLineStatus = "ok" | "reduced" | "out_of_stock" | "unavailable";

export type PricedLine = {
  productId: string;
  slug: string;
  name: string;
  type: "main" | "addon";
  image: string | null;
  requestedQuantity: number;
  quantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
  bundlePriceApplied: boolean;
  status: PricedLineStatus;
};

export type BundleOffer = { productId: string; name: string; priceKobo: number; isBundlePrice: boolean };

export type PricedCart = {
  lines: PricedLine[];
  subtotalKobo: number;
  itemCount: number;
  bundleOffer: BundleOffer | null;
  /** True when every line can be ordered as shown. */
  canCheckout: boolean;
};

function clampQuantity(quantity: number): number {
  if (!Number.isFinite(quantity)) return 1;
  return Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(quantity)));
}

/** Merge duplicate products and drop malformed lines. */
export function normaliseLines(lines: readonly CartLine[]): CartLine[] {
  const merged = new Map<string, number>();
  for (const line of lines) {
    if (!line || typeof line.productId !== "string" || !line.productId) continue;
    merged.set(line.productId, (merged.get(line.productId) ?? 0) + clampQuantity(line.quantity));
  }
  return [...merged].map(([productId, quantity]) => ({ productId, quantity: clampQuantity(quantity) }));
}

export function priceCart(
  lines: readonly CartLine[],
  products: readonly PricingProduct[],
  options: { bundleEnabled: boolean },
): PricedCart {
  const byId = new Map(products.map((product) => [product.id, product]));
  const normalised = normaliseLines(lines);

  const hasMain = normalised.some((line) => {
    const product = byId.get(line.productId);
    return product?.type === "main" && product.is_active && product.price_kobo !== null && product.available > 0;
  });

  const priced: PricedLine[] = [];
  for (const line of normalised) {
    const product = byId.get(line.productId);
    if (!product) continue; // deleted product: silently dropped

    const orderable = product.is_active && product.price_kobo !== null;
    const useBundle = product.type === "addon" && hasMain && product.bundle_price_kobo !== null;
    const unit = useBundle ? (product.bundle_price_kobo as number) : (product.price_kobo ?? 0);
    const quantity = Math.min(line.quantity, Math.max(product.available, 0));

    let status: PricedLineStatus = "ok";
    if (!orderable) status = "unavailable";
    else if (product.available <= 0) status = "out_of_stock";
    else if (quantity < line.quantity) status = "reduced";

    const counted = status === "ok" || status === "reduced";
    priced.push({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      type: product.type,
      image: product.image,
      requestedQuantity: line.quantity,
      quantity: counted ? quantity : 0,
      unitPriceKobo: unit,
      lineTotalKobo: counted ? unit * quantity : 0,
      bundlePriceApplied: useBundle,
      status,
    });
  }

  // Bundle card: shown when a table fan is in the cart and the handheld fan
  // is not, and the handheld fan can actually be ordered.
  let bundleOffer: BundleOffer | null = null;
  if (options.bundleEnabled && hasMain) {
    const addon = products.find((product) => product.type === "addon");
    const alreadyIn = addon && normalised.some((line) => line.productId === addon.id);
    if (addon && !alreadyIn && addon.is_active && addon.price_kobo !== null && addon.available > 0) {
      const isBundlePrice = addon.bundle_price_kobo !== null;
      bundleOffer = {
        productId: addon.id,
        name: addon.name,
        priceKobo: isBundlePrice ? (addon.bundle_price_kobo as number) : addon.price_kobo,
        isBundlePrice,
      };
    }
  }

  const counted = priced.filter((line) => line.status === "ok" || line.status === "reduced");
  return {
    lines: priced,
    subtotalKobo: counted.reduce((sum, line) => sum + line.lineTotalKobo, 0),
    itemCount: counted.reduce((sum, line) => sum + line.quantity, 0),
    bundleOffer,
    canCheckout: priced.length > 0 && priced.every((line) => line.status === "ok"),
  };
}
