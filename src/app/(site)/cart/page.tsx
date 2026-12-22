import type { Metadata } from "next";
import Link from "next/link";

// Temporary page: the cart drawer, bundle card and server re-validation are
// built in step 4. Not linked from anywhere except the product page's
// "Order now" button during development.
export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="text-3xl font-extrabold">Cart</h1>
      <p className="mt-3 text-muted">The cart and checkout are being built in the next step.</p>
      <Link href="/" className="mt-6 inline-block font-semibold">Back to home</Link>
    </div>
  );
}
