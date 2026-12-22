"use client";

import dynamic from "next/dynamic";
import type { DeliveryOption } from "@/lib/data/types";

// The checkout form reads the cart and saved draft from browser storage, so
// it renders in the browser only. The page is noindex, so nothing is lost.
const CheckoutForm = dynamic(() => import("./checkout-form").then((m) => m.CheckoutForm), {
  ssr: false,
  loading: () => <p className="py-10 text-center text-muted">Loading checkout…</p>,
});

export function CheckoutClient({ options }: { options: DeliveryOption[] }) {
  return <CheckoutForm options={options} />;
}
