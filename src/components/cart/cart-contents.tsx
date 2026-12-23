"use client";

import Link from "next/link";
import { formatNaira } from "@/lib/money";
import type { PricedLine } from "@/lib/cart/pricing";
import { useCart } from "./cart-provider";
import { usePricedCart } from "./use-priced-cart";

function LineNote({ line }: { line: PricedLine }) {
  if (line.status === "out_of_stock") return <p className="text-sm font-semibold text-[#B42318]">Out of stock: chat with us on WhatsApp.</p>;
  if (line.status === "unavailable") return <p className="text-sm font-semibold text-[#B42318]">No longer available. Please remove it.</p>;
  if (line.status === "reduced")
    return <p className="text-sm font-semibold text-[#B42318]">We have {line.quantity} available. Update the quantity to continue.</p>;
  if (line.bundlePriceApplied) return <p className="text-sm text-muted">Bundle price with your table fan.</p>;
  return null;
}

/** Cart lines, bundle card, subtotal and checkout button (drawer and /cart page). */
export function CartContents({ onNavigate }: { onNavigate?: () => void }) {
  const { lines, setQuantity, remove, add } = useCart();
  const { cart, loading, error, retry } = usePricedCart(lines, lines.length > 0);

  if (lines.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-lg font-semibold">Your cart is empty.</p>
        <p className="mt-1 text-muted">Find a fan for the next power cut.</p>
        <Link
          href="/shop"
          onClick={onNavigate}
          className="mt-5 inline-flex min-h-tap items-center justify-center rounded-full bg-action px-8 font-bold text-action-ink no-underline"
        >
          Go to the shop
        </Link>
      </div>
    );
  }

  if (!cart) {
    return (
      <div className="py-10 text-center" aria-live="polite">
        {error ? (
          <>
            <p role="alert" className="font-semibold">{error}</p>
            <button type="button" onClick={retry} className="mt-4 min-h-tap rounded-full bg-night px-6 font-bold text-white">
              Try again
            </button>
          </>
        ) : (
          <p className="text-muted">Checking prices and stock…</p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={loading}>
      <ul className="divide-y divide-mist">
        {cart.lines.map((line) => (
          <li key={line.productId} className="py-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{line.name}</p>
                <p className="text-sm text-muted">{formatNaira(line.unitPriceKobo)} each</p>
              </div>
              <p className="font-bold">{formatNaira(line.lineTotalKobo)}</p>
            </div>
            <LineNote line={line} />
            <div className="mt-2 flex items-center justify-between">
              <div className="flex items-center" role="group" aria-label={`Quantity of ${line.name}`}>
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity(line.productId, line.requestedQuantity - 1)}
                  className="flex h-tap w-12 items-center justify-center rounded-l-full border border-muted/40 text-xl"
                >
                  −
                </button>
                <span className="flex h-tap w-12 items-center justify-center border-y border-muted/40 font-semibold" aria-live="polite">
                  {line.requestedQuantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity(line.productId, line.requestedQuantity + 1)}
                  disabled={line.status !== "ok" || line.requestedQuantity >= 20}
                  className="flex h-tap w-12 items-center justify-center rounded-r-full border border-muted/40 text-xl disabled:opacity-40"
                >
                  +
                </button>
              </div>
              <button type="button" onClick={() => remove(line.productId)} className="min-h-tap px-2 font-semibold underline">
                Remove
              </button>
            </div>
            {line.status === "reduced" && (
              <button
                type="button"
                onClick={() => setQuantity(line.productId, line.quantity)}
                className="mt-2 min-h-tap font-semibold underline"
              >
                Change to {line.quantity}
              </button>
            )}
          </li>
        ))}
      </ul>

      {cart.bundleOffer && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-breeze bg-mist p-4">
          <p>
            Add a handheld fan for <strong>{formatNaira(cart.bundleOffer.priceKobo)}</strong>
          </p>
          <button
            type="button"
            onClick={() => add(cart.bundleOffer!.productId, 1, { open: false })}
            className="min-h-tap shrink-0 rounded-full bg-night px-5 font-bold text-white"
          >
            Add
          </button>
        </div>
      )}

      <div className="border-t border-mist pt-4">
        <div className="flex items-center justify-between text-lg">
          <span className="font-semibold">Subtotal</span>
          <span className="font-extrabold">{formatNaira(cart.subtotalKobo)}</span>
        </div>
        <p className="mt-1 text-sm text-muted">Delivery fee is shown at checkout once you choose your area.</p>
      </div>

      {cart.canCheckout ? (
        <Link
          href="/checkout"
          onClick={onNavigate}
          className="inline-flex min-h-tap w-full items-center justify-center rounded-full bg-action px-8 text-lg font-bold text-action-ink no-underline"
        >
          Checkout
        </Link>
      ) : (
        <p role="status" className="rounded-lg bg-mist p-3 text-center font-semibold">
          Please update your cart above to continue.
        </p>
      )}
    </div>
  );
}
