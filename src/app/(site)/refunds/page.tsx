import type { Metadata } from "next";
import { PolicyPage } from "@/components/site/policy-page";

export const metadata: Metadata = {
  title: "Refunds",
  description: "Faulty or damaged fans are swapped, not refunded, and there are no change-of-mind refunds. If we cancel a paid order, we refund you in full through Paystack.",
  alternates: { canonical: "/refunds" },
};

export default function Page() {
  return <PolicyPage slug="refunds" />;
}
