import type { Metadata } from "next";
import { CheckoutClient } from "@/components/checkout/checkout-client";
import { getDeliveryOptions } from "@/lib/data/catalog";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage() {
  const options = await getDeliveryOptions();
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-3xl font-extrabold">Checkout</h1>
      <p className="mt-1 text-muted">No account needed. We confirm every order on WhatsApp before dispatch.</p>
      <div className="mt-6">
        <CheckoutClient options={options} />
      </div>
    </div>
  );
}
