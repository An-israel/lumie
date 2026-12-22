"use client";

import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart/cart-provider";

/** Put an expired order's items back in the cart and go to checkout (prices are re-checked there). */
export function ReorderButton({ items }: { items: { productId: string; quantity: number }[] }) {
  const router = useRouter();
  const { add } = useCart();
  return (
    <button
      type="button"
      onClick={() => {
        for (const item of items) add(item.productId, item.quantity, { open: false });
        router.push("/checkout");
      }}
      className="min-h-tap w-full rounded-full bg-night px-6 text-lg font-bold text-white"
    >
      Order again
    </button>
  );
}
