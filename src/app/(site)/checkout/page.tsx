import type { Metadata } from "next";
import Link from "next/link";

// Temporary page: checkout (area picker, pay on delivery, Paystack) is built
// in step 5.
export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="text-3xl font-extrabold">Checkout</h1>
      <p className="mt-3 text-muted">Checkout is being built in the next step.</p>
      <Link href="/cart" className="mt-6 inline-block font-semibold">Back to cart</Link>
    </div>
  );
}
