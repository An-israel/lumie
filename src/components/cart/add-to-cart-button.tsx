"use client";

import { useCart } from "./cart-provider";

/** "Order now": adds the product and opens the cart drawer. */
export function AddToCartButton({ productId, className = "", children = "Order now" }: {
  productId: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const { add } = useCart();
  return (
    <button
      type="button"
      onClick={() => add(productId, 1)}
      className={`inline-flex min-h-tap items-center justify-center rounded-full bg-action px-8 text-lg font-bold text-action-ink shadow-sm hover:brightness-95 ${className}`}
    >
      {children}
    </button>
  );
}
